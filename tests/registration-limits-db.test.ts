import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();

const ids = Array.from({ length: 12 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i + 1).padStart(2, '0')}`);
// Batches: 0..7 -> '2021' (8 students), 8..9 -> '2022' (2 students), 10..11 -> '2023' (2 students)
const coordUser = '00000000-0000-4000-8000-000000000099';

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('test.jwt', true), ''), '{"role":"authenticated"}')::jsonb$$;
    CREATE FUNCTION session_is_current() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IS NOT NULL$$;
    CREATE FUNCTION is_authorized_admin() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
    CREATE FUNCTION admin_can_manage_pages(text[], text[]) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
    CREATE FUNCTION coordinates_event(text) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT coalesce(auth.jwt()->'app_metadata'->>'role' = 'coordinator', false)
         AND coalesce(auth.jwt()->'app_metadata'->>'coordinator_event_id' = $1, false)
    $$;
    CREATE TABLE profiles(id uuid PRIMARY KEY, full_name text, phone text, batch text, college text, is_approved boolean);
    CREATE TABLE student_iqmg_identities(user_id uuid PRIMARY KEY, iqmg_number text, status text);
    CREATE TABLE security_settings(panic_mode_enabled boolean);
    CREATE TABLE student_groups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, owner_id uuid);
    CREATE TABLE student_group_members(group_id uuid, user_id uuid, status text);
    CREATE TABLE events(
      id text PRIMARY KEY,
      title text,
      registration_open boolean DEFAULT true,
      registration_timer_enabled boolean DEFAULT false,
      visible boolean DEFAULT true,
      registration_opens_at timestamptz,
      registration_closes_at timestamptz,
      registration_mode_locked boolean DEFAULT false,
      registration_default_mode text DEFAULT 'individual',
      team_min_members int DEFAULT 2,
      team_max_members int DEFAULT 5,
      payment_enabled boolean DEFAULT false,
      payment_amount numeric DEFAULT 0,
      coordinator_upi_id text,
      max_participants int,
      current_registrations int DEFAULT 0,
      registration_participant_quotas jsonb DEFAULT '{}'::jsonb,
      registration_participant_types text[],
      updated_at timestamptz DEFAULT now(),
      whatsapp_group_link text
    );
    CREATE TABLE registrations(
      id text PRIMARY KEY,
      event_id text,
      event_title text,
      user_id uuid,
      full_name text,
      email text,
      phone text,
      college text,
      participant_type text,
      is_team_registration boolean,
      team_name text,
      total_members int,
      registration_date timestamptz,
      status text,
      is_active boolean,
      deleted_at timestamptz
    );
    CREATE TABLE payment_submissions(registration_id text, event_id text, user_id uuid, utr_number text, amount numeric, submitted_at timestamptz);
    CREATE TABLE site_settings(id int PRIMARY KEY, registration_participant_types jsonb);
    INSERT INTO site_settings VALUES (1, '["2021", "2022", "2023", "Select Batch", ".hidden"]'::jsonb);
    ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
    CREATE POLICY legacy_insert ON registrations FOR INSERT TO authenticated WITH CHECK(true);
    GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role;
    GRANT ALL ON registrations TO authenticated;
    GRANT SELECT, UPDATE ON events TO authenticated;
    GRANT SELECT ON events TO anon;
  `);

  for (let i = 0; i < ids.length; i++) {
    const batch = i < 8 ? '2021' : i < 10 ? '2022' : '2023';
    const uid = ids[i];
    await db.query('INSERT INTO auth.users VALUES ($1, $2)', [uid, `s${i + 1}@example.test`]);
    await db.query('INSERT INTO profiles VALUES ($1, $2, $3, $4, $5, true)', [
      uid,
      `Student ${i + 1}`,
      `98765432${String(i).padStart(2, '0')}`,
      batch,
      'IQ City',
    ]);
    await db.query("INSERT INTO student_iqmg_identities VALUES ($1, $2, 'verified')", [uid, `IQ-${1000 + i}`]);
  }
  await db.query('INSERT INTO auth.users VALUES ($1, $2)', [coordUser, 'coord@example.test']);

  await db.exec(await readFile('supabase/migrations/20261123043000_protect_event_whatsapp_groups.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261123080000_student_checkout_review.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261124014000_registration_cancellation_ownership.sql', 'utf8'));

  const limitsSql = await readFile('supabase/migrations/20261129090000_registration_limits_enforcement.sql', 'utf8');
  await db.exec(limitsSql);
  // Verify idempotency
  await db.exec(limitsSql);
}, 25000);

