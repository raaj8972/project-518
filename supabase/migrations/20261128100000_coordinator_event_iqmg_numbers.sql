-- Give an event coordinator only the verified IQMG numbers linked to registrations
-- for the event assigned in their current portal session.
CREATE OR REPLACE FUNCTION public.get_coordinator_event_iqmg_numbers(p_event_id text)
RETURNS TABLE(registration_id text, iqmg_number text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NOT public.session_is_current() OR NOT public.coordinates_event(p_event_id) THEN
    RAISE EXCEPTION 'Assigned event coordinator access required';
  END IF;

  RETURN QUERY
  SELECT r.id::text, i.iqmg_number
  FROM public.registrations r
  JOIN public.student_iqmg_identities i ON i.user_id = r.user_id
  WHERE r.event_id::text = p_event_id
    AND i.status = 'verified'
    AND nullif(trim(i.iqmg_number), '') IS NOT NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_coordinator_event_iqmg_numbers(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_coordinator_event_iqmg_numbers(text) TO authenticated;
