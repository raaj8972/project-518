// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { availableEventCategories, eventCategory, eventCategoryLabel, filterEventCatalog } from '../src/utils/eventPresentation';
import { makeEventDraft, serializeEventDraft } from '../src/components/admin/events/eventEditor';
import { Events } from '../src/pages/Events';

const mocks = vi.hoisted(() => ({ data: {} as any }));

vi.mock('../src/context/DataContext', () => ({ useData: () => mocks.data }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: null, isAuthenticated: false }),
}));
vi.mock('../src/context/StudentAuthContext', () => ({
  useStudentAuth: () => ({ isAuthenticated: false, isProfileComplete: true, isApproved: true, profile: null }),
}));
vi.mock('../src/context/EventCartContext', () => ({
  useEventCart: () => ({ addToCart: vi.fn(), isInCart: () => false, items: [], setIsOpen: vi.fn() }),
}));
vi.mock('../src/services/roundWinners', () => ({
  getRoundWinners: vi.fn().mockResolvedValue([]),
}));
vi.mock('../src/services/studentRewards', () => ({
  getStudentScoreboard: vi.fn().mockResolvedValue([]),
}));
vi.mock('../src/services/registrations', () => ({
  getStudentEventRegistrations: vi.fn().mockResolvedValue([]),
}));
vi.mock('../src/services/eventRegistrationSlots', () => ({
  fetchPublicEventRegistrationSlots: vi.fn().mockResolvedValue({}),
}));
vi.mock('../src/components/CartDrawer', () => ({ CartDrawer: () => null }));
vi.mock('../src/components/SEO', () => ({ SEO: () => null }));
vi.mock('../src/components/Events/EventsArenaHero', () => ({ EventsArenaHero: () => <div /> }));
vi.mock('../src/components/ToastProvider', () => ({ useToast: () => ({ addToast: vi.fn() }) }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.data = {
    events: [
      { id: 'ev-1', title: 'Battle of Bands', category: 'Cultural', visible: true, registration_open: true },
      { id: 'ev-2', title: 'Robotics Challenge', category: 'Technical', visible: true, registration_open: true },
    ],
    eventCategories: [
      { id: 2, name: 'Technical', order_position: 1, color: '#3B82F6', description: 'Tech' },
      { id: 1, name: 'Cultural', order_position: 2, color: '#8B5CF6', description: 'Stage' },
    ],
    eventCoordinators: [],
    eventWinners: [],
    connectionStatus: 'ok',
    loading: false,
    refreshAll: vi.fn(),
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it('preserves and sorts dynamic Supabase event_categories without collapsing Technical to Cultural', () => {
  const ordered = availableEventCategories(mocks.data.eventCategories);
  expect(ordered).toEqual(['Technical', 'Cultural']);
  expect(eventCategory('technical', mocks.data.eventCategories)).toBe('Technical');
  expect(eventCategoryLabel('Robotics')).toBe('Robotics');

  const filtered = filterEventCatalog(mocks.data.events, '', 'Technical', 'published', mocks.data.eventCategories);
  expect(filtered.map(item => item.title)).toEqual(['Robotics Challenge']);

  const draft = makeEventDraft(mocks.data.events[1] as any, [], '', mocks.data.eventCategories);
  expect(draft.fields.category).toBe('Technical');
  expect(serializeEventDraft(draft, mocks.data.eventCategories).category).toBe('Technical');
});

it('renders dynamic backend categories in public /events filter bar and filters accurately', async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    )
  );

  const buttons = [...host.querySelectorAll<HTMLButtonElement>('.arena-category-button')];
  expect(buttons.map(b => b.textContent?.trim())).toEqual(['All', 'Technical', 'Cultural']);

  const technicalBtn = buttons.find(b => b.textContent?.includes('Technical'))!;
  await act(async () => { technicalBtn.click(); });
  const cards = [...host.querySelectorAll('.arena-event')];
  expect(cards).toHaveLength(1);
  expect(cards[0].textContent).toContain('Robotics Challenge');
});
