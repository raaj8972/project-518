// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SITE_FEATURES } from '../src/constants/siteFeatures';
import { getAdminSections } from '../src/constants/adminSections';
import { OwnerAdminLayout } from '../src/components/admin/layout/OwnerAdminLayout';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  SITE_FEATURES.adminOverview = false;
  await act(async () => root.unmount());
  container.remove();
});

it('hides the Admin Overview section by default and preserves it when re-enabled', async () => {
  expect(getAdminSections(true).some(section => section.id === 'overview')).toBe(false);
  expect(getAdminSections(false).some(section => section.id === 'overview')).toBe(false);

  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/admin/homepage']}>
        <OwnerAdminLayout
          user={{ email: 'owner@example.test' }}
          isOwner
          isAdmin
          activeTab="homepage"
          setActiveTab={vi.fn()}
          visibleTabs={getAdminSections(true)}
          isSidebarOpen={false}
          setIsSidebarOpen={vi.fn()}
          onLogout={vi.fn()}
          onNavigateHome={vi.fn()}
          autoLogoutEnabled={false}
          setAutoLogoutEnabled={vi.fn()}
          isTOTPEnabled
        >
          <p>Homepage editor</p>
        </OwnerAdminLayout>
      </MemoryRouter>
    );
  });

  expect(container.querySelector('.admin-pinned-overview')).toBeNull();
  expect([...container.querySelectorAll('.owner-nav-link')].some(el => el.textContent?.trim() === 'Overview')).toBe(false);

  SITE_FEATURES.adminOverview = true;
  expect(getAdminSections(true).some(section => section.id === 'overview')).toBe(true);
});
