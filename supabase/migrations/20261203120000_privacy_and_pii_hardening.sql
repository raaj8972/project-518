-- Privacy & Anti-PII-Theft Hardening Migration
-- 1. Block teammate REST reads of private profile fields (phone, email, IQMG) via shares_student_group.
-- 2. Sanitize team_members JSONB in get_public_event_winners() so phone/email/metadata cannot be read by anon/authenticated.
-- 3. Add explicit RESTRICTIVE RLS guards to pass_registrations, security_logs, admin_audit_logs, auditions, memberships.
-- 4. Enforce strict No-Refund / No-Cancellation once payment is submitted in cancel_registration().

BEGIN;

-- 1. Tighten private_profile_read_guard on public.profiles: remove shares_student_group(id)
-- Teammate display names, usernames, avatars, and batches are already served via public_profiles view.
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    DROP POLICY IF EXISTS private_profile_read_guard ON public.profiles;
    CREATE POLICY private_profile_read_guard ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated
      USING (
        public.session_is_current() AND (
          id = auth.uid()
          OR public.admin_can_manage_pages(ARRAY['student-system','registrations','student-passes'], ARRAY['can_registrations','can_security_passes'])
          OR (auth.jwt()->'app_metadata'->>'role' = 'cr' AND auth.jwt()->'app_metadata'->>'cr_batch' = batch)
        )
      );
  END IF;
END $$;

-- 2. Harden get_public_event_winners() to sanitize team_members down to [{"name": "..."}] and lock search_path
-- Dynamically matches live column types (e.g. event_winners.event_id text vs bigint) so CREATE never hits 42P13.
DO $$
DECLARE
  v_id_type text;
  v_event_id_type text;
  v_reg_id_type text;
  v_pos_type text;
  v_name_type text;
  v_cat_type text;
  v_year_type text;
  v_photo_type text;
  v_created_type text;
  v_reg_name_type text;
BEGIN
  IF to_regclass('public.event_winners') IS NOT NULL AND to_regclass('public.registrations') IS NOT NULL THEN
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_id_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'id' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_event_id_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'event_id' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_reg_id_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'registration_id' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_pos_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'position' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_name_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'name' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_cat_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'category' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_year_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'year' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_photo_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'photo_url' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_created_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.event_winners') AND a.attname = 'created_at' AND NOT a.attisdropped;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_reg_name_type
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.registrations') AND a.attname = 'full_name' AND NOT a.attisdropped;

    DROP FUNCTION IF EXISTS public.get_public_event_winners();
    EXECUTE format(
      $ddl$
        CREATE FUNCTION public.get_public_event_winners()
        RETURNS TABLE(
          id %s,
          event_id %s,
          registration_id %s,
          "position" %s,
          name %s,
          category %s,
          year %s,
          photo_url %s,
          created_at %s,
          registration_name %s,
          team_members jsonb
        )
        LANGUAGE sql
        STABLE
        SECURITY DEFINER
        SET search_path = public, pg_temp
        AS $fn$
          SELECT
            w.id,
            w.event_id,
            w.registration_id,
            w.position AS "position",
            w.name,
            w.category,
            w.year,
            w.photo_url,
            w.created_at,
            r.full_name AS registration_name,
            (
              SELECT coalesce(
                jsonb_agg(
                  jsonb_build_object(
                    'name',
                    CASE
                      WHEN jsonb_typeof(m) = 'string' THEN m #>> '{}'
                      ELSE coalesce(m ->> 'name', '')
                    END
                  )
                ),
                '[]'::jsonb
              )
              FROM jsonb_array_elements(
                CASE
                  WHEN jsonb_typeof(r.team_members) = 'array' THEN r.team_members
                  ELSE '[]'::jsonb
                END
              ) AS m
            ) AS team_members
          FROM public.event_winners w
          LEFT JOIN public.registrations r ON w.registration_id::text = r.id::text;
        $fn$;
      $ddl$,
      coalesce(v_id_type, 'bigint'),
      coalesce(v_event_id_type, 'text'),
      coalesce(v_reg_id_type, 'text'),
      coalesce(v_pos_type, 'integer'),
      coalesce(v_name_type, 'text'),
      coalesce(v_cat_type, 'text'),
      coalesce(v_year_type, 'text'),
      coalesce(v_photo_type, 'text'),
      coalesce(v_created_type, 'timestamptz'),
      coalesce(v_reg_name_type, 'text')
    );

    REVOKE ALL ON FUNCTION public.get_public_event_winners() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.get_public_event_winners() TO anon, authenticated, service_role;
  END IF;
