// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  verifyToken: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  updateUserById: vi.fn(),
  getSignedUrl: vi.fn(),
}));

vi.mock('../netlify/functions/lib/auth-verify', () => ({
  verifyAdmin: mocks.verify,
  verifyToken: mocks.verifyToken,
}));

vi.mock('../netlify/functions/lib/supabase', () => {
  const client = {
    rpc: mocks.rpc,
    from: mocks.from,
    auth: {
      admin: {
        updateUserById: mocks.updateUserById,
      },
    },
  };
  return { supabase: client, getSupabaseClient: () => client };
});

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: mocks.getSignedUrl,
}));

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {},
  PutObjectCommand: class {},
}));

import { handler as crLogin } from '../netlify/functions/cr-login';
import { handler as coordinatorLogin } from '../netlify/functions/coordinator-login';
import { handler as securityLogin } from '../netlify/functions/security-login';
import { handler as verifyCouncil } from '../netlify/functions/verify-council';
import { handler as councilManage } from '../netlify/functions/council-manage';
import { handler as portalPasswords } from '../netlify/functions/portal-passwords';
import { handler as confirmReset } from '../netlify/functions/confirm-password-reset';
import { handler as requestReset } from '../netlify/functions/request-password-reset';
import { handler as publicSettings } from '../netlify/functions/public-security-settings';
import { handler as getR2UploadUrl } from '../netlify/functions/get-r2-upload-url';
import vercelHandler from '../api/[...path]';
import { createCouncilSessionToken } from '../netlify/functions/lib/council-session';
import DOMPurify from 'dompurify';
import { AboutSettings } from '../src/components/admin/AboutSettings';

vi.mock('../src/context/DataContext', () => ({
  useData: () => ({
    aboutSettings: {
      enabled: true,
      hero_title: 'ABOUT',
      hero_heading: 'HEADING',
      hero_paragraphs: ['<img src=x onerror=alert(1)>'],
      tracks: [],
      zones: [],
      stats: [],
    },
    updateAboutSettings: vi.fn(),
  }),
}));

