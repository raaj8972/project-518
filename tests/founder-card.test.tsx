// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { FounderCard } from '../src/components/RicoFamily/FounderCard';
import { DESIGNER_INSTAGRAM_URL } from '../src/constants/brand';

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it('renders highlighted Instagram name and handle for the System Designer card', async () => {
  await act(async () => {
    root.render(
      <FounderCard
        founder={{
          id: 'founder-raaj-legacy',
          name: 'RAAJ',
          role: 'System Designer',
          image: '/storage/uploads/raaj_founder.png',
          social_links: {
            instagram: DESIGNER_INSTAGRAM_URL,
          },
        }}
      />
    );
  });

  const instaLink = container.querySelector<HTMLAnchorElement>('a.family-designer-instagram');
  expect(instaLink).not.toBeNull();
  expect(instaLink?.href).toBe('https://www.instagram.com/i_amraaj__/');
  expect(instaLink?.textContent).toContain('Instagram');
  expect(instaLink?.textContent).toContain('@i_amraaj__');
  expect(instaLink?.getAttribute('aria-label')).toBe('RAAJ on Instagram (@i_amraaj__)');
});

it('supports raw @handle Instagram values and non-profile Instagram URLs cleanly', async () => {
  await act(async () => {
    root.render(
      <FounderCard
        founder={{
          id: 'founder-handle',
          name: 'Alex',
          role: 'Lead Developer',
          social_links: {
            instagram: '@alex.dev',
            youtube: 'https://youtube.com/@alexdev',
          },
          phone: '+91 98765 43210',
        }}
      />
    );
  });

  const instaLink = container.querySelector<HTMLAnchorElement>('a.family-designer-instagram');
  expect(instaLink?.href).toBe('https://www.instagram.com/alex.dev/');
  expect(instaLink?.textContent).toContain('@alex.dev');
  expect(container.querySelectorAll('.family-designer-socials a')).toHaveLength(3);

  await act(async () => {
    root.render(
      <FounderCard
        founder={{
          id: 'founder-fallback',
          name: 'Sam',
          role: 'Designer',
          social_links: {
            instagram: 'https://www.instagram.com/explore/',
          },
        }}
      />
    );
  });

  const fallbackLink = container.querySelector<HTMLAnchorElement>('a.family-designer-instagram');
  expect(fallbackLink?.href).toBe('https://www.instagram.com/explore/');
  expect(fallbackLink?.textContent).toBe('Instagram');
});
