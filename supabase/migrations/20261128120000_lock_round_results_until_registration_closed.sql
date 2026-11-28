-- Round decisions can only be entered after registrations have been closed.
CREATE OR REPLACE FUNCTION public.guard_round_results_until_registration_closed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  registration_is_open boolean;
BEGIN
  IF NEW.status NOT IN ('qualified','disqualified') THEN
    RETURN NEW;
  END IF;

  SELECT e.registration_open
    INTO registration_is_open
  FROM public.registrations r
  JOIN public.event_rounds er ON er.id=NEW.round_id AND er.event_id=r.event_id
  JOIN public.events e ON e.id=r.event_id
  WHERE r.id=NEW.registration_id;

  IF NOT FOUND OR registration_is_open IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'Round results are locked until event registration is closed.'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_round_results_until_registration_closed() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS guard_round_results_until_registration_closed ON public.registration_rounds;
CREATE TRIGGER guard_round_results_until_registration_closed
  BEFORE INSERT OR UPDATE OF status ON public.registration_rounds
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_round_results_until_registration_closed();

-- If an event is closed or reopened, refresh cached XP for its approved students.
CREATE OR REPLACE FUNCTION public.sync_event_student_rewards_on_registration_window_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
BEGIN
  IF OLD.registration_open IS DISTINCT FROM NEW.registration_open THEN
    INSERT INTO public.student_xp(id,xp_total,tier,verified_events,festival_year)
    SELECT s.id,s.xp,s.tier,s.verified_events,s.festival_year
    FROM public.student_rewards_scoreboard s
    WHERE s.festival_year=public.current_student_festival_year()
      AND EXISTS (
        SELECT 1 FROM public.registrations r
        WHERE r.event_id=NEW.id
          AND r.status='approved'
          AND r.deleted_at IS NULL
          AND r.user_id=s.id
      )
    ON CONFLICT(id) DO UPDATE
      SET xp_total=EXCLUDED.xp_total,
          tier=EXCLUDED.tier,
          verified_events=EXCLUDED.verified_events,
          festival_year=EXCLUDED.festival_year,
          updated_at=now()
      WHERE (student_xp.xp_total,student_xp.tier,student_xp.verified_events,student_xp.festival_year)
        IS DISTINCT FROM (EXCLUDED.xp_total,EXCLUDED.tier,EXCLUDED.verified_events,EXCLUDED.festival_year);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_event_student_rewards_on_registration_window_change() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sync_event_student_rewards_on_registration_window_change ON public.events;
CREATE TRIGGER sync_event_student_rewards_on_registration_window_change
  AFTER UPDATE OF registration_open ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_event_student_rewards_on_registration_window_change();
