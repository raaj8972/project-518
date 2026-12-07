// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdminPasscodesPanel } from '../src/components/admin/AdminPasscodesPanel';

const mocks = vi.hoisted(() => ({
  isOwner: true,
  from: vi.fn(),
  rpc: vi.fn(),
  getValidToken: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('../src/context/DataContext', () => ({
  useData: () => ({
    isOwner: () => mocks.isOwner,
    siteSettings: { registration_participant_types: ['2024-2025', '2025-2026'] },
  }),
}));

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    getValidToken: mocks.getValidToken,
  }),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
  },
}));

let container: HTMLDivElement;
let root: Root;

const flush = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
});

beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.isOwner = true;
  mocks.getValidToken.mockResolvedValue('owner-jwt');
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.from.mockImplementation(() => {
    throw new Error('Browser must not query batch_crs directly');
  });
  mocks.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ rows: [{ batch: '2024-2025', updated_at: '2026-11-01T00:00:00Z' }] }),
  });
  vi.stubGlobal('fetch', mocks.fetch);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('loads CR batches via /api/portal-passwords instead of querying batch_crs directly', async () => {
  await act(async () => {
    root.render(<AdminPasscodesPanel section="cr" active={true} />);
  });
  await flush();

  expect(mocks.from).not.toHaveBeenCalled();
  expect(mocks.fetch).toHaveBeenCalledWith(
    '/api/portal-passwords',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer owner-jwt' }),
      body: JSON.stringify({ action: 'list', portal: 'cr' }),
    })
  );
  expect(container.textContent).toContain('2024-2025');
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it('shows an error alert when listing fails and clears it after a successful refresh', async () => {
  mocks.fetch
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Failed to load CR accounts.' }) })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rows: [{ batch: '2025-2026', updated_at: '2026-11-02T00:00:00Z' }] }),
    });

  await act(async () => {
    root.render(<AdminPasscodesPanel section="cr" active={true} />);
  });
  await flush();

  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Failed to load CR accounts.');

  const refreshBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent?.trim() === 'Refresh')!;
  await act(async () => {
    refreshBtn.click();
  });
  await flush();

  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain('2025-2026');
});