afterAll(() => db.close());

async function actor<T>(uid: string | null, fn: () => Promise<T>, appMetadata: object = {}) {
  await db.query("SELECT set_config('test.uid', $1, false)", [uid || '']);
  await db.query("SELECT set_config('test.jwt', $1, false)", [
    JSON.stringify({ role: uid ? 'authenticated' : 'anon', app_metadata: appMetadata }),
  ]);
  await db.exec(`SET ROLE ${uid ? 'authenticated' : 'anon'}`);
  try {
    return await fn();
  } finally {
    await db.exec('RESET ROLE');
  }
}

async function checkout(eventId: string, participantIds: string[], teamName: string | null = null) {
  const res = await db.query<{ result: any }>(
    'SELECT checkout_student_event($1, $2, $3, $4, $5, $6) result',
    [eventId, participantIds, teamName, JSON.stringify([]), null, JSON.stringify({ enabled: false, amount: 0, upi: null })]
  );
  return res.rows[0].result;
}

async function createEvent(id: string, mode = 'individual') {
  await db.query(
    'INSERT INTO events(id, title, registration_default_mode) VALUES ($1, $2, $3)',
    [id, `Event ${id}`, mode]
  );
}

it('enforces batch-wise quota (only first 7 from 2021) while leaving other batches open, and frees spots on reject/cancel', async () => {
  await createEvent('batch-cap');

  // Student cannot set registration limits
  await actor(ids[0], async () => {
    await expect(
      db.query("SELECT set_event_registration_limits('batch-cap', NULL, '{\"2021\": 7}'::jsonb)")
    ).rejects.toThrow(/coordinator or admin/i);
  });

  // Coordinator of another event cannot set limits on 'batch-cap'
  await actor(coordUser, async () => {
    await expect(
      db.query("SELECT set_event_registration_limits('batch-cap', NULL, '{\"2021\": 7}'::jsonb)")
    ).rejects.toThrow(/coordinator or admin/i);
  }, { role: 'coordinator', coordinator_event_id: 'other-event' });

  // Coordinator of 'batch-cap' sets 2021 batch limit = 7 (no total cap)
  await actor(coordUser, async () => {
    const res = await db.query<{ slots: any }>(
      "SELECT set_event_registration_limits('batch-cap', NULL, '{\"2021\": 7}'::jsonb) slots"
    );
    expect(res.rows[0].slots).toMatchObject({
      total_limit: null,
      total_used: 0,
      batch_limits: { '2021': 7 },
      batch_remaining: { '2021': 7 },
    });
  }, { role: 'coordinator', coordinator_event_id: 'batch-cap' });

  // First 7 students from 2021 succeed
  for (let i = 0; i < 7; i++) {
    await actor(ids[i], async () => {
      const result = await checkout('batch-cap', [ids[i]]);
      expect(result.success).toBe(true);
    });
  }

  // 8th student from 2021 is blocked
  await actor(ids[7], async () => {
    await expect(checkout('batch-cap', [ids[7]])).rejects.toThrow(/Registration full for 2021.*first 7/);
  });

  // 2022 student still succeeds because only 2021 has a batch cap
  await actor(ids[8], async () => {
    expect((await checkout('batch-cap', [ids[8]])).success).toBe(true);
  });

  // Coordinator rejects 1 student from 2021 -> spot opens for 8th 2021 student
  const firstReg = (await db.query("SELECT id FROM registrations WHERE event_id='batch-cap' AND user_id=$1", [ids[0]])).rows[0].id;
  await db.query("UPDATE registrations SET status='rejected', is_active=false WHERE id=$1", [firstReg]);

  await actor(ids[7], async () => {
    expect((await checkout('batch-cap', [ids[7]])).success).toBe(true);
  });

  // Student cancels -> spot opens again
  const eighthReg = (await db.query("SELECT id FROM registrations WHERE event_id='batch-cap' AND user_id=$1", [ids[7]])).rows[0].id;
  await actor(ids[7], async () => {
    await db.query('SELECT cancel_registration($1)', [eighthReg]);
  });

  const slots = (await db.query<{ slots: any }>("SELECT event_registration_slots('batch-cap') slots")).rows[0].slots;
  expect(slots.batch_used['2021']).toBe(6);
  expect(slots.batch_remaining['2021']).toBe(1);
  expect(slots.total_used).toBe(7); // 6 from 2021 + 1 from 2022
});

