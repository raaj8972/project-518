// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CoordinatorDashboard } from '../src/components/coordinator/CoordinatorDashboard';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refreshAll: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  dualRead: vi.fn(),
  dualUpdate: vi.fn(),
  getSession: vi.fn(),
}));

let mockEvent: any = {
  id: 42,
  title: 'Fashion Show',
  registration_open: true,
  max_participants: 30,
  registration_participant_quotas: { '2021': 7, LegacyFake: 4 },
};
let mockEvents = [mockEvent];
let mockSiteSettings: any = { registration_participant_types: ['2021', '2022', '2023', 'Select Batch', '.hidden'] };
const mockUpdateEvent = vi.fn();

vi.mock('../src/context/DataContext', () => ({
  useData: () => ({
    events: mockEvents,
    updateEvent: mockUpdateEvent,
    siteSettings: mockSiteSettings,
    refreshAll: mocks.refreshAll,
  }),
}));

vi.mock('../src/utils/reportExport', () => ({ exportPdf: vi.fn() }));

vi.mock('../src/components/ToastProvider', () => ({
  useToast: () => ({ push: mocks.push }),
}));

vi.mock('../src/lib/dualDb', () => ({
  dualRead: mocks.dualRead,
  dualUpdate: mocks.dualUpdate,
  invalidateTableCache: vi.fn(),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getSession: mocks.getSession, signOut: vi.fn().mockResolvedValue({}) },
    from: mocks.from,
    rpc: mocks.rpc,
    channel: () => ({
      on() { return this; },
      subscribe() { return { unsubscribe() {} }; },
    }),
  },
}));

vi.mock('../src/hooks/usePdfBranding', () => ({
  usePdfBranding: () => ({ loading: false, error: null, watermarkDataUrl: 'data:image/png;base64,a', stampDataUrl: 'data:image/png;base64,a', reload: vi.fn() }),
}));

