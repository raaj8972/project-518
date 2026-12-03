import { clamp01 } from './cinematicMotion';
import { INTRO_LIMITS } from './introCapability';

export const VIDEO_SCROLL_END = .48;
export const CLOUD_HOLD_MS = 240;
export const HOME_FADE_MS = 320;
export const AUTOPLAY_STALL_MS = 6000;

export function videoTimeForProgress(progress: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  // Seek the last displayed frame, never duration (which can produce a black end frame).
  return clamp01(progress / VIDEO_SCROLL_END) * Math.max(0, duration - 1 / 24);
}

/** Auto-plays forward using the native hardware video decoder (no scroll-scrub seeking stalls). */
export function createAutoplayVideoController(video: HTMLVideoElement, callbacks: {
  onReady: () => void;
  onBuffer: (percent: number) => void;
  onProgress: (videoProgress: number, currentTime: number, endTime: number) => void;
  onEnded: () => void;
  onBuffering?: (buffering: boolean) => void;
  onBlocked?: () => void;
  onFailure: () => void;
  cutoff?: number;
}) {
  let disposed = false, ready = false, failed = false, ended = false, shouldPlay = false;
  let frame = 0, stallTimer: ReturnType<typeof setTimeout> | undefined;
  let lastTime = 0, lastProgressAt = performance.now();

  const getEndTime = () => {
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    const clamped = callbacks.cutoff ? Math.min(duration, callbacks.cutoff) : duration - 1 / 24;
    return Math.max(0, clamped);
  };

  const clearTimers = () => {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    clearTimeout(stallTimer);
    stallTimer = undefined;
  };

  const failure = () => {
    if (disposed || failed || ended) return;
    failed = true; shouldPlay = false;
    clearTimers();
    callbacks.onBuffering?.(false);
    callbacks.onFailure();
  };

  const finishPlayback = () => {
    if (disposed || failed || ended) return;
    ended = true; shouldPlay = false;
    clearTimers();
    const endTime = getEndTime();
    if (!video.paused) video.pause();
    callbacks.onBuffering?.(false);
    callbacks.onProgress(1, endTime, endTime);
    callbacks.onEnded();
  };

  const checkStall = () => {
    stallTimer = undefined;
    if (disposed || failed || ended || !shouldPlay || !ready || document.hidden) return;
    const now = performance.now();
    if (now - lastProgressAt >= AUTOPLAY_STALL_MS) { failure(); return; }
    const remaining = Math.max(250, AUTOPLAY_STALL_MS - (now - lastProgressAt));
    stallTimer = setTimeout(checkStall, remaining);
  };

  const armStall = () => {
    if (stallTimer !== undefined || disposed || failed || ended || !shouldPlay || !ready || document.hidden) return;
    lastProgressAt = performance.now();
    stallTimer = setTimeout(checkStall, AUTOPLAY_STALL_MS);
  };

  const reportProgress = () => {
    const endTime = getEndTime();
    if (endTime <= 0) return false;
    const current = Math.max(0, video.currentTime || 0);
    if (Math.abs(current - lastTime) > 0.01) {
      lastTime = current;
      lastProgressAt = performance.now();
    }
    const p = clamp01(current / endTime);
    callbacks.onProgress(p, current, endTime);
    if (current >= endTime - 1 / 30 || video.ended) {
      finishPlayback();
      return true;
    }
    return false;
  };

  const tick = () => {
    frame = 0;
    if (disposed || failed || ended || !shouldPlay || document.hidden) return;
    if (!reportProgress() && !frame) frame = requestAnimationFrame(tick);
  };

  const startLoop = () => {
    if (!frame && shouldPlay && !ended && !failed && !disposed && !document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  };

  const buffer = () => {
    if (disposed || failed || ended) return;
    if (video.readyState >= 2 && !ready) {
      ready = true;
      lastProgressAt = performance.now();
      callbacks.onReady();
      if (shouldPlay) armStall();
    }
    const duration = video.duration;
    if (Number.isFinite(duration) && duration > 0 && video.buffered.length) {
      callbacks.onBuffer(Math.round(clamp01(video.buffered.end(video.buffered.length - 1) / duration) * 100));
    }
  };

  const onPlaying = () => {
    if (disposed || failed || ended) return;
    lastProgressAt = performance.now();
    callbacks.onBuffering?.(false);
    if (shouldPlay) { armStall(); startLoop(); }
  };

  const onWaiting = () => {
    if (disposed || failed || ended || !shouldPlay) return;
    if (ready) {
      callbacks.onBuffering?.(true);
      armStall();
    }
  };

  const onTimeUpdate = () => {
    if (disposed || failed || ended || !shouldPlay) return;
    reportProgress();
  };

  const onEndedEvent = () => finishPlayback();

  const attemptPlay = () => {
    if (disposed || failed || ended || !shouldPlay || document.hidden) return;
    armStall();
    startLoop();
    try {
      const result = video.play();
      if (result && typeof result.catch === 'function') {
        result.catch((error: unknown) => {
          if (disposed || failed || ended) return;
          const name = (error as { name?: string })?.name;
          if (name === 'AbortError') return;
          if (name === 'NotAllowedError') {
            shouldPlay = false;
            clearTimers();
            callbacks.onBuffering?.(false);
            callbacks.onBlocked?.();
            return;
          }
          failure();
        });
      }
    } catch {
      failure();
    }
  };

  const visibility = () => {
    if (document.hidden) {
      clearTimers();
      if (!video.paused) video.pause();
    } else if (shouldPlay && !ended && !failed) {
      lastProgressAt = performance.now();
      attemptPlay();
    }
  };

  const events: [string, EventListener][] = [
    ['loadedmetadata', buffer],
    ['loadeddata', buffer],
    ['canplay', buffer],
    ['progress', buffer],
    ['playing', onPlaying],
    ['waiting', onWaiting],
    ['stalled', onWaiting],
    ['timeupdate', onTimeUpdate],
    ['ended', onEndedEvent],
    ['error', failure],
  ];
  events.forEach(([event, listener]) => video.addEventListener(event, listener));
  document.addEventListener('visibilitychange', visibility);

  video.muted = true;
  video.loop = false;
  video.playsInline = true;
  video.autoplay = false;
  if (!video.paused) video.pause();
  buffer();

  return {
    play() {
      if (disposed || failed || ended) return;
      shouldPlay = true;
      lastProgressAt = performance.now();
      attemptPlay();
    },
    pause() {
      shouldPlay = false;
      clearTimers();
      callbacks.onBuffering?.(false);
      if (!video.paused) video.pause();
    },
    dispose() {
      disposed = true;
      shouldPlay = false;
      clearTimers();
      if (!video.paused) video.pause();
      events.forEach(([event, listener]) => video.removeEventListener(event, listener));
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}

/** Latest-request-wins seeking: never queue many decoder seeks during a fast swipe. */
export function createScrollVideoController(video: HTMLVideoElement, callbacks: {
  onReady: () => void; onBuffer: (percent: number) => void; onFailure: () => void; cutoff?: number;
}) {
  let progress = 0, disposed = false, frame = 0, ready = false, failed = false;
  let seekTimer: ReturnType<typeof setTimeout> | undefined, seekStarted = 0, pendingSeek = false, slowSeeks = 0;
  const failure = () => { if (!disposed && !failed) { failed = true; clearTimeout(seekTimer); callbacks.onFailure(); } };
  const armSeekTimeout = () => {
    clearTimeout(seekTimer);
    if (pendingSeek && !document.hidden) seekTimer = setTimeout(failure, INTRO_LIMITS.seek);
  };
  const beginSeek = () => {
    if (pendingSeek) return;
    pendingSeek = true; seekStarted = performance.now(); armSeekTimeout();
  };
  const flush = () => {
    frame = 0;
    if (disposed || failed || document.hidden || video.readyState < 1 || video.seeking) return;
    const duration = callbacks.cutoff ? Math.min(video.duration, callbacks.cutoff + 1 / 24) : video.duration;
    const target = videoTimeForProgress(progress, duration);
    const delta = Math.abs(video.currentTime - target);
    // Avoid redundant decoder pipeline flushes for sub-frame jitter on 24fps sources.
    if (delta < 1 / 24) return;
    beginSeek();
    try {
      const fastSeek = (video as HTMLVideoElement & { fastSeek?: (time: number) => void }).fastSeek;
      if (delta > 0.25 && typeof fastSeek === 'function') {
        fastSeek.call(video, target);
      } else {
        video.currentTime = target;
      }
    } catch { /* The seek deadline also covers unavailable ranges. */ }
  };
  const schedule = () => { if (!disposed && !failed && !frame && !document.hidden) frame = requestAnimationFrame(flush); };
  const decoded = () => {
    if (pendingSeek && !document.hidden) slowSeeks = performance.now() - seekStarted > 550 ? slowSeeks + 1 : 0;
    pendingSeek = false; clearTimeout(seekTimer);
    if (slowSeeks >= 5) { failure(); return; }
    schedule();
  };
  const buffer = () => {
    if (disposed || failed) return;
    if (video.readyState >= 2 && !ready) { ready = true; callbacks.onReady(); }
    const duration = video.duration;
    if (Number.isFinite(duration) && duration > 0 && video.buffered.length) {
      callbacks.onBuffer(Math.round(clamp01(video.buffered.end(video.buffered.length - 1) / duration) * 100));
    }
    schedule();
  };
  const pause = () => { if (!video.paused) video.pause(); };
  const visibility = () => {
    pause();
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; clearTimeout(seekTimer); slowSeeks = 0; }
    else { seekStarted = performance.now(); armSeekTimeout(); schedule(); }
  };
  const events: [string, EventListener][] = [
    ['loadedmetadata', buffer], ['loadeddata', buffer], ['canplay', buffer], ['progress', buffer],
    ['seeking', beginSeek], ['seeked', decoded], ['play', pause], ['error', failure],
  ];
  events.forEach(([event, listener]) => video.addEventListener(event, listener));
  document.addEventListener('visibilitychange', visibility);
  video.muted = true; video.loop = false; video.playsInline = true;
  pause(); buffer();
  return {
    seek(value: number) { progress = clamp01(value); schedule(); },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); clearTimeout(seekTimer); frame = 0; pause();
      events.forEach(([event, listener]) => video.removeEventListener(event, listener));
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