it('enforces total registration limit across all batches and syncs current_registrations on rejection', async () => {
  await createEvent('total-cap');
  await actor(coordUser, async () => {
    await db.query("SELECT set_event_registration_limits('total-cap', 3, '{}'::jsonb)");
  }, { role: 'coordinator', coordinator_event_id: 'total-cap' });

  // Register 3 students from different batches: 2021, 2022, 2023
  for (const idx of [0, 8, 10]) {
    await actor(ids[idx], () => checkout('total-cap', [ids[idx]]));
  }
  expect((await db.query("SELECT current_registrations FROM events WHERE id='total-cap'")).rows[0].current_registrations).toBe(3);

  // 4th student (any batch) is blocked
  await actor(ids[9], async () => {
    await expect(checkout('total-cap', [ids[9]])).rejects.toThrow(/This event is full.*first 3/);
  });

  // Coordinator rejects 1 registration -> current_registrations drops to 2 -> 4th student succeeds
  const regToReject = (await db.query("SELECT id FROM registrations WHERE event_id='total-cap' AND user_id=$1", [ids[8]])).rows[0].id;
  await db.query("UPDATE registrations SET status='rejected' WHERE id=$1", [regToReject]);
  expect((await db.query("SELECT current_registrations FROM events WHERE id='total-cap'")).rows[0].current_registrations).toBe(2);

  await actor(ids[9], async () => {
    expect((await checkout('total-cap', [ids[9]])).success).toBe(true);
  });
});

it('leaves events without limits completely unrestricted and supports 0-quota batch blocking', async () => {
  await createEvent('unlimited-event');
  for (let i = 0; i < 10; i++) {
    await actor(ids[i], async () => {
      expect((await checkout('unlimited-event', [ids[i]])).success).toBe(true);
    });
  }

  await createEvent('combined-cap');
  await actor(coordUser, async () => {
    await db.query("SELECT set_event_registration_limits('combined-cap', 5, '{\"2021\": 2, \"2023\": 0}'::jsonb)");
  }, { role: 'coordinator', coordinator_event_id: 'combined-cap' });

  // 2023 quota is 0 -> blocked immediately
  await actor(ids[10], async () => {
    await expect(checkout('combined-cap', [ids[10]])).rejects.toThrow(/closed for 2023/);
  });

  // 2 from 2021 succeed, 3rd from 2021 blocked
  await actor(ids[0], () => checkout('combined-cap', [ids[0]]));
  await actor(ids[1], () => checkout('combined-cap', [ids[1]]));
  await actor(ids[2], () => expect(checkout('combined-cap', [ids[2]])).rejects.toThrow(/Registration full for 2021/));
  // 2022 still open
  await actor(ids[8], async () => {
    expect((await checkout('combined-cap', [ids[8]])).success).toBe(true);
  });
});

