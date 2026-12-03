import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const student = '00000000-0000-4000-9000-000000000001';
const other = '00000000-0000-4000-9000-000000000002';
const owner = '00000000-0000-4000-9000-000000000003';
const securityStaff = '00000000-0000-4000-9000-000000000004';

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
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT auth.jwt()->>'role'
    $$;

    CREATE FUNCTION public.session_is_current() RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT auth.uid() IS NOT NULL AND coalesce(auth.jwt()->>'revoked', 'false') = 'false'
    $$;
    CREATE FUNCTION public.admin_is_owner() RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT public.session_is_current() AND auth.uid() = '${owner}'::uuid
    $$;
    CREATE FUNCTION public.is_security_staff() RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT public.session_is_current() AND (public.admin_is_owner() OR auth.uid() = '${securityStaff}'::uuid)
    $$;
    CREATE FUNCTION public.admin_can_manage_pages(p text[], f text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT public.admin_is_owner()
    $$;

    CREATE TABLE public.events (
      id text PRIMARY KEY,
      title text,
      current_registrations int DEFAULT 2
    );
    CREATE TABLE public.registrations (
      id text PRIMARY KEY,
      user_id uuid,
      event_id text,
      full_name text,
      team_members jsonb,
      status text DEFAULT 'pending',
      is_active boolean DEFAULT false
    );
    CREATE TABLE public.event_winners (
      id bigint PRIMARY KEY,
      event_id text,
      registration_id text,
      "position" integer,
      name text,
      category text,
      year text,
      photo_url text,
      created_at timestamptz DEFAULT now()
    );
    CREATE FUNCTION public.get_public_event_winners()
    RETURNS TABLE(
      id bigint,
      event_id bigint,
      registration_id text,
      "position" integer,
      name text,
      category text,
      year text,
      photo_url text,
      created_at timestamptz,
      registration_name text,
      team_members jsonb
    )
    LANGUAGE sql SECURITY DEFINER AS $$
      SELECT 1::bigint, 1::bigint, ''::text, 1, ''::text, ''::text, ''::text, ''::text, now(), ''::text, '[]'::jsonb WHERE false;
    $$;
    CREATE TABLE public.payment_submissions (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      registration_id text,
      utr_number text
    );
    CREATE TABLE public.pass_registrations (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      full_name text,
      email text,
      phone text,
      status text DEFAULT 'pending'
    );
    CREATE TABLE public.security_logs (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      message text
    );
    CREATE TABLE public.admin_audit_logs (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      action text
    );
    CREATE TABLE public.auditions (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      email text,
      phone text,
      status text DEFAULT 'pending'
    );
    CREATE TABLE public.memberships (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      email text,
      phone text,
      status text DEFAULT 'pending'
    );

    -- Deliberately permissive legacy policies before applying hardening migration
    ALTER TABLE public.pass_registrations ENABLE ROW LEVEL SECURITY;
    CREATE POLICY legacy_pass_reg_all ON public.pass_registrations FOR ALL USING (true) WITH CHECK (true);
    ALTER TABLE public.auditions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY legacy_auditions_all ON public.auditions FOR ALL USING (true) WITH CHECK (true);
    CREATE POLICY prelaunch_staff_auditions ON public.auditions FOR SELECT TO authenticated USING (public.admin_is_owner());
    ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
    CREATE POLICY legacy_memberships_all ON public.memberships FOR ALL USING (true) WITH CHECK (true);

    INSERT INTO public.events VALUES ('event-1', 'Battle of Bands', 2);
    INSERT INTO public.registrations VALUES
      ('reg-unpaid', '${student}', 'event-1', 'Student A', '[]'::jsonb, 'pending', false),
      ('reg-paid', '${student}', 'event-1', 'Student B', '[{"name":"Riya","phone":"9999988888","email":"riya@secret.test"},{"name":"Aman","phone":"8888877777"}]'::jsonb, 'approved', false);
    INSERT INTO public.event_winners(id, event_id, registration_id, "position", name, category, year)
      VALUES (1, 'event-1', 'reg-paid', 1, 'Band Alpha', 'Music', '2026');
    INSERT INTO public.payment_submissions(registration_id, utr_number) VALUES ('reg-paid', 'UTR123456');
    INSERT INTO public.pass_registrations(full_name, email, phone) VALUES
      ('Student One', 'student@iqcity.test', '9111111111'),
      ('Other Two', 'other@iqcity.test', '9222222222');
    INSERT INTO public.security_logs(message) VALUES ('internal security trace');
    INSERT INTO public.admin_audit_logs(action) VALUES ('internal admin audit');

    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public, auth TO anon, authenticated, service_role;
  `);

  const migration = await readFile(
    new URL('../supabase/migrations/20261203120000_privacy_and_pii_hardening.sql', import.meta.url),
    'utf8',
  );
  await db.exec(migration);
  // Verify idempotency
  await db.exec(migration);
}, 20000);

afterAll(() => db.close());

async function asRole(role: string, id?: string, extra: Record<string, unknown> = {}) {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ role, sub: id, ...extra }),
  ]);
  await db.exec(`SET ROLE ${role}`);
}

it('sanitizes team_members in get_public_event_winners() so phone and email cannot leak publicly', async () => {
  await asRole('anon');
  const res = await db.query('SELECT * FROM public.get_public_event_winners()');
  expect(res.rows).toHaveLength(1);
  expect(res.rows[0].team_members).toEqual([{ name: 'Riya' }, { name: 'Aman' }]);
  const serialized = JSON.stringify(res.rows);
  expect(serialized).not.toContain('9999988888');
  expect(serialized).not.toContain('8888877777');
  expect(serialized).not.toContain('riya@secret.test');
});

it('blocks bulk phone/email scraping of pass_registrations, security_logs, and admin_audit_logs', async () => {
  await asRole('anon');
  await expect(db.query('SELECT * FROM public.pass_registrations')).rejects.toThrow(/permission denied/);
  await expect(db.query('SELECT * FROM public.security_logs')).rejects.toThrow(/permission denied/);
  await expect(db.query('SELECT * FROM public.admin_audit_logs')).rejects.toThrow(/permission denied/);

  await asRole('authenticated', student, { email: 'student@iqcity.test' });
  const passRows = await db.query('SELECT email, phone FROM public.pass_registrations');
  expect(passRows.rows).toEqual([{ email: 'student@iqcity.test', phone: '9111111111' }]);
  await expect(
    db.query("INSERT INTO public.pass_registrations(full_name, email, phone) VALUES ('Hacker', 'hack@test', '9000000000')"),
  ).rejects.toThrow(/row-level security/);
  await expect(db.query('SELECT * FROM public.security_logs')).rejects.toThrow(/permission denied/);
  await expect(db.query('SELECT * FROM public.admin_audit_logs')).rejects.toThrow(/permission denied/);

  await asRole('authenticated', securityStaff);
  expect((await db.query('SELECT * FROM public.pass_registrations')).rows).toHaveLength(2);
});

it('enforces pending status and blocks public update/delete on auditions and memberships', async () => {
  await asRole('anon');
  await db.exec("INSERT INTO public.memberships(email, phone, status) VALUES ('ok@test', '9876543210', 'pending')");
  await expect(
    db.exec("INSERT INTO public.memberships(email, phone, status) VALUES ('evil@test', '9876543210', 'approved')"),
  ).rejects.toThrow(/row-level security/);
  expect((await db.query("UPDATE public.memberships SET status='approved' RETURNING id")).rows).toEqual([]);
  expect((await db.query('DELETE FROM public.auditions RETURNING id')).rows).toEqual([]);
});

it('rejects cancellation in cancel_registration() once payment is submitted or approved', async () => {
  await asRole('authenticated', student);
  await expect(db.query("SELECT public.cancel_registration('reg-paid')")).rejects.toThrow(/activated|No refund/i);

  const ok = await db.query("SELECT public.cancel_registration('reg-unpaid') AS res");
  expect(ok.rows[0].res).toEqual({ success: true });
});