vi.mock('../src/context/SavingProgressContext', () => ({
  useSavingProgress: () => ({
    withSteps: () => ({ next: vi.fn(), done: vi.fn(), error: vi.fn() }),
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('PORTAL_PASSWORD_VAULT_KEY', 'fixture-vault-secret-key-32b-length');
  vi.stubEnv('R2_ACCOUNT_ID', 'acct');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
  vi.stubEnv('R2_BUCKET_NAME', 'bucket');
  mocks.getSignedUrl.mockResolvedValue('https://r2.example.test/signed');
  mocks.verify.mockResolvedValue({ user: { id: 'admin-1', email: 'admin@example.test' }, isAdmin: true, isOwner: true });
  mocks.verifyToken.mockResolvedValue({ id: 'admin-1', email: 'admin@example.test' });
  mocks.rpc.mockResolvedValue({ data: { allowed: true }, error: null });
  mocks.from.mockImplementation(() => {
    const q: any = {
      select: () => q,
      eq: () => q,
      in: () => q,
      gt: () => q,
      delete: () => q,
      update: () => q,
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: null }),
    };
    return q;
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Security audit hardening regressions', () => {
  it('blocks disallowed cross-origin requests across standalone auth and portal endpoints', async () => {
    const evilHeaders = { origin: 'https://evil.example', 'content-type': 'application/json' };
    for (const [fn, method] of [
      [crLogin, 'POST'],
      [coordinatorLogin, 'POST'],
      [securityLogin, 'POST'],
      [verifyCouncil, 'POST'],
      [councilManage, 'POST'],
      [portalPasswords, 'POST'],
      [confirmReset, 'POST'],
      [requestReset, 'POST'],
      [publicSettings, 'GET'],
    ] as const) {
      const res: any = await fn({ httpMethod: method, headers: evilHeaders, body: '{}' } as any, {} as any, () => {});
      expect(res.statusCode).toBe(403);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('fails closed when login rate limiter returns null or malformed output', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    for (const [fn, body] of [
      [crLogin, { batch: '2026', password: 'secret' }],
      [coordinatorLogin, { eventId: 'ev-1', password: 'secret' }],
      [securityLogin, { username: 'guard1', password: 'secret' }],
      [verifyCouncil, { passcode: 'secret' }],
    ] as const) {
      const res: any = await fn({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) } as any, {} as any, () => {});
      expect(res.statusCode).toBe(503);
    }
  });

  it('blocks mass assignment in council-manage sponsor-update and masks catch errors', async () => {
    const councilToken = createCouncilSessionToken('valid-pass');
    const updateSpy = vi.fn();
    mocks.rpc.mockImplementation(async (name: string, args: any) => {
      if (name === 'check_rate_limit') return { data: { allowed: true }, error: null };
      if (name === 'verify_council_password') return { data: args.p_password === 'valid-pass', error: null };
      return { data: null, error: null };
    });
    mocks.from.mockImplementation((table: string) => {
      expect(table).toBe('council_sponsors');
      const q: any = {
        update: (payload: Record<string, unknown>) => {
          updateSpy(payload);
          return q;
        },
        eq: () => q,
        select: () => q,
        single: async () => ({ data: { id: 'sp-1', name: 'Acme' }, error: null }),
      };
      return q;
    });

    const badAmount: any = await councilManage({
      httpMethod: 'POST',
      headers: {},
      body: JSON.stringify({
        action: 'sponsor-update',
        councilToken,
        payload: { id: 'sp-1', updates: { committed_amount: -50 } },
      }),
    } as any, {} as any, () => {});
    expect(badAmount.statusCode).toBe(400);
    expect(updateSpy).not.toHaveBeenCalled();

    const okRes: any = await councilManage({
      httpMethod: 'POST',
      headers: {},
      body: JSON.stringify({
        action: 'sponsor-update',
        councilToken,
        payload: {
          id: 'sp-1',
          updates: { id: 'hijacked-id', created_at: '1999-01-01', name: ' Acme ', committed_amount: '5000' },
        },
      }),
    } as any, {} as any, () => {});
    expect(okRes.statusCode).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Acme', committed_amount: 5000 })
    );
    expect(updateSpy.mock.calls[0][0]).not.toHaveProperty('id');
    expect(updateSpy.mock.calls[0][0]).not.toHaveProperty('created_at');
  });

  it('sets no-store and masks internal errors on confirm-password-reset', async () => {
    const token = 'a'.repeat(64);
    mocks.from.mockImplementation((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        in: () => q,
        gt: () => q,
        delete: () => q,
        maybeSingle: async () => ({
          data: table === 'admin_reset_tokens' ? { email: 'admin@example.test', expires_at: new Date(Date.now() + 60000).toISOString() } : null,
          error: null,
        }),
        single: async () => ({ data: { user_id: 'admin-1' }, error: null }),
        then: (resolve: any) => Promise.resolve({ data: [{ email: 'admin@example.test' }], error: null }).then(resolve),
      };
      return q;
    });
    mocks.updateUserById.mockResolvedValue({ error: { message: 'secret internal goTrue detail' } });

    const res: any = await confirmReset({
      httpMethod: 'POST',
      headers: {},
      body: JSON.stringify({ token, newPassword: 'valid-password-123' }),
    } as any, {} as any, () => {});

    expect(res.statusCode).toBe(500);
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(res.headers['Content-Type']).toBe('application/json');
    expect(res.body).not.toContain('secret internal goTrue detail');
  });

  it('handles security_settings without panic_mode column in get-r2-upload-url', async () => {
    mocks.rpc.mockImplementation(async (name: string) =>
      name === 'consume_api_rate_limit' ? { data: true, error: null } : { data: { allowed: true }, error: null }
    );
    mocks.from.mockImplementation((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: table === 'security_settings'
            ? { id: 1, panic_mode_enabled: false }
            : table === 'admin_users'
              ? { role: 'admin', is_primary: false }
              : null,
          error: null,
        }),
      };
      return q;
    });

    const res: any = await getR2UploadUrl({
      httpMethod: 'POST',
      headers: { authorization: 'Bearer valid' },
      body: JSON.stringify({ filename: 'photo.png', filetype: 'image/png', fileSize: 1024 }),
    } as any, {} as any, () => {});

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).uploadUrl).toBe('https://r2.example.test/signed');
  });

  it('returns 404 for removed empty stub endpoints in api/[...path].ts', async () => {
    for (const stub of ['/api/purge-audit', '/api/client-ip', '/api/create-admin-device-session']) {
      let ended = '';
      const res: any = {
        statusCode: 200,
        headersSent: false,
        setHeader() {},
        end(chunk?: string | Buffer) {
          this.headersSent = true;
          ended = chunk ? chunk.toString() : '';
        },
      };
      await vercelHandler({ url: stub, method: 'POST', headers: {} } as any, res);
      expect(res.statusCode).toBe(404);
      expect(JSON.parse(ended)).toEqual({ error: 'API endpoint not found' });
    }
  });

  it('escapes HTML rather than returning raw markup if DOMPurify throws in AboutSettings', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(DOMPurify, 'sanitize').mockImplementation(() => {
      throw new Error('sanitizer failed');
    });
    const container = document.createElement('div');
    document.body.append(container);
    const root: Root = createRoot(container);

    await act(async () => {
      root.render(<AboutSettings />);
    });

    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).toContain('&lt;img src=x onerror=alert(1)&gt;');

    await act(async () => root.unmount());
    container.remove();
  });
});
