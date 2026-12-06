// @vitest-environment jsdom
import React, { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CinematicHome from '../src/components/cinematic/CinematicHome';
import RicorrenzaPrelude, { LOGO_ASSET_WAIT_MS, LOGO_PRELUDE_MS } from '../src/components/cinematic/RicorrenzaPrelude';
import { acquireDocumentScrollLock } from '../src/components/cinematic/introCapability';

const mocks = vi.hoisted(() => ({
  support: vi.fn(),
  callbacks: null as {
    onReady: () => void;
    onBuffer: (percent: number) => void;
    onProgress: (fraction: number, currentTime: number, endTime: number) => void;
    onEnded: () => void;
    onFailure: () => void;
  } | null,
}));

vi.mock('../src/context/CoreDataContext', () => ({ useCoreData: () => ({ homepageSettings: null }) }));
vi.mock('../src/components/cinematic/titleAtmosphereRenderer', () => ({ createTitleAtmosphereRenderer: () => null }));
vi.mock('../src/components/cinematic/IntroWebWipe', () => ({ default: () => null }));
vi.mock('../src/components/cinematic/documentIntro', () => ({
  canPlayDocumentIntro: () => true,
  markDocumentIntroPlayed: () => {},
}));
vi.mock('../src/components/cinematic/introCapability', async importOriginal => ({
  ...await importOriginal<typeof import('../src/components/cinematic/introCapability')>(),
  supportsCinematicIntro: mocks.support,
}));
vi.mock('../src/components/cinematic/VideoCloudTransition', () => ({
  default: ({ onReady }: { onReady: () => void }) => {
    React.useEffect(() => { onReady(); }, [onReady]);
    return <canvas data-video-clouds />;
  },
}));
vi.mock('../src/components/cinematic/scrollVideo', async importOriginal => ({
  ...await importOriginal<typeof import('../src/components/cinematic/scrollVideo')>(),
  createAutoplayVideoController: (_video: HTMLVideoElement, callbacks: NonNullable<typeof mocks.callbacks>) => {
    mocks.callbacks = callbacks;
    callbacks.onReady();
    return { play: vi.fn(), pause: vi.fn(), dispose: vi.fn() };
  },
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.callbacks = null;
  mocks.support.mockResolvedValue(true);
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  delete document.documentElement.dataset.cinematicIntro;
  delete document.documentElement.dataset.staticExperience;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('restores document and body scroll after real RicorrenzaPrelude and CinematicHome finish on mobile', async () => {
  await act(async () => {
    root.render(
      <StrictMode>
        <CinematicHome>
          <main>Homepage content</main>
        </CinematicHome>
      </StrictMode>
    );
  });

  expect(document.documentElement.style.overflow).toBe('hidden');
  expect(document.body.style.overflow).toBe('hidden');

  await act(async () => vi.advanceTimersByTime(LOGO_ASSET_WAIT_MS));
  await act(async () => vi.advanceTimersByTime(LOGO_PRELUDE_MS));
  expect(host.querySelector('[data-logo-prelude]')).toBeNull();
  // Scroll remains locked while the intro film is playing after prelude unmounts.
  expect(document.documentElement.style.overflow).toBe('hidden');
  expect(document.body.style.overflow).toBe('hidden');

  const skipButton = host.querySelector<HTMLButtonElement>('.cinematic-skip')!;
  expect(skipButton.disabled).toBe(false);
  await act(async () => skipButton.click());

  expect(document.documentElement.style.overflow).toBe('');
  expect(document.body.style.overflow).toBe('');
  expect(host.querySelector<HTMLElement>('[data-cinematic-homepage]')!.inert).toBe(false);

  const touch = new Event('touchmove', { bubbles: true, cancelable: true });
  document.dispatchEvent(touch);
  expect(touch.defaultPrevented).toBe(false);
});

it('restores document and body scroll when the intro video ends naturally after real RicorrenzaPrelude', async () => {
  await act(async () => root.render(<CinematicHome><main>Homepage content</main></CinematicHome>));
  await act(async () => vi.advanceTimersByTime(LOGO_ASSET_WAIT_MS));
  await act(async () => vi.advanceTimersByTime(LOGO_PRELUDE_MS));
  expect(document.documentElement.style.overflow).toBe('hidden');
  expect(document.body.style.overflow).toBe('hidden');

  await act(async () => {
    mocks.callbacks!.onProgress(1, 17.75, 17.75);
    mocks.callbacks!.onEnded();
  });
  await act(async () => vi.advanceTimersByTime(1500));

  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(document.documentElement.style.overflow).toBe('');
  expect(document.body.style.overflow).toBe('');
});

it('keeps scroll locked across nested acquireDocumentScrollLock calls until every holder releases', async () => {
  document.documentElement.style.overflow = 'clip';
  document.body.style.overflow = 'auto';

  const releaseOuter = acquireDocumentScrollLock();
  const releaseInner = acquireDocumentScrollLock();
  expect(document.documentElement.style.overflow).toBe('hidden');
  expect(document.body.style.overflow).toBe('hidden');

  releaseInner();
  expect(document.documentElement.style.overflow).toBe('hidden');
  expect(document.body.style.overflow).toBe('hidden');

  // Calling an already-released handle again is a no-op.
  releaseInner();
  expect(document.documentElement.style.overflow).toBe('hidden');

  releaseOuter();
  expect(document.documentElement.style.overflow).toBe('clip');
  expect(document.body.style.overflow).toBe('auto');

  // Verify standalone RicorrenzaPrelude also restores initial styles cleanly.
  await act(async () => root.render(<RicorrenzaPrelude onComplete={vi.fn()} />));
  expect(document.body.style.overflow).toBe('hidden');
  await act(async () => root.render(null));
  expect(document.documentElement.style.overflow).toBe('clip');
  expect(document.body.style.overflow).toBe('auto');
});
