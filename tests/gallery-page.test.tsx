// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Gallery } from '../src/pages/Gallery';
import { resolveGalleryProfiles } from '../src/utils/galleryCategories';

const mocks = vi.hoisted(() => ({ data: {} as any }));

vi.mock('../src/context/DataContext', () => ({ useData: () => mocks.data }));
vi.mock('../src/components/SEO', () => ({ SEO: () => null }));
vi.mock('../src/components/gallery/NetflixGallery', () => ({
  NetflixGallery: ({ images }: { images: Array<{ id: number; category: string; alt: string }> }) => (
    <div data-testid="netflix-gallery">
      {images.map(image => (
        <span key={image.id} data-category={image.category}>
          {image.alt}
        </span>
      ))}
    </div>
  ),
}));
vi.mock('../src/lib/supabase', () => ({
  supabase: { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) },
}));

let host: HTMLDivElement;
let root: Root;

const img = (id: number, category: string, title = `Photo ${id}`) => ({
  id,
  src: `https://images.example/${id}.jpg`,
  category,
  subcategory: 'Album',
  title,
  year: '2026',
});

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  mocks.data = {
    galleryImages: [img(1, 'Cultural', 'Dance'), img(2, 'Concert', 'Band Night'), img(3, 'Academic', 'Symposium')],
    gallerySettings: { id: 1, show_profile_selector: true, profile_categories: null },
    loading: false,
    sanitizeUrl: (url: string) => url,
    loadGalleryImages: vi.fn(),
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const renderGallery = async () => {
  await act(async () => root.render(<Gallery />));
};

it('derives profiles from active photo categories or global eventCategories (no hardcoded Sports card)', async () => {
  mocks.data.galleryImages = [img(1, 'Cultural', 'Stage')];
  await renderGallery();
  let profileButtons = [...host.querySelectorAll('button')];
  expect(profileButtons.map(b => b.textContent)).toHaveLength(1);
  expect(profileButtons[0].textContent).toContain('Cultural');
  expect(host.textContent).not.toContain('Sports');

  mocks.data = {
    ...mocks.data,
    eventCategories: [
      { id: 1, name: 'Cultural', description: 'Traditional and contemporary cultural performances', order_position: 1 },
      { id: 2, name: 'Technical', description: 'Technology, innovation, and engineering competitions', order_position: 2 },
    ],
  };
  await renderGallery();
  expect(host.querySelector('.gallery-profiles-row')).not.toBeNull();
  profileButtons = [...host.querySelectorAll('button.gallery-profile-card')];
  expect(profileButtons).toHaveLength(2);
  expect(profileButtons[0].querySelector(':scope > span')?.textContent).toBe('Cultural');
  expect(profileButtons[1].querySelector(':scope > span')?.textContent).toBe('Technical');
  expect(profileButtons[0].querySelectorAll(':scope > span')).toHaveLength(1);
  expect(host.textContent).not.toContain('Traditional and contemporary cultural performances');
  expect(host.textContent).not.toContain('Technology, innovation, and engineering competitions');
});

it('renders exact admin-configured profile count (2 or 4) and hides disabled profiles', async () => {
  mocks.data.gallerySettings = {
    id: 1,
    show_profile_selector: true,
    profile_categories: [
      { id: 'Concert', label: 'Live Concert', subtitle: 'Main stage', theme: 'amber', enabled: true },
      { id: 'Academic', label: 'Symposium', subtitle: 'Medical talks', theme: 'cyan', enabled: true },
      { id: 'HiddenSet', label: 'Archive', subtitle: 'Hidden', theme: 'rose', enabled: false },
    ],
  };
  await renderGallery();
  const buttons = [...host.querySelectorAll('button')];
  expect(buttons).toHaveLength(2);
  expect(buttons[0].textContent).toContain('Live Concert');
  expect(buttons[1].textContent).toContain('Symposium');
  expect(host.textContent).not.toContain('Archive');

  await act(async () => {
    buttons[0].click();
    vi.advanceTimersByTime(750);
  });
  const renderedItems = [...host.querySelectorAll('[data-testid="netflix-gallery"] span')];
  expect(renderedItems).toHaveLength(1);
  expect(renderedItems[0].textContent).toBe('Band Night');
  expect(host.textContent).toContain('← Back to Profiles');

  mocks.data = {
    ...mocks.data,
    gallerySettings: {
      id: 1,
      show_profile_selector: true,
      profile_categories: [
        { id: 'Cultural', label: 'Cultural', subtitle: 'A', theme: 'violet', enabled: true },
        { id: 'Concert', label: 'Concert', subtitle: 'B', theme: 'amber', enabled: true },
        { id: 'Fine Arts', label: 'Fine Arts', subtitle: 'C', theme: 'rose', enabled: true },
        { id: 'Academic', label: 'Academic', subtitle: 'D', theme: 'cyan', enabled: true },
      ],
    },
  };
  await renderGallery();
  await act(async () => {
    const backBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Back to Profiles'));
    backBtn?.click();
  });
  expect(host.querySelectorAll('button')).toHaveLength(4);
});

it('skips the profile chooser when show_profile_selector is false and guards Sports when disabled', async () => {
  mocks.data.gallerySettings = {
    id: 1,
    show_profile_selector: false,
    profile_categories: [
      { id: 'Cultural', label: 'Cultural', subtitle: 'Stage', theme: 'violet', enabled: true },
    ],
  };
  await renderGallery();
  expect(host.querySelector('h1')?.textContent || '').not.toContain('Which memories will you relive?');
  expect(host.querySelectorAll('[data-testid="netflix-gallery"] span')).toHaveLength(3);
  expect(host.textContent).not.toContain('← Back to Profiles');

  const resolved = resolveGalleryProfiles(
    {
      show_profile_selector: true,
      profile_categories: [
        { id: 'Sports', label: 'Sports', subtitle: 'Blocked', theme: 'emerald', enabled: true },
        { id: 'Cultural', label: 'Cultural', subtitle: 'Stage', theme: 'violet', enabled: true },
      ],
    },
    []
  );
  expect(resolved.map(item => item.id)).toEqual(['Cultural']);
});
