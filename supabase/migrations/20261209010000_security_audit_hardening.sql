-- Security Audit Hardening Migration
-- 1. Ensure security_settings.panic_mode exists for server upload checks.
-- 2. Enforce admin_only = false on authenticated reads of public.notifications.
-- 3. Revoke anon/authenticated access to public.mv_admin_dashboard_stats.
-- 4. Lock search_path on SECURITY DEFINER helper functions increment_daily_image_view and purge_old_chat_messages.
-- 5. Revoke anon/authenticated EXECUTE on unused SECURITY DEFINER probe RPCs.

BEGIN;

-- 1. Restore missing panic_mode column on security_settings if schema lagged
DO $$
BEGIN
  IF to_regclass('public.security_settings') IS NOT NULL THEN
    ALTER TABLE public.security_settings
      ADD COLUMN IF NOT EXISTS panic_mode boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- 2. Restrict admin_only notifications to authorized admins for authenticated sessions
DO $$
BEGIN
  IF to_regclass('public.notifications') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'admin_only'
     )
  THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS privacy_notifications_select_guard ON public.notifications;
    CREATE POLICY privacy_notifications_select_guard
    ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated
    USING (
      coalesce(admin_only, false) = false
      OR public.current_admin_access()
    );
  END IF;
END $$;

-- 3. Remove public/authenticated access to admin dashboard materialized view
DO $$
BEGIN
  IF to_regclass('public.mv_admin_dashboard_stats') IS NOT NULL THEN
    REVOKE ALL ON public.mv_admin_dashboard_stats FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON public.mv_admin_dashboard_stats TO service_role;
  END IF;
END $$;

-- 4. Fix mutable search_path on remaining SECURITY DEFINER functions
DO $$
DECLARE
  sig regprocedure;
BEGIN
  sig := to_regprocedure('public.increment_daily_image_view(bigint)');
  IF sig IS NOT NULL THEN
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', sig);
  END IF;

  sig := to_regprocedure('public.purge_old_chat_messages()');
  IF sig IS NOT NULL THEN
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', sig);
  END IF;
END $$;

-- 5. Revoke direct execution of unused SECURITY DEFINER boolean probe functions
DO $$
DECLARE
  sig regprocedure;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    to_regprocedure('public.is_approved_for_event(text, uuid)'),
    to_regprocedure('public.check_is_group_member(uuid, uuid)'),
    to_regprocedure('public.check_is_group_owner(uuid, uuid)')
  ] LOOP
    IF sig IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', sig);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
