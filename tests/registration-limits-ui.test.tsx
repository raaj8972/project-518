// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getEventLimitStatus, type EventRegistrationSlots } from '../src/utils/eventUtils';
import { EventCard } from '../src/components/Events/EventCard';
import { CartDrawer } from '../src/components/CartDrawer';

const mocks = vi.hoisted(() => ({
  items: [] as any[],
  event: {} as any,
  slots: {} as any,
  profileBatch: '2021',
  rpc: vi.fn(),
  from: vi.fn(),
  close: vi.fn(),
  clear: vi.fn(),
  remove: vi.fn(),
  addToCart: vi.fn(),
  check: vi.fn(),
}));

vi.mock('../src/context/EventCartContext', () => ({
  useEventCart: () => ({
    cartItems: mocks.items,
    cartCount: mocks.items.length,
    isDrawerOpen: true,
    closeDrawer: mocks.close,
    clearCart: mocks.clear,
    removeFromCart: mocks.remove,
    addToCart: mocks.addToCart,
  }),
}));

vi.mock('../src/context/StudentAuthContext', () => ({
  useStudentAuth: () => ({
    user: { id: 'student-1', email: 'student1@example.test' },
    profile: { full_name: 'Student 1', batch: mocks.profileBatch, is_approved: true },
    isAuthenticated: true,
    isProfileComplete: true,
  }),
}));

vi.mock('../src/hooks/useScheduleClashCheck', () => ({
  useScheduleClashCheck: () => ({ check: mocks.check, reset: vi.fn(), notice: null }),
}));

vi.mock('../src/hooks/useDomainRealtime', () => ({
  useDomainRealtime: () => {},
}));

vi.mock('../src/hooks/useFestivalDialog', () => ({
  useFestivalDialog: () => ({ current: null }),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc },
}));

vi.mock('qrcode.react', () => ({ QRCodeSVG: () => <svg data-payment-qr /> }));
vi.mock('react-hot-toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  mocks.profileBatch = '2021';
  mocks.check.mockResolvedValue(true);
  mocks.items = [{ id: 'ev-1', title: 'Fashion Show', isTeam: false, payment_enabled: true, payment_amount: 200, coordinator_upi_id: 'coord@upi' }];
  mocks.event = {
    id: 'ev-1',
    title: 'Fashion Show',
    registration_open: true,
    visible: true,
    registration_default_mode: 'individual',
    payment_enabled: true,
    payment_amount: 200,
    coordinator_upi_id: 'coord@upi',
    max_participants: 30,
    current_registrations: 7,
    registration_participant_quotas: { '2021': 7 },
    registration_participant_types: [],
  };
  mocks.slots = {
    total_limit: 30,
    total_used: 7,
    total_remaining: 23,
    batch_limits: { '2021': 7 },
    batch_used: { '2021': 7 },
    batch_remaining: { '2021': 0 },
  };
  mocks.from.mockImplementation((table: string) => {
    const query: any = {
      select() { return query; },
      eq() { return query; },
      in() { return query; },
      then(resolve: any) {
        const data = table === 'events'
          ? [mocks.event]
          : table === 'profiles'
            ? [{ id: 'student-1', full_name: 'Student 1', batch: mocks.profileBatch }]
            : [];
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return query;
  });
  mocks.rpc.mockImplementation((fn: string) => {
    if (fn === 'event_registration_slots') return Promise.resolve({ data: mocks.slots, error: null });
    return Promise.resolve({ data: { success: true }, error: null });
  });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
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
  vi.unstubAllGlobals();
});

it('computes total and batch-wise limit statuses accurately', () => {
  const slots: EventRegistrationSlots = {
    total_limit: 30,
    total_used: 12,
    total_remaining: 18,
    batch_limits: { '2021': 7, '2023': 0 },
    batch_used: { '2021': 7, '2022': 5 },
    batch_remaining: { '2021': 0, '2023': 0 },
  };

  const fullBatch = getEventLimitStatus({ max_participants: 30 }, slots, '2021');
  expect(fullBatch.isTotalFull).toBe(false);
  expect(fullBatch.isBatchFull).toBe(true);
  expect(fullBatch.isFullForViewer).toBe(true);
  expect(fullBatch.fullReason).toContain('2021');

  const openBatch = getEventLimitStatus({ max_participants: 30 }, slots, '2022');
  expect(openBatch.isFullForViewer).toBe(false);
  expect(openBatch.totalRemaining).toBe(18);
  expect(openBatch.viewerBatchLimit).toBeNull();

  const closedBatch = getEventLimitStatus({ max_participants: 30 }, slots, '2023');
  expect(closedBatch.isBatchClosed).toBe(true);
  expect(closedBatch.isFullForViewer).toBe(true);

  const unlimited = getEventLimitStatus({ registration_open: true }, null, '2021');
  expect(unlimited.hasAnyLimit).toBe(false);
  expect(unlimited.isFullForViewer).toBe(false);
});

it('displays batch/total limit status on EventCard and blocks full batches in EventDetailsModal', async () => {
  const onRegister = vi.fn();
  const sampleEvent = {
    id: 11,
    title: 'Solo Singing',
    category: 'Cultural',
    description: 'Sing solo.',
    registration_open: true,
    max_participants: 30,
    registration_participant_quotas: { '2021': 7 },
  };
  const slots: EventRegistrationSlots = {
    total_limit: 30,
    total_used: 7,
    total_remaining: 23,
    batch_limits: { '2021': 7 },
    batch_used: { '2021': 7 },
    batch_remaining: { '2021': 0 },
  };

  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <EventCard
          event={sampleEvent}
          index={0}
          isOwner={false}
          isFlipped={true}
          onFlip={() => {}}
          onRegister={onRegister}
          onOpenRules={() => {}}
          isRulesExpanded={false}
          onToggleRules={() => {}}
          eventWinners={[]}
          coordinators={[]}
          posterFit="cover"
          updateEvent={async () => {}}
          slots={slots}
          studentBatch="2021"
        />
      </MemoryRouter>
    );
  });

  expect(host.querySelector('.arena-status')?.textContent).toContain('Full for 2021');
  const detailBtn = document.querySelector('.arena-details-footer button') as HTMLButtonElement;
  expect(detailBtn.disabled).toBe(true);
  expect(detailBtn.textContent).toContain('Batch full');
  expect(document.querySelector('.arena-capacity')?.textContent).toContain('23 of 30 remaining');
  expect(document.querySelector('.arena-capacity')?.textContent).toContain('2021: Full (7/7)');
});

it('blocks paid checkout BEFORE showing UPI QR when the student batch quota is full', async () => {
  await act(async () => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CartDrawer />
      </MemoryRouter>
    );
  });

  const consentBox = document.querySelector<HTMLInputElement>('.event-cart-drawer input[type="checkbox"]')!;
  expect(consentBox).toBeTruthy();
  await act(async () => { consentBox.click(); });

  const submitBtn = [...document.querySelectorAll<HTMLButtonElement>('.event-cart-drawer button')]
    .find(b => b.textContent?.includes('Continue to payment'))!;
  expect(submitBtn).toBeTruthy();

  await act(async () => { submitBtn.click(); });

  expect(document.querySelector('[data-payment-qr]')).toBeNull();
  expect(document.querySelector('.event-cart-drawer [role="alert"]')?.textContent).toContain('Registration full for 2021');
  expect(mocks.rpc).not.toHaveBeenCalledWith('checkout_student_event', expect.anything());
});