END $$;

-- 3. Explicitly lock down pass_registrations so students/anon cannot enumerate pass applicant PII
DO $$
DECLARE
  op text;
  has_email boolean;
BEGIN
  IF to_regclass('public.pass_registrations') IS NOT NULL THEN
    ALTER TABLE public.pass_registrations ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.pass_registrations FROM PUBLIC, anon;

    SELECT EXISTS(
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'pass_registrations' AND column_name = 'email'
    ) INTO has_email;

    DROP POLICY IF EXISTS privacy_pass_registrations_select_guard ON public.pass_registrations;
    IF has_email THEN
      EXECUTE $sql$
        CREATE POLICY privacy_pass_registrations_select_guard
        ON public.pass_registrations AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          public.session_is_current() AND (
            lower(coalesce(email, '')) = lower(coalesce(auth.jwt()->>'email', ''))
            OR public.is_security_staff()
            OR public.admin_can_manage_pages(ARRAY['security-passes','student-passes','registrations'], ARRAY['can_security_passes','can_registrations'])
          )
        )
      $sql$;
    ELSE
      EXECUTE $sql$
        CREATE POLICY privacy_pass_registrations_select_guard
        ON public.pass_registrations AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          public.session_is_current() AND (
            public.is_security_staff()
            OR public.admin_can_manage_pages(ARRAY['security-passes','student-passes','registrations'], ARRAY['can_security_passes','can_registrations'])
          )
        )
      $sql$;
    END IF;

    FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS privacy_pass_registrations_%s_guard ON public.pass_registrations', lower(op));
      IF op = 'INSERT' THEN
        EXECUTE $sql$
          CREATE POLICY privacy_pass_registrations_insert_guard
          ON public.pass_registrations AS RESTRICTIVE FOR INSERT TO authenticated
          WITH CHECK (
            public.session_is_current() AND (
              public.is_security_staff()
              OR public.admin_can_manage_pages(ARRAY['security-passes','student-passes','registrations'], ARRAY['can_security_passes','can_registrations'])
            )
          )
        $sql$;
      ELSIF op = 'UPDATE' THEN
        EXECUTE $sql$
          CREATE POLICY privacy_pass_registrations_update_guard
          ON public.pass_registrations AS RESTRICTIVE FOR UPDATE TO authenticated
          USING (
            public.session_is_current() AND (
              public.is_security_staff()
              OR public.admin_can_manage_pages(ARRAY['security-passes','student-passes','registrations'], ARRAY['can_security_passes','can_registrations'])
            )
          )
          WITH CHECK (
            public.session_is_current() AND (
              public.is_security_staff()
              OR public.admin_can_manage_pages(ARRAY['security-passes','student-passes','registrations'], ARRAY['can_security_passes','can_registrations'])
            )
          )
        $sql$;
      ELSE
        EXECUTE $sql$
          CREATE POLICY privacy_pass_registrations_delete_guard
          ON public.pass_registrations AS RESTRICTIVE FOR DELETE TO authenticated
          USING (
            public.session_is_current() AND (
              public.is_security_staff()
              OR public.admin_can_manage_pages(ARRAY['security-passes','student-passes','registrations'], ARRAY['can_security_passes','can_registrations'])
            )
          )
        $sql$;
      END IF;
    END LOOP;
  END IF;
END $$;

