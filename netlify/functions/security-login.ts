import { trustedClientIp } from './lib/client-ip';
import { checkLoginRateLimit, verifyRequestOrigin } from './lib/api-security';
import type { Handler } from '@netlify/functions';
import { createHash } from 'node:crypto';
import { getSupabaseClient } from './lib/supabase';
import { issueStaffMagicLink } from './lib/staff-session';

export const handler: Handler = async event => {
  const reply = (statusCode: number, body: unknown) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
  const deniedOrigin = verifyRequestOrigin(event.headers);
  if (deniedOrigin) return deniedOrigin;
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
  try {
    const { username, password } = JSON.parse(event.body || '{}');
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password || password.length > 128) return reply(400, { error: 'Name and PIN/password are required' });
    const client = getSupabaseClient(true);
    const ip = trustedClientIp(event.headers);
    const rateDenied = await checkLoginRateLimit(client, ip);
    if (rateDenied) return rateDenied;
    const { data, error } = await client.rpc('authenticate_security_user', { p_username: username.trim(), p_password: password });
    if (error || !data?.success) { await client.rpc('record_failed_attempt', { request_ip: ip }); return reply(401, { error: 'Invalid name or PIN/password' }); }
    const identity=data.user.username;
    if(typeof identity!=='string'||!identity)throw new Error('Identity unavailable');
    const email = `security-${createHash('sha256').update(identity).digest('hex').slice(0, 32)}@staff.ricorrenza.fun`;
    const session = await issueStaffMagicLink(client, email, { role: 'security', security_username: identity });
    return reply(200, { user: data.user, ...session });
  } catch { return reply(500, { error: 'Security login is unavailable. Check the server configuration.' }); }
};
