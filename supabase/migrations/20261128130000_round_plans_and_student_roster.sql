-- Allow coordinators to create and name every round in one authorized call.
DROP FUNCTION IF EXISTS public.save_event_round_plan(text,integer);
CREATE OR REPLACE FUNCTION public.save_event_round_plan(p_event_id text,p_round_count integer,p_round_names text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  current_last_round integer;
BEGIN
  IF NOT public.session_is_current()
     OR NOT (public.is_authorized_admin() OR public.coordinates_event(p_event_id)) THEN
    RAISE EXCEPTION 'Event round plan access denied' USING ERRCODE='42501';
  END IF;
  IF p_round_count IS NULL OR p_round_count < 1 OR p_round_count > 30 THEN
    RAISE EXCEPTION 'Round count must be between 1 and 30' USING ERRCODE='22023';
  END IF;
  IF p_round_names IS NULL OR cardinality(p_round_names) <> p_round_count
     OR EXISTS (
       SELECT 1 FROM unnest(p_round_names) AS supplied(name)
       WHERE nullif(btrim(supplied.name),'') IS NULL OR char_length(btrim(supplied.name)) > 60
     ) THEN
    RAISE EXCEPTION 'Provide a name of 1 to 60 characters for each round' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id=p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE='P0002';
  END IF;

  SELECT coalesce(max(round_number),0)
    INTO current_last_round
  FROM public.event_rounds
  WHERE event_id=p_event_id;

  IF p_round_count < current_last_round THEN
    RAISE EXCEPTION 'Round plan cannot be reduced while later rounds exist' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.event_rounds AS existing_round(event_id,round_number,name)
  SELECT p_event_id,supplied.ordinality::integer,btrim(supplied.name)
  FROM unnest(p_round_names) WITH ORDINALITY AS supplied(name,ordinality)
  ON CONFLICT(event_id,round_number) DO UPDATE
    SET name=EXCLUDED.name
    WHERE existing_round.name IS DISTINCT FROM EXCLUDED.name;

  RETURN p_round_count;
END;
$$;

REVOKE ALL ON FUNCTION public.save_event_round_plan(text,integer,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_event_round_plan(text,integer,text[]) TO authenticated;

-- Return a paginated, privacy-limited roster only to an approved participant
-- in that event. Round outcomes remain hidden while registration is open.
CREATE OR REPLACE FUNCTION public.get_student_event_round_roster(
  p_registration_id text,
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  safe_offset integer:=greatest(coalesce(p_offset,0),0);
  safe_limit integer:=least(greatest(coalesce(p_limit,50),1),100);
  result jsonb;
BEGIN
  IF NOT public.session_is_current() OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501';
  END IF;

  WITH viewer AS(
    SELECT own.id AS registration_id,own.event_id,ev.registration_open
    FROM public.registrations own
    JOIN public.events ev ON ev.id::text=own.event_id::text
    WHERE own.id=p_registration_id
      AND own.user_id=auth.uid()
      AND own.status='approved'
      AND own.is_active IS TRUE
      AND own.deleted_at IS NULL
  ), roster AS(
    SELECT r.id,r.user_id,r.full_name,r.team_name,pp.batch,pp.avatar_url,pp.aura_color,
      CASE WHEN v.registration_open IS FALSE THEN coalesce(latest.status,'pending') ELSE 'pending' END AS latest_status,
      CASE WHEN v.registration_open IS FALSE THEN latest.round_number ELSE NULL END AS latest_round_number
    FROM public.registrations r
    CROSS JOIN viewer v
    LEFT JOIN public.public_profiles pp ON pp.id=r.user_id
    LEFT JOIN LATERAL(
      SELECT rr.status,er.round_number
      FROM public.registration_rounds rr
      JOIN public.event_rounds er ON er.id=rr.round_id AND er.event_id=r.event_id
      WHERE rr.registration_id=r.id AND rr.status IN ('qualified','disqualified')
      ORDER BY er.round_number DESC,rr.updated_at DESC,rr.created_at DESC
      LIMIT 1
    ) latest ON true
    WHERE r.event_id=v.event_id
      AND r.status='approved'
      AND r.is_active IS TRUE
      AND r.deleted_at IS NULL
  ), page AS(
    SELECT * FROM roster
    ORDER BY full_name,id
    OFFSET safe_offset LIMIT safe_limit
  )
  SELECT jsonb_build_object(
    'registration_closed',(v.registration_open IS FALSE),
    'total_rounds',coalesce((SELECT max(er.round_number) FROM public.event_rounds er WHERE er.event_id=v.event_id),0),
    'rounds',coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',er.id,'event_id',er.event_id,'round_number',er.round_number,'name',er.name,'is_active',er.is_active,'created_at',er.created_at) ORDER BY er.round_number)
      FROM public.event_rounds er WHERE er.event_id=v.event_id
    ),'[]'::jsonb),
    'total_count',(SELECT count(*) FROM roster),
    'counts',jsonb_build_object(
      'registered',(SELECT count(*) FROM roster WHERE latest_status='pending'),
      'qualified',(SELECT count(*) FROM roster WHERE latest_status='qualified'),
      'eliminated',(SELECT count(*) FROM roster WHERE latest_status='disqualified')
    ),
    'my_statuses',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',rr.id,'registration_id',rr.registration_id,'round_id',er.id,
        'status',CASE WHEN v.registration_open IS FALSE THEN rr.status ELSE 'pending' END,
        'prize_rank',CASE WHEN v.registration_open IS FALSE THEN rr.prize_rank ELSE NULL END,
        'feedback',CASE WHEN v.registration_open IS FALSE THEN rr.feedback ELSE NULL END
      ) ORDER BY er.round_number)
      FROM public.event_rounds er
      JOIN public.registration_rounds rr ON rr.round_id=er.id AND rr.registration_id=v.registration_id
      WHERE er.event_id=v.event_id
    ),'[]'::jsonb),
    'participants',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'registration_id',p.id,'user_id',p.user_id,'full_name',p.full_name,'team_name',p.team_name,
        'batch',p.batch,'avatar_url',p.avatar_url,'aura_color',p.aura_color,
        'latest_status',p.latest_status,'latest_round_number',p.latest_round_number,
        'round_statuses',coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id',rr.id,'registration_id',p.id,'round_id',er.id,'round_number',er.round_number,'round_name',er.name,
            'status',CASE WHEN v.registration_open IS FALSE THEN coalesce(rr.status,'pending') ELSE 'pending' END,
            'prize_rank',CASE WHEN v.registration_open IS FALSE THEN rr.prize_rank ELSE NULL END,
            'feedback',CASE WHEN v.registration_open IS FALSE THEN rr.feedback ELSE NULL END
          ) ORDER BY er.round_number)
          FROM public.event_rounds er
          LEFT JOIN public.registration_rounds rr ON rr.round_id=er.id AND rr.registration_id=p.id
          WHERE er.event_id=v.event_id
        ),'[]'::jsonb)
      ) ORDER BY p.full_name,p.id)
      FROM page p
    ),'[]'::jsonb),
    'offset',safe_offset,
    'page_size',safe_limit
  ) INTO result
  FROM viewer v;

  IF result IS NULL THEN
    RAISE EXCEPTION 'Approved event registration required' USING ERRCODE='42501';
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_event_round_roster(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_student_event_round_roster(text,integer,integer) TO authenticated;

NOTIFY pgrst,'reload schema';
