// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventCategoriesManagement } from '../src/components/admin/EventCategoriesManagement';
import { OwnerAdminLayout } from '../src/components/admin/layout/OwnerAdminLayout';
import FeaturedEventsSection from '../src/components/Home/FeaturedEventsSection';
import { getAdminSections } from '../src/constants/adminSections';

const mocks = vi.hoisted(() => ({ data: {} as any, saveSettings: vi.fn(), bulkGallery: vi.fn(), updateCat: vi.fn() }));

vi.mock('../src/context/DataContext', () => ({ useData: () => mocks.data }));
vi.mock('../src/hooks/useApprovals', () => ({
  useApprovals: () => ({ checkRequiresApproval: async () => false, submitForApproval: vi.fn() }),
}));
vi.mock('../src/components/ImageUpload', () => ({ ImageUpload: () => null }));
vi.mock('../src/components/VideoUpload', () => ({ VideoUpload: () => null }));
vi.mock('../src/components/admin/InlineDescriptionAI', () => ({ InlineDescriptionAI: () => null }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { fn(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  mocks.saveSettings.mockReset().mockResolvedValue(undefined);
  mocks.bulkGallery.mockReset().mockResolvedValue(undefined);
  mocks.updateCat.mockReset().mockResolvedValue(undefined);
  mocks.data = {
    events: [{ id: 10, title: 'Hackathon', category: 'Technical' }],
    eventCategories: [
      { id: 1, name: 'Cultural', description: 'Stage & Music', color: '#8B5CF6', order_position: 1 },
      { id: 2, name: 'Technical', description: 'Code & Robotics', color: '#3B82F6', order_position: 2 },
    ],
    galleryImages: [{ id: 101, category: 'Cultural', title: 'Opening', src: 'https://example.com/1.jpg', year: '2026' }],
    gallerySettings: { id: 1, show_profile_selector: true, profile_categories: null },
    addEventCategory: vi.fn(),
    updateEventCategory: mocks.updateCat,
    deleteEventCategory: vi.fn(),
    reorderEventCategories: vi.fn(),
    updateGallerySettings: mocks.saveSettings,
    bulkUpdateGalleryImages: mocks.bulkGallery,
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const findBtn = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    b => b.textContent?.trim() === label || b.textContent?.trim().includes(label)
  )!;

it('pins Categories directly in the admin left sidebar so it is reachable without expanding Events', async () => {
  const onSelect = vi.fn();
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/admin/site-settings']}>
        <OwnerAdminLayout
          user={{ email: 'owner@example.test' }}
          isOwner
          isAdmin
          activeTab="site-settings"
          setActiveTab={onSelect}
          visibleTabs={getAdminSections(true)}
          isSidebarOpen={false}
          setIsSidebarOpen={vi.fn()}
          onLogout={vi.fn()}
          onNavigateHome={vi.fn()}
          autoLogoutEnabled={false}
          setAutoLogoutEnabled={vi.fn()}
          isTOTPEnabled
        >
          <p>Settings</p>
        </OwnerAdminLayout>
      </MemoryRouter>
    )
  );
  const pinned = host.querySelector<HTMLButtonElement>('.admin-pinned-categories');
  expect(pinned?.textContent).toContain('Categories');
  await act(async () => { pinned!.click(); });
  expect(onSelect).toHaveBeenCalledWith('categories');
});

it('uses simplified name-only form in Global Categories without extra gallery card editors', async () => {
  await act(async () => root.render(<EventCategoriesManagement />));

  expect(host.querySelector('.global-gallery-categories')).toBeNull();
  expect(host.textContent).toContain('1 gallery photos');

  await act(async () => { findBtn('Add category').click(); });
  expect(document.querySelector('#category-editor textarea')).toBeNull();
  expect(document.querySelector('#category-editor input[type="color"]')).toBeNull();

  const nameInput = document.querySelector<HTMLInputElement>('#category-editor input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(nameInput, 'Fine Arts');
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    document.getElementById('category-editor')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

  expect(mocks.data.addEventCategory).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Fine Arts', description: 'Fine Arts' })
  );
});

it('filters homepage FeaturedEventsSection using global event categories', async () => {
  await act(async () =>
    root.render(
      <FeaturedEventsSection
        hasManyEvents
        eventCategories={mocks.data.eventCategories}
        featuredEvents={[
          { id: 1, title: 'Dance Showdown', description: 'Stage dance', category: 'Cultural', image: '/a.jpg', featured: true },
          { id: 2, title: 'Code Combat', description: 'Hackathon', category: 'Technical', image: '/b.jpg', featured: true },
        ]}
      />
    )
  );

  const filters = [...host.querySelectorAll<HTMLButtonElement>('.festival-spotlight-filters button')];
  expect(filters.map(b => b.textContent?.trim())).toEqual(['All', 'Cultural', 'Technical']);
  await act(async () => { filters.find(b => b.textContent === 'Technical')!.click(); });
  const visibleTitles = [...host.querySelectorAll('.event-spotlight-card h3')].map(el => el.textContent);
  expect(visibleTitles).toEqual(['Code Combat']);
});
