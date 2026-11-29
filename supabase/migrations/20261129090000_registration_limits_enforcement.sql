BEGIN;

-- Registration limits: enforce per-batch quotas, allowed batches, and total capacity
-- atomically in register_cart_event / checkout_student_event, keep events.current_registrations
-- synced when entries are rejected/cancelled/deleted, and allow coordinators & admins to
-- configure limits and fetch live slot availability.

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS registration_participant_quotas jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS registration_participant_types text[];
ALTER TABLE public.registrations ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- ─── Helper: count active entries for an event ───────────────────────────────
-- Individual registrations count 1 per active student; team registrations count 1
-- per distinct active team entry (matching max_participants semantics).
-- "Active" = status is not 'rejected' and deleted_at IS NULL.
CREATE OR REPLACE FUNCTION public.event_active_registration_count(p_event_id text)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((
    count(*) FILTER (WHERE coalesce(r.is_team_registration, false) = false)
    +
    count(DISTINCT coalesce(nullif(btrim(r.team_name), '') || '@' || r.registration_date::text, r.id))
      FILTER (WHERE r.is_team_registration IS TRUE)
  )::int, 0)
  FROM public.registrations r
  WHERE r.event_id = p_event_id
    AND coalesce(r.status, 'pending') <> 'rejected'
    AND r.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION public.event_active_registration_count(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_active_registration_count(text) TO service_role;

-- ─── Helper: count active registered students per batch for an event ─────────
-- "Active" = status is not 'rejected' and deleted_at IS NULL.
CREATE OR REPLACE FUNCTION public.event_batch_registration_counts(p_event_id text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    jsonb_object_agg(batch, cnt),
    '{}'::jsonb
  )
  FROM (
    SELECT btrim(r.participant_type) AS batch, count(*)::int AS cnt
    FROM public.registrations r
    WHERE r.event_id = p_event_id
      AND coalesce(r.status, 'pending') <> 'rejected'
      AND r.deleted_at IS NULL
      AND nullif(btrim(r.participant_type), '') IS NOT NULL
    GROUP BY btrim(r.participant_type)
  ) sub
$$;

REVOKE ALL ON FUNCTION public.event_batch_registration_counts(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_batch_registration_counts(text) TO service_role;

-- ─── Trigger: keep events.current_registrations synced on status/delete/insert
CREATE OR REPLACE FUNCTION public.sync_event_registration_count()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_event_id text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_event_id := OLD.event_id;
    IF v_event_id IS NOT NULL THEN
      UPDATE public.events
      SET current_registrations = public.event_active_registration_count(v_event_id)
      WHERE id = v_event_id;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.event_id IS DISTINCT FROM NEW.event_id AND OLD.event_id IS NOT NULL THEN
    UPDATE public.events
    SET current_registrations = public.event_active_registration_count(OLD.event_id)
    WHERE id = OLD.event_id;
  END IF;

  v_event_id := NEW.event_id;
  IF v_event_id IS NOT NULL THEN
    UPDATE public.events
    SET current_registrations = public.event_active_registration_count(v_event_id)
    WHERE id = v_event_id;
  END IF;

  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.sync_event_registration_count() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sync_event_registration_count ON public.registrations;
CREATE TRIGGER sync_event_registration_count
  AFTER INSERT OR UPDATE OF status, deleted_at, event_id, is_team_registration, team_name OR DELETE
  ON public.registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_event_registration_count();

-- Backfill current_registrations so existing rejected/deleted registrations free slots
UPDATE public.events e
SET current_registrations = public.event_active_registration_count(e.id)
WHERE coalesce(e.current_registrations, 0) IS DISTINCT FROM public.event_active_registration_count(e.id);

-- ─── Slot availability helper (safe aggregate counts only, zero PII) ──────────
CREATE OR REPLACE FUNCTION public.event_registration_slots(p_event_id text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_event          public.events;
  v_counts         jsonb;
  v_limits         jsonb;
  v_remaining      jsonb := '{}'::jsonb;
  v_batch          text;
  v_quota_text     text;
  v_quota          int;
  v_used           int;
  v_total_used     int;
  v_total_students int;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;

  IF v_event.visible IS FALSE
     AND NOT public.is_authorized_admin()
     AND NOT public.coordinates_event(v_event.id)
  THEN
    RETURN '{}'::jsonb;
  END IF;

  v_counts := public.event_batch_registration_counts(p_event_id);
  v_limits := coalesce(v_event.registration_participant_quotas, '{}'::jsonb);
  v_total_used := public.event_active_registration_count(p_event_id);

  SELECT coalesce(sum((value)::int), 0)::int INTO v_total_students
  FROM jsonb_each_text(v_counts);

  IF jsonb_typeof(v_limits) = 'object' AND v_limits <> '{}'::jsonb THEN
    FOR v_batch, v_quota_text IN SELECT key, value FROM jsonb_each_text(v_limits)
    LOOP
      IF v_quota_text ~ '^[0-9]+$' THEN
        v_quota := v_quota_text::int;
        SELECT coalesce(sum((c.value)::int), 0)::int INTO v_used
        FROM jsonb_each_text(v_counts) c
        WHERE lower(btrim(c.key)) = lower(btrim(v_batch));

        v_remaining := jsonb_set(
          v_remaining,
          ARRAY[v_batch],
          to_jsonb(GREATEST(v_quota - v_used, 0))
        );
      END IF;
    END LOOP;
  ELSE
    v_limits := '{}'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'total_limit',     v_event.max_participants,
    'total_used',      v_total_used,
    'total_remaining', CASE WHEN v_event.max_participants IS NOT NULL
                            THEN GREATEST(v_event.max_participants - v_total_used, 0)
                            ELSE NULL END,
    'total_students',  v_total_students,
    'allowed_batches', coalesce(to_jsonb(v_event.registration_participant_types), '[]'::jsonb),
    'batch_limits',    v_limits,
    'batch_used',      v_counts,
    'batch_remaining', v_remaining
  );
END $$;

REVOKE ALL ON FUNCTION public.event_registration_slots(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_registration_slots(text) TO anon, authenticated, service_role;

-- ─── Bulk slot summary for all visible events (single query for catalog) ─────
CREATE OR REPLACE FUNCTION public.get_public_event_registration_slots()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    jsonb_object_agg(e.id, public.event_registration_slots(e.id)),
    '{}'::jsonb
  )
  FROM public.events e
  WHERE e.visible IS DISTINCT FROM false
    AND (
      e.max_participants IS NOT NULL
      OR (e.registration_participant_quotas IS NOT NULL AND e.registration_participant_quotas <> '{}'::jsonb)
      OR coalesce(cardinality(e.registration_participant_types), 0) > 0
    )
$$;

REVOKE ALL ON FUNCTION public.get_public_event_registration_slots() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_event_registration_slots() TO anon, authenticated, service_role;

-- ─── Coordinator / Admin RPC to configure registration limits cleanly ────────
CREATE OR REPLACE FUNCTION public.set_event_registration_limits(
  p_event_id text,
  p_max_participants integer DEFAULT NULL,
  p_batch_quotas jsonb DEFAULT '{}'::jsonb,
  p_allowed_batches text[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_clean_quotas jsonb := '{}'::jsonb;
  v_clean_types  text[];
  v_allowed_pool text[] := ARRAY[]::text[];
  v_site_types   jsonb;
  v_canonical    text;
  v_is_admin     boolean := false;
  v_key          text;
  v_val          text;
  v_num          integer;
BEGIN
  IF NOT public.session_is_current()
     OR NOT (
       public.coordinates_event(p_event_id)
       OR public.admin_can_manage_pages(ARRAY['events'], ARRAY['can_events'])
     )
  THEN
    RAISE EXCEPTION 'Event coordinator or admin access required' USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.admin_can_manage_pages(ARRAY['events'], ARRAY['can_events']);

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF p_allowed_batches IS NOT NULL AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Only Admin can configure eligible batches for an event' USING ERRCODE = '42501';
  END IF;

  IF p_max_participants IS NOT NULL AND p_max_participants < 1 THEN
    RAISE EXCEPTION 'Total registration limit must be at least 1, or leave empty for no limit';
  END IF;

  -- Restrict coordinator per-batch quotas strictly to batches configured by Admin
  -- (per-event registration_participant_types when set, otherwise global site_settings).
  SELECT coalesce(array_agg(btrim(x)), ARRAY[]::text[])
  INTO v_allowed_pool
  FROM unnest(coalesce((SELECT registration_participant_types FROM public.events WHERE id = p_event_id), ARRAY[]::text[])) x
  WHERE btrim(x) <> ''
    AND lower(btrim(x)) NOT LIKE '%select%'
    AND left(btrim(x), 1) <> '.';

  IF coalesce(array_length(v_allowed_pool, 1), 0) = 0
     AND to_regclass('public.site_settings') IS NOT NULL
  THEN
    EXECUTE 'SELECT to_jsonb(registration_participant_types) FROM public.site_settings WHERE id = 1'
    INTO v_site_types;
    IF jsonb_typeof(v_site_types) = 'array' THEN
      SELECT coalesce(array_agg(btrim(x)), ARRAY[]::text[])
      INTO v_allowed_pool
      FROM jsonb_array_elements_text(v_site_types) x
      WHERE btrim(x) <> ''
        AND lower(btrim(x)) NOT LIKE '%select%'
        AND left(btrim(x), 1) <> '.';
    END IF;
  END IF;

  IF p_batch_quotas IS NOT NULL THEN
    IF jsonb_typeof(p_batch_quotas) <> 'object' THEN
      RAISE EXCEPTION 'Batch quotas must be a key-value map';
    END IF;
    FOR v_key, v_val IN SELECT key, value FROM jsonb_each_text(p_batch_quotas)
    LOOP
      v_key := btrim(v_key);
      IF v_key = '' OR v_val IS NULL OR btrim(v_val) = '' THEN
        CONTINUE;
      END IF;
      IF btrim(v_val) !~ '^[0-9]+$' THEN
        RAISE EXCEPTION 'Quota for % must be a non-negative whole number', v_key;
      END IF;
      IF NOT v_is_admin THEN
        IF coalesce(array_length(v_allowed_pool, 1), 0) = 0 THEN
          RAISE EXCEPTION 'No batches configured by Admin. Set a total limit instead or ask an Admin to add batches.';
        END IF;
        SELECT elem INTO v_canonical
        FROM unnest(v_allowed_pool) AS elem
        WHERE lower(btrim(elem)) = lower(v_key)
        LIMIT 1;
        IF v_canonical IS NULL THEN
          RAISE EXCEPTION 'Batch "%" is not configured by Admin.', v_key;
        END IF;
        v_key := btrim(v_canonical);
      END IF;
      v_num := btrim(v_val)::int;
      v_clean_quotas := jsonb_set(v_clean_quotas, ARRAY[v_key], to_jsonb(v_num));
    END LOOP;
  END IF;

  IF p_allowed_batches IS NOT NULL THEN
    SELECT coalesce(array_agg(DISTINCT btrim(b) ORDER BY btrim(b)), ARRAY[]::text[])
    INTO v_clean_types
    FROM unnest(p_allowed_batches) b
    WHERE nullif(btrim(b), '') IS NOT NULL;

    UPDATE public.events
    SET max_participants = p_max_participants,
        registration_participant_quotas = v_clean_quotas,
        registration_participant_types = v_clean_types,
        updated_at = now()
    WHERE id = p_event_id;
  ELSE
    UPDATE public.events
    SET max_participants = p_max_participants,
        registration_participant_quotas = v_clean_quotas,
        updated_at = now()
    WHERE id = p_event_id;
  END IF;

  RETURN public.event_registration_slots(p_event_id);
END $$;

REVOKE ALL ON FUNCTION public.set_event_registration_limits(text, integer, jsonb, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_event_registration_limits(text, integer, jsonb, text[]) TO authenticated, service_role;

-- ─── Upgraded register_cart_event with atomic total & batch-quota enforcement ─
CREATE OR REPLACE FUNCTION public.register_cart_event(
  p_event_id text,
  p_user_ids uuid[],
  p_team_name text,
  p_participant_details jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  e                public.events;
  participant      uuid;
  profile_record   public.profiles;
  is_team          boolean := p_team_name IS NOT NULL;
  members          integer := coalesce(cardinality(p_user_ids), 0);
  v_active_entries integer;
  v_batch_counts   jsonb;
  v_req_batch      record;
  v_batch_quota    integer;
  v_batch_used     integer;
  v_quota_text     text;
  v_disallowed     text;
  v_reg_ts         timestamptz := clock_timestamp();
BEGIN
  -- ── Auth guards ──
  IF NOT public.session_is_current() OR NOT public.student_registration_ready() THEN
    RAISE EXCEPTION 'Complete your student profile and IQMG number and wait for account approval before registering';
  END IF;
  IF members < 1 OR members > 100
     OR array_position(p_user_ids, NULL) IS NOT NULL
     OR NOT auth.uid() = ANY(p_user_ids)
     OR members <> (SELECT count(DISTINCT id) FROM unnest(p_user_ids) id) THEN
    RAISE EXCEPTION 'Invalid participant list';
  END IF;

  -- ── Global panic check ──
  IF EXISTS(
    SELECT 1 FROM public.security_settings s
    WHERE coalesce((to_jsonb(s)->>'panic_mode')::boolean, false)
       OR coalesce((to_jsonb(s)->>'panic_mode_enabled')::boolean, false)
  ) THEN
    RAISE EXCEPTION 'Registrations are temporarily paused';
  END IF;

  -- ── Profile completeness check for all participants ──
  IF EXISTS(
    SELECT 1
    FROM unnest(p_user_ids) requested(user_id)
    LEFT JOIN public.profiles p ON p.id = requested.user_id
    LEFT JOIN public.student_iqmg_identities i ON i.user_id = requested.user_id
    WHERE p.id IS NULL
       OR p.is_approved IS DISTINCT FROM true
       OR nullif(trim(p.full_name), '') IS NULL
       OR nullif(trim(p.batch), '') IS NULL
       OR p.phone IS NULL
       OR p.phone !~ '^\+?[0-9 ().-]+$'
       OR length(regexp_replace(p.phone, '[^0-9]', '', 'g')) NOT BETWEEN 10 AND 15
       OR i.iqmg_number IS NULL
       OR i.status NOT IN ('pending', 'verified')
       OR (is_team AND i.status <> 'verified')
  ) THEN
    RAISE EXCEPTION 'Every participant needs a complete approved profile and a college IQMG number; team members must be verified';
  END IF;

  -- ── Team membership check ──
  IF is_team THEN
    IF NOT EXISTS(
      SELECT 1 FROM public.student_groups g
      WHERE g.name = p_team_name
        AND (SELECT array_agg(id ORDER BY id) FROM (
               SELECT g.owner_id id
               UNION SELECT m.user_id FROM public.student_group_members m
               WHERE m.group_id = g.id AND m.status = 'accepted'
             ) accepted)
            = (SELECT array_agg(id ORDER BY id) FROM unnest(p_user_ids) id)
    ) THEN
      RAISE EXCEPTION 'Participants must match an accepted team';
    END IF;
  ELSIF members <> 1 THEN
    RAISE EXCEPTION 'Choose an accepted team for multiple participants';
  END IF;

  -- ── Lock the event row to serialize concurrent capacity & quota checks ──
  SELECT * INTO e FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

  -- ── Registration window checks ──
  IF e.registration_open IS DISTINCT FROM true
     OR e.visible IS FALSE
     OR (e.registration_timer_enabled IS TRUE
         AND (e.registration_opens_at > now() OR e.registration_closes_at <= now()))
  THEN
    RAISE EXCEPTION 'Registration is closed for this event';
  END IF;

  -- ── Mode lock check ──
  IF e.registration_mode_locked IS TRUE
     AND is_team IS DISTINCT FROM (e.registration_default_mode = 'team')
  THEN
    RAISE EXCEPTION 'Use the registration mode required by this event';
  END IF;

  -- ── Team size check ──
  IF is_team AND (members < coalesce(e.team_min_members, 1) OR members > coalesce(e.team_max_members, 100)) THEN
    RAISE EXCEPTION 'Your accepted team size does not meet this event requirement';
  END IF;

  -- ── Duplicate check ──
  IF EXISTS(
    SELECT 1 FROM public.registrations r
    WHERE r.event_id = p_event_id
      AND r.user_id = ANY(p_user_ids)
      AND r.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'A participant already has an entry for this event. Check My registrations or contact the coordinator';
  END IF;

  -- ── Allowed batches check (if event restricts registration_participant_types)
  IF e.registration_participant_types IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM unnest(e.registration_participant_types) t
       WHERE nullif(btrim(t), '') IS NOT NULL
     )
  THEN
    SELECT btrim(p.batch) INTO v_disallowed
    FROM unnest(p_user_ids) req(user_id)
    JOIN public.profiles p ON p.id = req.user_id
    WHERE NOT EXISTS (
      SELECT 1 FROM unnest(e.registration_participant_types) t
      WHERE nullif(btrim(t), '') IS NOT NULL
        AND lower(btrim(t)) = lower(btrim(p.batch))
    )
    LIMIT 1;

    IF v_disallowed IS NOT NULL THEN
      RAISE EXCEPTION 'Registration for this event is not open for %.', v_disallowed;
    END IF;
  END IF;

  -- ── Total capacity check (max_participants across all batches) ──────────
  v_active_entries := public.event_active_registration_count(p_event_id);
  IF e.max_participants IS NOT NULL
     AND (e.max_participants <= 0 OR v_active_entries + 1 > e.max_participants)
  THEN
    IF e.max_participants <= 0 THEN
      RAISE EXCEPTION 'This event is full';
    END IF;
    RAISE EXCEPTION 'This event is full — only the first % % allowed and all spots are taken.',
      e.max_participants,
      CASE WHEN e.max_participants = 1 THEN 'registration was' ELSE 'registrations were' END;
  END IF;

  -- ── Per-batch quota check (registration_participant_quotas) ─────────────
  IF e.registration_participant_quotas IS NOT NULL
     AND jsonb_typeof(e.registration_participant_quotas) = 'object'
     AND e.registration_participant_quotas <> '{}'::jsonb
  THEN
    v_batch_counts := public.event_batch_registration_counts(p_event_id);

    FOR v_req_batch IN
      SELECT btrim(p.batch) AS batch_label, count(*)::int AS need_count
      FROM unnest(p_user_ids) req(user_id)
      JOIN public.profiles p ON p.id = req.user_id
      GROUP BY btrim(p.batch)
    LOOP
      -- Prefer exact key match, fall back to case-insensitive trimmed key match
      v_quota_text := e.registration_participant_quotas ->> v_req_batch.batch_label;
      IF v_quota_text IS NULL THEN
        SELECT value INTO v_quota_text
        FROM jsonb_each_text(e.registration_participant_quotas)
        WHERE lower(btrim(key)) = lower(v_req_batch.batch_label)
        LIMIT 1;
      END IF;

      IF v_quota_text IS NOT NULL AND btrim(v_quota_text) ~ '^[0-9]+$' THEN
        v_batch_quota := btrim(v_quota_text)::int;
        SELECT coalesce(sum((c.value)::int), 0)::int INTO v_batch_used
        FROM jsonb_each_text(v_batch_counts) c
        WHERE lower(btrim(c.key)) = lower(v_req_batch.batch_label);

        IF v_batch_quota <= 0 THEN
          RAISE EXCEPTION 'Registration is closed for % on this event.', v_req_batch.batch_label;
        END IF;

        IF v_batch_used >= v_batch_quota THEN
          RAISE EXCEPTION 'Registration full for %: only the first % % allowed and all spots are taken.',
            v_req_batch.batch_label,
            v_batch_quota,
            CASE WHEN v_batch_quota = 1 THEN 'student was' ELSE 'students were' END;
        END IF;

        IF v_batch_used + v_req_batch.need_count > v_batch_quota THEN
          RAISE EXCEPTION 'Not enough spots left for %: only % of % spots remaining (your team includes % from %).',
            v_req_batch.batch_label,
            GREATEST(v_batch_quota - v_batch_used, 0),
            v_batch_quota,
            v_req_batch.need_count,
            v_req_batch.batch_label;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- ── Insert registrations ──
  FOREACH participant IN ARRAY p_user_ids
  LOOP
    SELECT * INTO profile_record FROM public.profiles WHERE id = participant;
    INSERT INTO public.registrations(
      id, event_id, event_title, user_id, full_name, email, phone,
      college, participant_type, is_team_registration, team_name,
      total_members, registration_date, status, is_active
    ) VALUES (
      'RICO-' || gen_random_uuid()::text,
      e.id, e.title, participant, profile_record.full_name,
      coalesce((SELECT email FROM auth.users WHERE id = participant), ''),
      profile_record.phone, profile_record.college, btrim(profile_record.batch),
      is_team, p_team_name, members, v_reg_ts,
      CASE WHEN e.payment_enabled IS TRUE AND e.payment_amount > 0
           THEN 'payment_pending' ELSE 'pending' END,
      false
    );
  END LOOP;

  UPDATE public.events
  SET current_registrations = public.event_active_registration_count(e.id)
  WHERE id = e.id;

  RETURN jsonb_build_object(
    'success', true,
    'registered_count', 1,
    'participant_count', members,
    'status', CASE WHEN e.payment_enabled IS TRUE AND e.payment_amount > 0
                   THEN 'payment_pending' ELSE 'pending' END
  );
END $$;

REVOKE ALL ON FUNCTION public.register_cart_event(text, uuid[], text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_cart_event(text, uuid[], text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
