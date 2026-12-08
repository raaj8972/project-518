import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const student = '00000000-0000-4000-9000-000000000001';
const admin = '00000000-0000-4000-9000-000000000002';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;

    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
    $$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT (auth.jwt()->>'sub')::uuid
    $$;

    CREATE FUNCTION public.current_admin_access() RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT auth.uid() = '${admin}'::uuid
    $$;

    CREATE TABLE public.security_settings (
      id int PRIMARY KEY,
      councils_enabled boolean DEFAULT false
    );
    INSERT INTO public.security_settings (id, councils_enabled) VALUES (1, false);

    CREATE TABLE public.notifications (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      title text NOT NULL,
      admin_only boolean DEFAULT false
    );
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Authenticated can read notifications"
      ON public.notifications FOR SELECT TO authenticated USING (true);
    CREATE POLICY "Public can read active notifications"
      ON public.notifications FOR SELECT TO anon USING (coalesce(admin_only, false) = false);
    INSERT INTO public.notifications (title, admin_only) VALUES
      ('Public festival update', false),
      ('Internal admin notice', true);

    CREATE TABLE public.registrations (id text PRIMARY KEY);
    CREATE MATERIALIZED VIEW public.mv_admin_dashboard_stats AS
      SELECT count(*)::int AS total_registrations FROM public.registrations;

    CREATE TABLE public.gallery_images (id bigint PRIMARY KEY, daily_views int DEFAULT 0, last_view_date date);
    CREATE TABLE public.chat_messages (id uuid PRIMARY KEY, created_at timestamptz DEFAULT now());

    CREATE FUNCTION public.increment_daily_image_view(p_image_id bigint) RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER AS $$
      BEGIN
        UPDATE gallery_images SET daily_views = coalesce(daily_views, 0) + 1 WHERE id = p_image_id;
      END $$;
    CREATE FUNCTION public.purge_old_chat_messages() RETURNS void
      LANGUAGE plpgsql SECURITY DEFINER AS $$
      BEGIN
        DELETE FROM public.chat_messages WHERE created_at < now() - interval '5 days';
      END $$;

    CREATE FUNCTION public.is_approved_for_event(p_event_id text, p_user_id uuid) RETURNS boolean
      LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
    CREATE FUNCTION public.check_is_group_member(gid uuid, uid uuid) RETURNS boolean
      LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
    CREATE FUNCTION public.check_is_group_owner(gid uuid, uid uuid) RETURNS boolean
      LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;

    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public, auth TO anon, authenticated, service_role;
  `);

  const migration = await readFile(
    new URL('../supabase/migrations/20261209010000_security_audit_hardening.sql', import.meta.url),
    'utf8',
  );
  await db.exec(migration);
  await db.exec(migration);
}, 20000);

afterAll(() => db.close());

async function asRole(role: string, sub?: string) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [
    JSON.stringify(sub ? { role, sub } : { role }),
  ]);
  await db.exec(`SET ROLE ${role}`);
}

it('adds panic_mode default false on security_settings', async () => {
  await db.exec('RESET ROLE');
  const res = await db.query<{ panic_mode: boolean }>('SELECT panic_mode FROM public.security_settings WHERE id = 1');
  expect(res.rows[0]?.panic_mode).toBe(false);
});

it('blocks students from reading admin_only notifications while allowing admins and public notices', async () => {
  await asRole('authenticated', student);
  const studentRows = await db.query<{ title: string }>('SELECT title FROM public.notifications');
  expect(studentRows.rows.map(r => r.title)).toEqual(['Public festival update']);

  await asRole('authenticated', admin);
  const adminRows = await db.query<{ title: string }>('SELECT title FROM public.notifications ORDER BY admin_only');
  expect(adminRows.rows.map(r => r.title)).toEqual(['Public festival update', 'Internal admin notice']);
});

it('revokes anon and authenticated reads on mv_admin_dashboard_stats', async () => {
  await asRole('anon');
  await expect(db.query('SELECT * FROM public.mv_admin_dashboard_stats')).rejects.toThrow(/permission denied/);

  await asRole('authenticated', student);
  await expect(db.query('SELECT * FROM public.mv_admin_dashboard_stats')).rejects.toThrow(/permission denied/);

  await asRole('service_role');
  const rows = await db.query<{ total_registrations: number }>('SELECT * FROM public.mv_admin_dashboard_stats');
  expect(rows.rows).toEqual([{ total_registrations: 0 }]);
});

it('locks search_path on increment_daily_image_view and purge_old_chat_messages and revokes probe RPCs', async () => {
  await db.exec('RESET ROLE');
  const fnConfigs = await db.query<{ proname: string; proconfig: string[] | null }>(`
    SELECT p.proname, p.proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('increment_daily_image_view', 'purge_old_chat_messages')
    ORDER BY p.proname
  `);
  expect(fnConfigs.rows).toEqual([
    { proname: 'increment_daily_image_view', proconfig: ['search_path=public, pg_temp'] },
    { proname: 'purge_old_chat_messages', proconfig: ['search_path=public, pg_temp'] },
  ]);

  await asRole('anon');
  await expect(db.query(`SELECT public.is_approved_for_event('e1', '${student}'::uuid)`)).rejects.toThrow(/permission denied/);
  await expect(db.query(`SELECT public.check_is_group_member('${student}'::uuid, '${student}'::uuid)`)).rejects.toThrow(/permission denied/);
  await expect(db.query(`SELECT public.check_is_group_owner('${student}'::uuid, '${student}'::uuid)`)).rejects.toThrow(/permission denied/);

  await asRole('authenticated', student);
  await expect(db.query(`SELECT public.is_approved_for_event('e1', '${student}'::uuid)`)).rejects.toThrow(/permission denied/);
});