vi.mock('../src/hooks/useSupportUnread', () => ({ useSupportUnread: () => 0 }));
vi.mock('../src/services/eventWhatsAppGroups', () => ({ getEventWhatsAppGroup: vi.fn().mockResolvedValue('') }));
vi.mock('../src/components/coordinator/EventRoundsSection', () => ({ EventRoundsSection: () => null }));
vi.mock('../src/components/shared/AnnouncementsPanel', () => ({ AnnouncementsPanel: () => null }));
vi.mock('../src/components/shared/ChatPanel', () => ({ ChatPanel: () => null }));
vi.mock('../src/components/BrandMark', () => ({ BrandMark: () => <span data-brand /> }));
vi.mock('../src/components/PrivateMedia', () => ({ PrivateMediaImage: () => null }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  sessionStorage.setItem('coordinator_session', JSON.stringify({
    eventId: 42,
    eventTitle: 'Fashion Show',
    token: 'coord-token',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  }));
  mocks.getSession.mockResolvedValue({
    data: { session: { user: { id: 'coord-u', app_metadata: { role: 'coordinator', coordinator_event_id: '42' } } } },
  });
  mockEvent = {
    id: 42,
    title: 'Fashion Show',
    registration_open: true,
    max_participants: 30,
    registration_participant_quotas: { '2021': 7, LegacyFake: 4 },
  };
  mockEvents = [mockEvent];
  mockSiteSettings = { registration_participant_types: ['2021', '2022', '2023', 'Select Batch', '.hidden'] };
  mocks.dualRead.mockResolvedValue({ data: [], source: 'supabase' });
  mocks.from.mockImplementation((table: string) => {
    const q: any = {
      select() { return q; },
      eq() { return q; },
      in() { return q; },
      order() { return q; },
      then(resolve: any) {
        const data = table === 'cr_batches' ? [{ batch: 'CRFake2099' }] : [];
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return q;
  });
  mocks.rpc.mockImplementation((fn: string, args: any) => {
    if (fn === 'get_coordinator_event_iqmg_numbers') return Promise.resolve({ data: [], error: null });
    if (fn === 'event_registration_slots') {
      return Promise.resolve({
        data: {
          total_limit: 30,
          total_used: 5,
          total_remaining: 25,
          batch_limits: { '2021': 7 },
          batch_used: { '2021': 5 },
          batch_remaining: { '2021': 2 },
        },
        error: null,
      });
    }
    if (fn === 'set_event_registration_limits') {
      return Promise.resolve({
        data: {
          total_limit: args.p_max_participants,
          total_used: 5,
          total_remaining: args.p_max_participants != null ? Math.max(args.p_max_participants - 5, 0) : null,
          batch_limits: args.p_batch_quotas,
          batch_used: { '2021': 5 },
          batch_remaining: { '2021': Math.max((args.p_batch_quotas['2021'] ?? 0) - 5, 0) },
        },
        error: null,
      });
    }
    return Promise.resolve({ data: null, error: null });
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('shows only Admin-configured batches without custom creation or fake defaults and saves clean quotas', async () => {
  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CoordinatorDashboard />
      </MemoryRouter>
    );
  });

  // Switch to Event Settings tab
  const settingsBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Event Settings'))!;
  expect(settingsBtn).toBeTruthy();
  await act(async () => { settingsBtn.click(); });

  // Verify ONLY Admin batches (2021, 2022, 2023) appear — no placeholders, no cr_batches, no hardcoded defaults, no + Add button
  const batch2021Input = host.querySelector<HTMLInputElement>('input[aria-label="Limit for 2021"]')!;
  const batch2022Input = host.querySelector<HTMLInputElement>('input[aria-label="Limit for 2022"]')!;
  expect(batch2021Input.value).toBe('7');
  expect(batch2022Input.value).toBe('');
  expect(host.querySelector('input[aria-label="Limit for 2023"]')).toBeTruthy();
  expect(host.querySelector('input[aria-label="Limit for CRFake2099"]')).toBeNull();
  expect(host.querySelector('input[aria-label="Limit for Batch 2024"]')).toBeNull();
  expect(host.querySelector('input[aria-label="Limit for Select Batch"]')).toBeNull();
  expect(host.querySelector('input[aria-label="Limit for LegacyFake"]')).toBeNull();
  expect(host.textContent).not.toContain('Add custom batch');
  expect(host.textContent).not.toContain('+ Add');

  // Update 2022 limit to 10
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(batch2022Input, '10');
    batch2022Input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  const saveBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Save Limits'))!;
  await act(async () => { saveBtn.click(); });

  // Stale LegacyFake key is stripped; only Admin-configured batches are sent
  expect(mocks.rpc).toHaveBeenCalledWith('set_event_registration_limits', {
    p_event_id: '42',
    p_max_participants: 30,
    p_batch_quotas: { '2021': 7, '2022': 10 },
  });
  expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
});

it('shows loading state when siteSettings is pending, never shows fake batches when empty, and respects event-restricted batches', async () => {
  mockSiteSettings = null;
  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CoordinatorDashboard />
      </MemoryRouter>
    );
  });
  const settingsBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Event Settings'))!;
  await act(async () => { settingsBtn.click(); });
  expect(host.textContent).toContain('Loading batches configured by Admin');
  expect(host.textContent).not.toContain('Batch 2024');

  // Loaded empty Admin batch list -> empty state, zero fake batches
  mockSiteSettings = { registration_participant_types: [] };
  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CoordinatorDashboard />
      </MemoryRouter>
    );
  });
  expect(host.textContent).toContain('No batches configured by Admin yet');
  expect(host.textContent).not.toContain('Batch 2024');

  // Admin restricted this event specifically to ['2021', '2023']
  mockSiteSettings = { registration_participant_types: ['2021', '2022', '2023'] };
  mockEvent = { ...mockEvent, registration_participant_types: ['2021', '2023'] };
  mockEvents = [mockEvent];
  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CoordinatorDashboard />
      </MemoryRouter>
    );
  });
  expect(host.querySelector('input[aria-label="Limit for 2021"]')).toBeTruthy();
  expect(host.querySelector('input[aria-label="Limit for 2023"]')).toBeTruthy();
  expect(host.querySelector('input[aria-label="Limit for 2022"]')).toBeNull();
});
