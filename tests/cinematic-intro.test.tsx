// @vitest-environment jsdom
import React, { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CinematicHome from '../src/components/cinematic/CinematicHome';
import { FestivalSceneProvider, useFestivalSceneReadiness } from '../src/components/ui/festival/FestivalSceneReadiness';
import { CLOUD_HOLD_MS, HOME_FADE_MS } from '../src/components/cinematic/scrollVideo';
import { INTRO_FALLBACK_KEY, INTRO_LIMITS } from '../src/components/cinematic/introCapability';

type AutoplayCallbacks = {
  onReady: () => void;
  onBuffer: (percent: number) => void;
  onProgress: (videoProgress: number, currentTime: number, endTime: number) => void;
  onEnded: () => void;
  onBuffering?: (buffering: boolean) => void;
  onBlocked?: () => void;
  onFailure: () => void;
};

const mocks = vi.hoisted(() => ({
  play: vi.fn(),
  pause: vi.fn(),
  dispose: vi.fn(),
  controller: vi.fn(),
  support: vi.fn(),
  videoReady: true,
  sceneReady: true,
  callbacks: null as AutoplayCallbacks | null,
}));
const branding = vi.hoisted(() => ({ homepageSettings: { brand_logo_url: '/uploaded-logo.png', updated_at: '2026-11-15' } }));
const documentVisit = vi.hoisted(() => ({ eligible: true, played: false }));
const preludeState = vi.hoisted(() => ({ autoComplete: true }));

vi.mock('../src/components/cinematic/RicorrenzaPrelude', () => ({
  default: ({ onComplete }: { onComplete: () => void }) => {
    useEffect(() => { if (preludeState.autoComplete) onComplete(); }, [onComplete]);
    return <button data-prelude-complete onClick={onComplete}>Finish title animation</button>;
  },
}));
vi.mock('../src/components/cinematic/documentIntro', () => ({
  canPlayDocumentIntro: () => documentVisit.eligible && !documentVisit.played,
  markDocumentIntroPlayed: () => { documentVisit.played = true; },
}));
vi.mock('../src/context/CoreDataContext', () => ({ useCoreData: () => branding }));
vi.mock('../src/components/cinematic/CinematicScene', () => ({
  default: ({ onReady, onFailure, variant, logoUrl }: { onReady: () => void; onFailure: () => void; variant: string; logoUrl: string }) => {
    useEffect(() => { if (mocks.sceneReady) onReady(); }, [onReady]);
    return <div data-scene data-variant={variant} data-logo-url={logoUrl} onClick={onFailure} />;
  },
}));
vi.mock('../src/components/cinematic/introCapability', async importOriginal => ({
  ...await importOriginal<typeof import('../src/components/cinematic/introCapability')>(),
  supportsCinematicIntro: mocks.support,
}));
vi.mock('../src/components/cinematic/VideoCloudTransition', () => ({
  default: ({ onReady }: { onReady: () => void }) => <canvas data-video-clouds onClick={onReady} />,
}));
vi.mock('../src/components/cinematic/scrollVideo', async importOriginal => ({
  ...await importOriginal<typeof import('../src/components/cinematic/scrollVideo')>(),
  createAutoplayVideoController: mocks.controller,
}));

let host: HTMLDivElement, root: Root, y: number, mounts: number, unmounts: number;
let preference: { matches: boolean; addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> };
let preferenceChange: (() => void) | undefined;

function ExistingHome() {
  useEffect(() => { mounts++; return () => { unmounts++; }; }, []);
  return (
    <>
      <h1>Existing festival title</h1>
      <a href="/events">Explore Events</a>
      <a href="/schedule">View Schedule</a>
      <input aria-label="Existing input" defaultValue="Keep me" />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  documentVisit.eligible = true;
  documentVisit.played = false;
  preludeState.autoComplete = true;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  y = 0; mounts = 0; unmounts = 0;
  mocks.callbacks = null;
  sessionStorage.clear();
  delete document.documentElement.dataset.staticExperience;
  mocks.support.mockResolvedValue(true);
  mocks.videoReady = true;
  mocks.sceneReady = true;
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  branding.homepageSettings = { brand_logo_url: '/uploaded-logo.png', updated_at: '2026-11-15' };
  mocks.controller.mockImplementation((_video, callbacks: AutoplayCallbacks) => {
    mocks.callbacks = callbacks;
    if (mocks.videoReady) callbacks.onReady();
    return { play: mocks.play, pause: mocks.pause, dispose: mocks.dispose };
  });
  preference = {
    matches: false,
    addEventListener: vi.fn((_event, listener) => { preferenceChange = listener; }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal('matchMedia', () => preference);
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  window.history.replaceState(null, '', '/');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  delete document.documentElement.dataset.cinematicIntro;
  delete document.documentElement.dataset.staticExperience;
});

async function mount(portalEnabled = false) {
  await act(async () => root.render(<CinematicHome portalEnabled={portalEnabled}><ExistingHome /></CinematicHome>));
}
async function cloudLoaded() {
  await act(async () => host.querySelector('[data-video-clouds]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}
async function tick(ms: number) {
  await act(async () => vi.advanceTimersByTime(ms));
}

it('preloads the film during the title animation and starts autoplay cleanly when prelude finishes', async () => {
  preludeState.autoComplete = false;
  await mount();
  const film = host.querySelector<HTMLVideoElement>('video')!;
  const title = host.querySelector('h1');
  expect(film.getAttribute('src')).toContain('ricorrenza-desktop-v2.mp4');
  expect(film.preload).toBe('auto');
  expect(host.querySelector('[data-cinematic-overlay]')?.getAttribute('data-logo-prelude-active')).toBe('true');
  expect(mocks.play).not.toHaveBeenCalled();
  expect(host.querySelector('.cinematic-video-meter > span')?.textContent).toBe('0%');
  expect(host.querySelector<HTMLElement>('[data-cinematic-homepage]')!.inert).toBe(true);
  expect(host.textContent).not.toContain('SCROLL TO ENTER');

  await act(async () => host.querySelector<HTMLButtonElement>('[data-prelude-complete]')!.click());
  expect(host.querySelector('[data-cinematic-overlay]')?.getAttribute('data-logo-prelude-active')).toBe('false');
  expect(host.querySelector('[data-prelude-complete]')).toBeNull();
  expect(mocks.play).toHaveBeenCalledTimes(1);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  expect(mounts).toBe(1);
  expect(unmounts).toBe(0);
  expect(host.querySelector('h1')).toBe(title);

  await act(async () => mocks.callbacks!.onProgress(0.5, 5, 10));
  expect(host.querySelector('.cinematic-video-meter > span')?.textContent).toBe(`${Math.round(((0.5 * 0.48) / 0.65) * 100)}%`);
});

it('does not mount the title animation when returning to Home in the same document', async () => {
  preludeState.autoComplete = false;
  await mount();
  expect(host.querySelector('[data-prelude-complete]')).not.toBeNull();
  await act(async () => root.render(<div>Events page</div>));
  await mount();
  expect(host.querySelector('[data-prelude-complete]')).toBeNull();
  expect(host.querySelector('[data-intro-bypass]')?.getAttribute('data-intro-bypass')).toBe('navigation');
});

it('starts a fresh intro at scroll top zero even when the browser restores a previous scroll position', async () => {
  y = 4200;
  window.history.scrollRestoration = 'auto';
  vi.mocked(window.scrollTo).mockImplementation(options => {
    if (typeof options === 'object') y = options.top || 0;
  });
  await mount();
  expect(y).toBe(0);
  expect(window.history.scrollRestoration).toBe('manual');
  expect(document.body.style.overflow).toBe('hidden');
  expect(mocks.play).toHaveBeenCalledTimes(1);
  await act(async () => root.render(null));
  expect(window.history.scrollRestoration).toBe('auto');
  expect(document.body.style.overflow).toBe('');
});

it('automatically reveals live Home through the cloud ending after autoplay completes, and never brings the video back on scroll', async () => {
  await mount();
  await cloudLoaded();
  const page = host.querySelector<HTMLElement>('[data-cinematic-homepage]')!;
  const title = host.querySelector('h1');
  const input = host.querySelector<HTMLInputElement>('input')!;
  input.value = 'Preserved editing';
  expect(page.inert).toBe(true);

  await act(async () => { mocks.callbacks!.onProgress(1, 10, 10); mocks.callbacks!.onEnded(); });
  await tick(900);
  expect(host.querySelector<HTMLElement>('[data-cinematic-overlay]')!.style.opacity).toBe('0');
  await tick(HOME_FADE_MS);

  expect(page.inert).toBe(false);
  expect(page.hasAttribute('aria-hidden')).toBe(false);
  expect(host.querySelector('h1')).toBe(title);
  expect(input.value).toBe('Preserved editing');
  expect(host.querySelector('a[href="/events"]')?.textContent).toBe('Explore Events');
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(host.querySelector('video')).toBeNull();
  expect(mocks.dispose).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[data-intro-bypass]')?.getAttribute('data-intro-bypass')).toBe('completed');
});

it('holds behind clouds until the live Home hero is settled', async () => {
  function HomePreparation() {
    const { preparing, setSettled } = useFestivalSceneReadiness();
    return (
      <>
        <button data-campus-ready data-preparing={preparing} onClick={() => setSettled(true)}>First complete frame</button>
        <CinematicHome><ExistingHome /></CinematicHome>
      </>
    );
  }
  await act(async () => root.render(<FestivalSceneProvider required><HomePreparation /></FestivalSceneProvider>));
  const home = host.querySelector<HTMLElement>('[data-cinematic-homepage]')!;
  const overlay = host.querySelector<HTMLElement>('[data-cinematic-overlay]')!;
  await cloudLoaded();

  await act(async () => mocks.callbacks!.onProgress(0.85, 8.5, 10));
  expect(host.querySelector('[data-campus-ready]')?.getAttribute('data-preparing')).toBe('true');

  await act(async () => { mocks.callbacks!.onProgress(1, 10, 10); mocks.callbacks!.onEnded(); });
  await tick(1200 + CLOUD_HOLD_MS + HOME_FADE_MS);
  expect(overlay.style.opacity).toBe('1');
  expect(home.inert).toBe(true);

  await act(async () => host.querySelector<HTMLButtonElement>('[data-campus-ready]')!.click());
  await tick(100 + HOME_FADE_MS);
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(home.inert).toBe(false);
  expect(mounts).toBe(1);
});

it('shows tap-to-play recovery if autoplay is blocked and resumes when tapped', async () => {
  await mount();
  await act(async () => mocks.callbacks!.onBlocked?.());
  const playBtn = host.querySelector<HTMLButtonElement>('.cinematic-video-play');
  expect(playBtn).not.toBeNull();
  expect(playBtn!.textContent).toContain('TAP TO PLAY');
  await act(async () => playBtn!.click());
  expect(mocks.play).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.cinematic-video-play')).toBeNull();
});

it('Skip Intro goes straight to Home at top zero and restores focus', async () => {
  const move = vi.fn();
  window.addEventListener('rico:scroll-to', move);
  await mount();
  const page = host.querySelector<HTMLElement>('[data-cinematic-homepage]')!;
  const focus = vi.spyOn(page, 'focus');
  await act(async () => host.querySelector<HTMLButtonElement>('.cinematic-skip')!.click());
  expect((move.mock.calls[0][0] as CustomEvent).detail).toEqual({ top: 0 });
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  expect(page.inert).toBe(false);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(host.querySelector('video')).toBeNull();
  expect(mocks.dispose).toHaveBeenCalledTimes(1);
  window.removeEventListener('rico:scroll-to', move);
});

it('bypasses video loading for reduced motion and homepage deep links', async () => {
  preference.matches = true;
  await mount();
  expect(host.querySelector('video')).toBeNull();
  expect(mocks.controller).not.toHaveBeenCalled();
  await act(async () => root.render(null));
  preference.matches = false;
  window.history.replaceState(null, '', '/#artist-12');
  await mount();
  expect(host.querySelector('video')).toBeNull();
  expect(host.querySelector('h1')?.textContent).toBe('Existing festival title');
});

it('resets to the same homepage start if reduced motion is enabled during playback', async () => {
  await mount();
  await act(async () => mocks.callbacks!.onProgress(0.6, 6, 10));
  const input = host.querySelector<HTMLInputElement>('input')!;
  input.value = 'Saved state';
  preference.matches = true;
  await act(async () => preferenceChange?.());
  expect(host.querySelector('video')).toBeNull();
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  expect(host.querySelector('input')).toBe(input);
  expect(input.value).toBe('Saved state');
  expect(mocks.dispose).toHaveBeenCalledTimes(1);
});

it('automatically opens live homepage on media failure and cleans up timers', async () => {
  await mount();
  await cloudLoaded();
  vi.spyOn(host.querySelector<HTMLElement>('[data-cinematic-homepage]')!, 'focus').mockImplementation(() => {});
  await act(async () => mocks.callbacks!.onFailure());
  expect(host.querySelector('video')).toBeNull();
  expect(mocks.dispose).toHaveBeenCalledTimes(1);
  expect(document.documentElement.dataset.cinematicIntro).toBeUndefined();
  await tick(0);
  expect(vi.getTimerCount()).toBe(0);
  expect(host.querySelector('[data-cinematic-homepage]')?.getAttribute('aria-hidden')).toBeNull();
  expect(document.documentElement.dataset.introFallback).toBe('video-failed');
  expect(host.querySelector('a.cinematic-replay')?.getAttribute('href')).toBe('/?intro=replay');
});

it.each([
  { cores: 2, memory: 8, ua: 'Mozilla/5.0' },
  { cores: 8, memory: 2, ua: 'Mozilla/5.0 (Linux; Android 14) Mobile' },
  { cores: 6, memory: undefined, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X)' },
])('opens Home immediately on limited/older hardware without downloading intro media: %j', async ({ cores, memory, ua }) => {
  vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(cores);
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: memory });
  await mount();
  expect(host.querySelector('video')).toBeNull();
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(mocks.controller).not.toHaveBeenCalled();
  expect(mocks.support).not.toHaveBeenCalled();
  expect(host.querySelector('a[href="/events"]')).not.toBeNull();
  delete (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
});

it('waits for codec/GPU approval before assigning the film source and bypasses a failed check', async () => {
  let finish!: (ready: boolean) => void;
  mocks.support.mockReturnValue(new Promise<boolean>(resolve => { finish = resolve; }));
  await mount();
  expect(host.querySelector('video')?.getAttribute('src')).toBeNull();
  expect(mocks.controller).not.toHaveBeenCalled();
  await act(async () => finish(false));
  expect(host.querySelector('video')).toBeNull();
  expect(mocks.controller).not.toHaveBeenCalled();
  expect(host.querySelector('[data-intro-bypass]')?.getAttribute('data-intro-bypass')).toBe('unsupported-device');
});

it('plays the opening again on a fresh document despite an old tab-wide failure', async () => {
  sessionStorage.setItem(INTRO_FALLBACK_KEY, 'video-failed');
  await mount();
  expect(host.querySelector('video')).not.toBeNull();
  expect(mocks.support).toHaveBeenCalledOnce();
});

it('uses the mobile film source on modern four-core, 4GB phones', async () => {
  vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(4);
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Mobile');
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 4 });
  try {
    await mount();
    expect(host.querySelector('[data-intro-mode]')?.getAttribute('data-intro-mode')).toBe('video');
    expect(host.querySelector('video')?.getAttribute('src')).toBe('/media/cinematic/ricorrenza-mobile-v2.mp4');
  } finally {
    delete (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  }
});

it.each(['probe', 'videoStart', 'sceneStart', 'transition'] as const)('bounds a stalled %s phase and restores real Home automatically', async phase => {
  if (phase === 'probe') mocks.support.mockReturnValue(new Promise(() => {}));
  if (phase === 'videoStart') mocks.videoReady = false;
  if (phase === 'sceneStart') mocks.sceneReady = false;
  if (phase === 'transition') {
    await act(async () => root.render(<FestivalSceneProvider required><CinematicHome><ExistingHome /></CinematicHome></FestivalSceneProvider>));
  } else {
    await mount(phase === 'sceneStart');
  }
  const input = host.querySelector<HTMLInputElement>('input')!;
  input.value = 'Preserved';
  if (phase === 'sceneStart' || phase === 'transition') {
    await act(async () => { mocks.callbacks!.onProgress(1, 10, 10); mocks.callbacks!.onEnded(); });
    await tick(600);
  }
  await tick(phase === 'sceneStart' || phase === 'transition' ? INTRO_LIMITS[phase] - 601 : INTRO_LIMITS[phase] - 1);
  expect(host.querySelector('[data-cinematic-overlay]')).not.toBeNull();
  await tick(1);
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(host.querySelector('[data-cinematic-homepage]')?.hasAttribute('aria-hidden')).toBe(false);
  expect(input.value).toBe('Preserved');
});

it('opens Home on actual renderer failure and when going offline', async () => {
  await mount(true);
  await act(async () => { mocks.callbacks!.onProgress(1, 10, 10); mocks.callbacks!.onEnded(); });
  await tick(500);
  await act(async () => host.querySelector('[data-scene]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(host.querySelector('a[href="/schedule"]')?.textContent).toBe('View Schedule');
  expect(mocks.dispose).toHaveBeenCalledOnce();
});

it('opens Home immediately if connection goes offline during playback', async () => {
  await mount();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await act(async () => window.dispatchEvent(new Event('offline')));
  expect(host.querySelector('video')).toBeNull();
  expect(host.querySelector('[data-intro-bypass]')?.getAttribute('data-intro-bypass')).toBe('offline');
});

it('does not replay an unfinished film when Home remounts after another page, and keeps StrictMode active', async () => {
  await act(async () => root.render(<React.StrictMode><CinematicHome><ExistingHome /></CinematicHome></React.StrictMode>));
  expect(documentVisit.played).toBe(true);
  expect(host.querySelector('[data-cinematic-overlay]')).not.toBeNull();
  const checks = mocks.support.mock.calls.length;
  await act(async () => root.render(<div>Events page</div>));
  await mount();
  expect(host.querySelector('[data-intro-bypass]')?.getAttribute('data-intro-bypass')).toBe('navigation');
  expect(host.querySelector('a.cinematic-replay')?.textContent).toContain('Replay intro');
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(host.querySelector('video')).toBeNull();
  expect(mocks.support).toHaveBeenCalledTimes(checks);
});

it('opens Home directly when the document entry is no longer eligible', async () => {
  documentVisit.eligible = false;
  await mount();
  expect(host.querySelector('[data-intro-bypass]')?.getAttribute('data-intro-bypass')).toBe('navigation');
  expect(host.querySelector('a.cinematic-replay')?.textContent).toContain('Replay intro');
  expect(host.querySelector('[data-cinematic-overlay]')).toBeNull();
  expect(mocks.support).not.toHaveBeenCalled();
  expect(mocks.controller).not.toHaveBeenCalled();
});