it('validates team batch quotas atomically without partial inserts and protects hidden event slots', async () => {
  await createEvent('team-cap', 'team');
  await db.query("INSERT INTO student_groups(id, name, owner_id) VALUES ('00000000-0000-4000-8000-000000000101', 'Alpha21', $1)", [ids[0]]);
  await db.query("INSERT INTO student_group_members VALUES ('00000000-0000-4000-8000-000000000101', $1, 'accepted')", [ids[1]]);
  await db.query("INSERT INTO student_groups(id, name, owner_id) VALUES ('00000000-0000-4000-8000-000000000102', 'MixedTeam', $1)", [ids[2]]);
  await db.query("INSERT INTO student_group_members VALUES ('00000000-0000-4000-8000-000000000102', $1, 'accepted')", [ids[8]]);

  await actor(coordUser, async () => {
    await db.query("SELECT set_event_registration_limits('team-cap', 4, '{\"2021\": 1}'::jsonb)");
  }, { role: 'coordinator', coordinator_event_id: 'team-cap' });

  // Alpha21 has 2 members from 2021 -> exceeds quota 1 -> rejected atomically
  await actor(ids[0], async () => {
    await expect(checkout('team-cap', [ids[0], ids[1]], 'Alpha21')).rejects.toThrow(/Not enough spots left for 2021/);
  });
  expect((await db.query("SELECT * FROM registrations WHERE event_id='team-cap'")).rows).toHaveLength(0);

  // MixedTeam has 1 from 2021 and 1 from 2022 -> fits within 2021 quota (1)
  await actor(ids[2], async () => {
    expect((await checkout('team-cap', [ids[2], ids[8]], 'MixedTeam')).success).toBe(true);
  });
  expect((await db.query("SELECT current_registrations FROM events WHERE id='team-cap'")).rows[0].current_registrations).toBe(1);

  // Hidden event slots hidden from anon/students, visible to coordinator
  await db.query("INSERT INTO events(id, title, visible, max_participants) VALUES ('hidden-ev', 'Secret', false, 5)");
  await actor(null, async () => {
    const res = await db.query<{ s: any }>("SELECT event_registration_slots('hidden-ev') s");
    expect(res.rows[0].s).toEqual({});
    const pub = await db.query<{ p: any }>("SELECT get_public_event_registration_slots() p");
    expect(pub.rows[0].p).not.toHaveProperty('hidden-ev');
    expect(pub.rows[0].p).toHaveProperty('batch-cap');
    await expect(db.query("SELECT event_batch_registration_counts('batch-cap')")).rejects.toThrow(/permission denied/);
  });
});

it('rejects coordinator custom/non-admin batches and p_allowed_batches changes while allowing total-only caps', async () => {
  await createEvent('admin-restricted');

  await actor(coordUser, async () => {
    await expect(
      db.query("SELECT set_event_registration_limits('admin-restricted', NULL, '{\"FakeBatch2099\": 5}'::jsonb)")
    ).rejects.toThrow(/not configured by Admin/i);

    await expect(
      db.query("SELECT set_event_registration_limits('admin-restricted', NULL, '{}'::jsonb, ARRAY['2021', 'FakeBatch'])")
    ).rejects.toThrow(/Only Admin/i);
  }, { role: 'coordinator', coordinator_event_id: 'admin-restricted' });

  // When Admin restricts eligible batches on the event itself, coordinator can only cap those batches
  await db.query("UPDATE events SET registration_participant_types = ARRAY['2021'] WHERE id = 'admin-restricted'");
  await actor(coordUser, async () => {
    await expect(
      db.query("SELECT set_event_registration_limits('admin-restricted', NULL, '{\"2022\": 3}'::jsonb)")
    ).rejects.toThrow(/not configured by Admin/i);

    const res = await db.query<{ slots: any }>(
      "SELECT set_event_registration_limits('admin-restricted', 12, '{\" 2021 \": 4}'::jsonb) slots"
    );
    expect(res.rows[0].slots.batch_limits).toEqual({ '2021': 4 });
    expect(res.rows[0].slots.total_limit).toBe(12);
  }, { role: 'coordinator', coordinator_event_id: 'admin-restricted' });

  // Even when Admin has configured zero batches in site_settings, total-only limits still work
  await createEvent('total-only-empty-batches');
  await db.query("UPDATE site_settings SET registration_participant_types = '[]'::jsonb WHERE id = 1");
  await actor(coordUser, async () => {
    const res = await db.query<{ slots: any }>(
      "SELECT set_event_registration_limits('total-only-empty-batches', 5, '{}'::jsonb) slots"
    );
    expect(res.rows[0].slots.total_limit).toBe(5);
    await expect(
      db.query("SELECT set_event_registration_limits('total-only-empty-batches', 5, '{\"2021\": 2}'::jsonb)")
    ).rejects.toThrow(/No batches configured by Admin/i);
  }, { role: 'coordinator', coordinator_event_id: 'total-only-empty-batches' });

  // Restore site_settings for cleanliness
  await db.query("UPDATE site_settings SET registration_participant_types = '[\"2021\", \"2022\", \"2023\", \"Select Batch\", \".hidden\"]'::jsonb WHERE id = 1");
});