-- 4. Explicitly restrict security_logs and admin_audit_logs to owner/service_role only
DO $$
DECLARE
  log_tbl text;
BEGIN
  FOREACH log_tbl IN ARRAY ARRAY['security_logs','admin_audit_logs'] LOOP
    IF to_regclass('public.' || log_tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', log_tbl);
      EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', log_tbl);
      EXECUTE format('GRANT ALL ON public.%I TO service_role', log_tbl);
      EXECUTE format('DROP POLICY IF EXISTS privacy_logs_owner_guard ON public.%I', log_tbl);
      EXECUTE format(
        'CREATE POLICY privacy_logs_owner_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.admin_is_owner()) WITH CHECK (public.admin_is_owner())',
        log_tbl
      );
    END IF;
  END LOOP;
END $$;

-- 5. Enforce pending status & block public UPDATE/DELETE on auditions and memberships
DO $$
DECLARE
  form_tbl text;
  has_status boolean;
  op text;
BEGIN
  FOREACH form_tbl IN ARRAY ARRAY['auditions','memberships'] LOOP
    IF to_regclass('public.' || form_tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', form_tbl);
      SELECT EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = form_tbl AND column_name = 'status'
      ) INTO has_status;

      IF has_status THEN
        EXECUTE format('DROP POLICY IF EXISTS privacy_form_insert_pending_guard ON public.%I', form_tbl);
        EXECUTE format(
          'CREATE POLICY privacy_form_insert_pending_guard ON public.%I AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (coalesce(status, ''pending'') = ''pending'')',
          form_tbl
        );
      END IF;

      FOREACH op IN ARRAY ARRAY['UPDATE','DELETE'] LOOP
        EXECUTE format('DROP POLICY IF EXISTS privacy_form_%s_guard ON public.%I', lower(op), form_tbl);
        EXECUTE format(
          'CREATE POLICY privacy_form_%s_guard ON public.%I AS RESTRICTIVE FOR %s TO anon, authenticated USING (public.admin_can_manage_pages(ARRAY[%L], ARRAY[]::text[]))',
          lower(op), form_tbl, op, form_tbl
        );
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- 6. Harden cancel_registration() to honor No-Refund / No-Cancellation once payment UTR is submitted or approved
DO $$
BEGIN
  IF to_regclass('public.registrations') IS NOT NULL AND to_regclass('public.events') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION public.cancel_registration(p_reg_id text)
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $fn$
    DECLARE
      registration public.registrations%ROWTYPE;
      v_status text;
      v_has_payment boolean := false;
    BEGIN
      IF NOT public.session_is_current() THEN
        RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
      END IF;

      SELECT * INTO registration
      FROM public.registrations
      WHERE id = p_reg_id AND user_id = auth.uid()
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Registration not found or access denied' USING ERRCODE = '42501';
      END IF;

      v_status := coalesce(to_jsonb(registration)->>'status', '');
      IF registration.is_active IS TRUE OR v_status = 'approved' THEN
        RAISE EXCEPTION 'Cannot cancel registration once it has been activated by the coordinator.';
      END IF;

      IF to_regclass('public.payment_submissions') IS NOT NULL THEN
        EXECUTE 'SELECT EXISTS(SELECT 1 FROM public.payment_submissions WHERE registration_id = $1)'
          INTO v_has_payment
          USING p_reg_id;
      END IF;

      IF v_has_payment OR v_status IN ('payment_submitted', 'paid') THEN
        RAISE EXCEPTION 'No refund or cancellation is permitted once payment is submitted.';
      END IF;

      DELETE FROM public.registrations WHERE id = p_reg_id AND user_id = auth.uid();
      UPDATE public.events
        SET current_registrations = greatest(0, coalesce(current_registrations, 0) - 1)
        WHERE id = registration.event_id;

      RETURN jsonb_build_object('success', true);
    END $fn$;

    REVOKE ALL ON FUNCTION public.cancel_registration(text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.cancel_registration(text) TO authenticated, service_role;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
