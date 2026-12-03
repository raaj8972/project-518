import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { clamp01, smoothRange } from './cinematicMotion';
import { CLOUD_HOLD_MS, createAutoplayVideoController, HOME_FADE_MS, VIDEO_SCROLL_END } from './scrollVideo';
import { cloudEntryPose, introAssets, introFlow } from './introFlow';
import VideoCloudTransition from './VideoCloudTransition';
import RicorrenzaPrelude from './RicorrenzaPrelude';
import { useCoreData } from '../../context/CoreDataContext';
import { getPortalLogoUrl } from './portalLogoUrl';
import { getIntroPolicy, INTRO_LIMITS, publishIntroPhase, rememberIntroFallback, savedIntroFallback, supportsCinematicIntro, visibleTimeout } from './introCapability';
import { canLookAround, createInlineLook } from './inlineLook';
import { canPlayDocumentIntro, markDocumentIntroPlayed } from './documentIntro';
import { INTRO_PORTAL_ENABLED } from './introConfig';
import { useFestivalSceneReadiness } from '../ui/festival/FestivalSceneReadiness';
import './CinematicIntro.css';

const CinematicScene = lazy(() => import('./CinematicScene'));

const CLOUD_TRANSITION_MS = 850;
const CLOUD_READY_GRACE_MS = 900;

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('[Cinematic scene]', error); this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Auto-playing intro film; the real homepage remains mounted smoothly underneath and reveals once finished or skipped. */
export default function CinematicHome({ children, portalEnabled = INTRO_PORTAL_ENABLED }: { children: ReactNode; portalEnabled?: boolean }) {
  const { homepageSettings } = useCoreData();
  const { pending: homePending, preparing: homePreparing, setPreparing: prepareHome } = useFestivalSceneReadiness();
  const homePendingRef = useRef(homePending);
  homePendingRef.current = homePending;
  const homeRequested = useRef(false);
  const portalLogoUrl = getPortalLogoUrl(homepageSettings);
  const [policy] = useState(() => getIntroPolicy(navigator, window.innerWidth));
  const { mobile, quality } = policy;
  const assets = introAssets(mobile);
  const [initialEntry] = useState(() => canPlayDocumentIntro('cinematic'));
  const sceneProgress = useRef({ current: 0 }).current;
  const sceneInvalidate = useRef<(() => void) | null>(null), sceneReady = useRef(false);
  const [sceneLoaded, setSceneLoaded] = useState(false);
  const [sceneMounted, setSceneMounted] = useState(false);
  const [capable, setCapable] = useState(false), capabilityReady = useRef(false);
  const [waitingForTransition, setWaitingForTransition] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const sceneHost = useRef<HTMLDivElement>(null), videoHost = useRef<HTMLDivElement>(null), wash = useRef<HTMLDivElement>(null);
  const [bypassReason, setBypassReason] = useState(() => !initialEntry ? 'navigation' : reducedMotion() ? 'reduced-motion' : window.location.hash ? 'deep-link' : new URLSearchParams(window.location.search).get('intro') === 'off' ? 'disabled' : policy.reason || savedIntroFallback());
  const [ready, setReady] = useState(false), [buffered, setBuffered] = useState(0);
  const root = useRef<HTMLDivElement>(null), home = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null);
  const cloudDraw = useRef<(() => void) | null>(null);
  const track = useRef<HTMLDivElement>(null), meter = useRef<HTMLSpanElement>(null), hint = useRef<HTMLDivElement>(null);
  const lookHint = useRef<HTMLDivElement>(null), look = useRef({ yaw: 0 }).current;
  const player = useRef<ReturnType<typeof createAutoplayVideoController> | null>(null);
  const progress = useRef(0), updateVisual = useRef<() => void>(() => {});
  const videoFraction = useRef(0), videoEnded = useRef(false), handoffFraction = useRef(0);
  const startHandoff = useRef<() => void>(() => {});
  const mediaProgress = useRef({ current: 0 }).current;
  const cloudLoaded = useRef(false), cloudHeld = useRef(false), cloudTimer = useRef<ReturnType<typeof setTimeout>>();
  const cloudGraceTimer = useRef<ReturnType<typeof setTimeout>>();
  const finishTimer = useRef<ReturnType<typeof setTimeout>>(), complete = useRef(false);
  const waitingRef = useRef(false);
  const resetAfterBypass = useRef(false);
  const [preludeDone, setPreludeDone] = useState(false);
  const preludeComplete = useRef(false);
  const enabled = !bypassReason;

  const finishPrelude = useCallback(() => {
    progress.current = 0; videoFraction.current = 0; handoffFraction.current = 0; mediaProgress.current = 0;
    window.dispatchEvent(new CustomEvent('rico:scroll-to', { detail: { top: 0 } }));
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    preludeComplete.current = true;
    setPreludeDone(true);
    updateVisual.current();
  }, [mediaProgress]);

  useEffect(() => { updateVisual.current(); }, [homePending]);
  useEffect(() => () => prepareHome(false), [prepareHome]);

  useEffect(() => { if (initialEntry) markDocumentIntroPlayed('cinematic'); }, [initialEntry]);

  const openHome = useCallback((reason: string, remember = true) => {
    if (remember) rememberIntroFallback(reason);
    resetAfterBypass.current = true;
    setBypassReason(reason);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const cancelTimeout = visibleTimeout(() => openHome('capability-timeout'), INTRO_LIMITS.probe);
    void supportsCinematicIntro(mobile, portalEnabled).then(supported => {
      if (disposed) return;
      cancelTimeout();
      if (!supported) { openHome('unsupported-device'); return; }
      capabilityReady.current = true; setCapable(true); updateVisual.current();
    }).catch(() => { if (!disposed) openHome('capability-failed'); });
    return () => { disposed = true; cancelTimeout(); };
  }, [enabled, mobile, portalEnabled, openHome]);

  const releaseHome = useCallback(() => {
    if (complete.current) return;
    complete.current = true;
    openHome('completed', false);
  }, [openHome]);

  const onSceneReady = useCallback(() => { sceneReady.current = true; setSceneLoaded(true); updateVisual.current(); }, []);
  const onSceneFailure = useCallback(() => openHome('scene-failed'), [openHome]);
  const registerInvalidate = useCallback((fn: (() => void) | null) => { sceneInvalidate.current = fn; }, []);
  const registerCloudDraw = useCallback((fn: (() => void) | null) => { cloudDraw.current = fn; }, []);
  const onCloudReady = useCallback(() => { cloudLoaded.current = true; updateVisual.current(); }, []);
  const onCloudFailure = useCallback(() => openHome('cloud-failed'), [openHome]);

  useEffect(() => {
    if (!enabled || !portalEnabled || !overlay.current) return;
    return createInlineLook(overlay.current, { progress, look, invalidate: () => sceneInvalidate.current?.() });
  }, [enabled, portalEnabled, look]);

  useEffect(() => {
    if (!enabled || !sceneMounted || sceneLoaded) return;
    return visibleTimeout(() => { if (!sceneReady.current) openHome('scene-timeout'); }, INTRO_LIMITS.sceneStart);
  }, [enabled, sceneMounted, sceneLoaded, openHome]);

  useEffect(() => {
    if (!enabled || !waitingForTransition) return;
    return visibleTimeout(() => openHome('transition-timeout'), INTRO_LIMITS.transition);
  }, [enabled, waitingForTransition, openHome]);

  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const change = () => { if (preference?.matches) openHome('reduced-motion', false); };
    preference?.addEventListener?.('change', change);
    return () => preference?.removeEventListener?.('change', change);
  }, [openHome]);

  useEffect(() => {
    if (!enabled) return;
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    const change = () => { const reason = getIntroPolicy(navigator, window.innerWidth).reason; if (reason) openHome(reason); };
    connection?.addEventListener?.('change', change); window.addEventListener('offline', change);
    return () => { connection?.removeEventListener?.('change', change); window.removeEventListener('offline', change); };
  }, [enabled, openHome]);

  useEffect(() => {
    const element = video.current;
    if (!enabled || !capable || !element) return;
    setReady(false);
    setBuffering(false);
    setAutoplayBlocked(false);
    videoFraction.current = 0;
    videoEnded.current = false;
    handoffFraction.current = 0;

    const controller = createAutoplayVideoController(element, {
      onReady: () => setReady(true),
      onBuffer: setBuffered,
      onBuffering: setBuffering,
      onBlocked: () => setAutoplayBlocked(true),
      onFailure: () => openHome('video-failed'),
      cutoff: mobile ? 17.75 : undefined,
      onProgress: (fraction) => {
        if (!preludeComplete.current) return;
        videoFraction.current = fraction;
        if (!homeRequested.current && fraction >= 0.8) {
          homeRequested.current = true;
          prepareHome(true);
        }
        updateVisual.current();
      },
      onEnded: () => {
        if (videoEnded.current) return;
        videoEnded.current = true;
        videoFraction.current = 1;
        setBuffering(false);
        if (!homeRequested.current) {
          homeRequested.current = true;
          prepareHome(true);
        }
        updateVisual.current();
        startHandoff.current();
      },
    });
    player.current = controller;
    element.preload = 'auto';
    element.src = assets.video;
    element.load();

    return () => {
      player.current = null;
      controller.dispose();
      element.removeAttribute('src');
      element.load();
    };
  }, [enabled, capable, assets.video, mobile, openHome, prepareHome]);

  useEffect(() => {
    if (!enabled || !capable || !preludeDone) return;
    player.current?.play();
  }, [enabled, capable, preludeDone]);

  useEffect(() => {
    if (!enabled || !capable || ready) return;
    return visibleTimeout(() => openHome('video-timeout'), INTRO_LIMITS.videoStart);
  }, [enabled, capable, ready, openHome]);

  useLayoutEffect(() => {
    if (!enabled) {
      if (resetAfterBypass.current) {
        resetAfterBypass.current = false;
        window.dispatchEvent(new CustomEvent('rico:scroll-to', { detail: { top: 0 } }));
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        home.current?.focus({ preventScroll: true });
      }
      return;
    }

    let disposed = false, handoffFrame = 0;
    const html = document.documentElement, body = document.body;
    const htmlOverflow = html.style.overflow, bodyOverflow = body.style.overflow;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';

    const page = home.current!, film = overlay.current!;
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    window.dispatchEvent(new CustomEvent('rico:scroll-to', { detail: { top: 0 } }));
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    publishIntroPhase('active');
    page.inert = true;
    page.setAttribute('aria-hidden', 'true');
    let mountedScene = false;

    const apply = () => {
      if (disposed) return;
      const timelineEnd = portalEnabled ? 1 : .65;
      let phase = !preludeComplete.current
        ? 0
        : !videoEnded.current
          ? clamp01(videoFraction.current) * VIDEO_SCROLL_END
          : VIDEO_SCROLL_END + (timelineEnd - VIDEO_SCROLL_END) * clamp01(handoffFraction.current);
      let p = clamp01(phase / timelineEnd);
      progress.current = p;

      const sceneAvailable = !portalEnabled || sceneReady.current;
      const homeAvailable = !homePendingRef.current;
      if (!homeRequested.current && (videoFraction.current >= 0.8 || phase >= (portalEnabled ? .9 : .39))) {
        homeRequested.current = true; prepareHome(true);
      }
      if (portalEnabled && capabilityReady.current && phase >= .36 && !mountedScene && !complete.current) {
        mountedScene = true; setSceneMounted(true);
      }

      const nextWaiting = !complete.current && ((phase >= .48 && (!cloudLoaded.current || !sceneAvailable)) || (phase >= (portalEnabled ? .9 : .48) && !homeAvailable));
      if (nextWaiting !== waitingRef.current) {
        waitingRef.current = nextWaiting;
        setWaitingForTransition(nextWaiting);
      }

      const showingClouds = phase >= .55;
      if (!showingClouds) {
        clearTimeout(cloudTimer.current); cloudTimer.current = undefined;
        clearTimeout(cloudGraceTimer.current); cloudGraceTimer.current = undefined;
        cloudHeld.current = false;
      } else {
        if (cloudLoaded.current && !cloudHeld.current && !cloudTimer.current) {
          clearTimeout(cloudGraceTimer.current); cloudGraceTimer.current = undefined;
          cloudTimer.current = setTimeout(() => { cloudTimer.current = undefined; cloudHeld.current = true; apply(); }, CLOUD_HOLD_MS);
        } else if (!cloudLoaded.current && !cloudHeld.current && !cloudGraceTimer.current) {
          cloudGraceTimer.current = setTimeout(() => { cloudGraceTimer.current = undefined; cloudHeld.current = true; apply(); }, CLOUD_READY_GRACE_MS);
        }
      }

      if (phase > .59 && (!sceneAvailable || !cloudHeld.current || (!portalEnabled && !homeAvailable)) && !complete.current) {
        phase = .58;
        p = phase / timelineEnd;
        progress.current = p;
      }
      if (portalEnabled && p > .94 && !homeAvailable && !complete.current) {
        p = phase = .93;
        progress.current = p;
      }

      mediaProgress.current = phase;
      const flow = introFlow(phase);
      const cloudPose = cloudEntryPose(phase);
      if (video.current) video.current.style.transform = `translate3d(0,${cloudPose.rise}%,0) scale(${cloudPose.scale})`;

      const looking = portalEnabled && canLookAround(p);
      film.dataset.lookActive = String(looking);
      if (lookHint.current) lookHint.current.hidden = !looking;
      if (hint.current) { hint.current.style.removeProperty('visibility'); hint.current.hidden = looking; }

      sceneProgress.current = flow.scene;
      if (sceneHost.current) sceneHost.current.style.opacity = p >= .55 ? '1' : '0';
      if (videoHost.current) videoHost.current.style.visibility = !portalEnabled || flow.videoVisible || !cloudLoaded.current ? 'visible' : 'hidden';
      if (wash.current) wash.current.style.opacity = String(smoothRange(.78, .845, flow.scene) * (1 - smoothRange(.86, .94, flow.scene)) * .88);
      if (!document.hidden && p >= .55 && p < 1) sceneInvalidate.current?.();

      const handoff = (cloudHeld.current && sceneAvailable && homeAvailable) || complete.current ? smoothRange(portalEnabled ? .94 : .59, timelineEnd, phase) : 0;
      const ending = p >= 1 && handoff === 1;
      if (!ending) { clearTimeout(finishTimer.current); finishTimer.current = undefined; complete.current = false; }

      film.style.transition = ending ? `opacity ${HOME_FADE_MS}ms ease-out` : '';
      film.style.opacity = String(1 - handoff);
      film.style.visibility = complete.current ? 'hidden' : 'visible';
      film.style.pointerEvents = complete.current ? 'none' : 'auto';
      cloudDraw.current?.();

      const revealing = p >= .89 && p < 1;
      page.style.transform = '';
      page.style.opacity = revealing ? String(handoff) : '';
      page.inert = !complete.current;
      if (complete.current) page.removeAttribute('aria-hidden'); else page.setAttribute('aria-hidden', 'true');
      publishIntroPhase(p < .94 || handoff === 0 ? 'active' : 'handoff');

      if (track.current) track.current.style.transform = `scaleX(${p})`;
      if (meter.current) meter.current.textContent = `${Math.round(p * 100)}%`;
      if (hint.current) hint.current.style.opacity = String(1 - smoothRange(.84, .9, p));

      if (ending && !complete.current && !finishTimer.current) {
        finishTimer.current = setTimeout(() => { finishTimer.current = undefined; releaseHome(); }, HOME_FADE_MS);
      }
    };

    const runHandoff = () => {
      if (disposed || complete.current) return;
      if (handoffFrame) cancelAnimationFrame(handoffFrame);
      const started = performance.now();
      const step = (now: number) => {
        handoffFrame = 0;
        if (disposed || complete.current) return;
        const t = clamp01((now - started) / CLOUD_TRANSITION_MS);
        handoffFraction.current = t;
        apply();
        if (t < 1 && !complete.current) handoffFrame = requestAnimationFrame(step);
      };
      handoffFrame = requestAnimationFrame(step);
    };

    updateVisual.current = apply;
    startHandoff.current = runHandoff;
    apply();

    return () => {
      disposed = true;
      if (handoffFrame) cancelAnimationFrame(handoffFrame);
      clearTimeout(cloudTimer.current); cloudTimer.current = undefined;
      clearTimeout(cloudGraceTimer.current); cloudGraceTimer.current = undefined;
      clearTimeout(finishTimer.current); finishTimer.current = undefined;
      cloudHeld.current = false;
      updateVisual.current = () => {};
      startHandoff.current = () => {};
      html.style.overflow = htmlOverflow;
      body.style.overflow = bodyOverflow;
      window.history.scrollRestoration = previousRestoration;
      page.style.transform = ''; page.style.opacity = ''; page.inert = false; page.removeAttribute('aria-hidden');
      publishIntroPhase();
    };
  }, [enabled, releaseHome, openHome, portalEnabled, mediaProgress, prepareHome]);

  const skip = () => openHome('skipped', false);

  const resumeAutoplay = () => {
    setAutoplayBlocked(false);
    player.current?.play();
  };

  return <div ref={root} className="cinematic-experience cinematic-video-experience" data-cinematic-experience data-intro-mode={enabled ? portalEnabled ? 'video-3d' : 'video' : 'direct'} data-intro-portal={portalEnabled} data-intro-bypass={bypassReason} data-video-device={mobile ? 'mobile' : 'desktop'}>
    {enabled && <>
      <div
        ref={overlay}
        className="cinematic-overlay cinematic-video-overlay"
        data-cinematic-overlay
        data-logo-prelude-active={!preludeDone}
        role="region"
        tabIndex={0}
        onClick={autoplayBlocked ? resumeAutoplay : undefined}
        aria-label={portalEnabled ? 'Ricorrenza introduction film and 3D realm. Auto-playing intro.' : 'Ricorrenza introduction film. Auto-playing intro.'}
      >
        {portalEnabled && <div ref={sceneHost} className="cinematic-scene-stage" data-scene-state={sceneLoaded ? 'ready' : 'loading'} aria-hidden="true">
          {sceneMounted && <SceneBoundary onFailure={onSceneFailure}><Suspense fallback={null}><CinematicScene variant="portal" look={look} logoUrl={portalLogoUrl} progress={sceneProgress} quality={quality} onReady={onSceneReady} onFailure={onSceneFailure} registerInvalidate={registerInvalidate} /></Suspense></SceneBoundary>}
        </div>}
        <div ref={videoHost} className="cinematic-film-stage">
          <div className="cinematic-video-ambience" style={{ backgroundImage: `url(${assets.poster})` }} aria-hidden="true" />
          <video ref={video} className="cinematic-scroll-video" data-scroll-video poster={assets.poster} muted playsInline preload="none" controls={false} disablePictureInPicture disableRemotePlayback aria-hidden="true" />
        </div>
        {portalEnabled && <div ref={wash} className="cinematic-portal-wash" aria-hidden="true" />}
        {capable && <VideoCloudTransition video={video} progress={mediaProgress} mobile={mobile} onReady={onCloudReady} onFailure={onCloudFailure} registerDraw={registerCloudDraw} />}
        <div className="cinematic-video-shade" aria-hidden="true" />
        <button type="button" onClick={(e) => { e.stopPropagation(); skip(); }} disabled={!preludeDone} className="cinematic-skip cinematic-video-skip">Skip intro <span aria-hidden="true">↗</span></button>
        {(!ready || (preludeDone && buffering && !autoplayBlocked)) && (
          <div className="cinematic-video-loading" role="status" aria-live="polite" aria-hidden={!preludeDone}>
            <span className="cinematic-video-spinner" aria-hidden="true" />
            <span>{!ready ? `Preparing the film${buffered > 0 ? ` · ${buffered}%` : '…'}` : 'Buffering…'}</span>
          </div>
        )}
        {ready && waitingForTransition && homePreparing && homePending && <div className="cinematic-video-loading" role="status">Opening your campus…</div>}
        {sceneMounted && !sceneLoaded && progress.current >= .55 && <div className="cinematic-video-loading" role="status">Opening the 3D realm…</div>}
        {autoplayBlocked ? (
          <button type="button" onClick={(e) => { e.stopPropagation(); resumeAutoplay(); }} className="cinematic-video-scroll cinematic-video-play">
            <span aria-hidden="true">▶</span>
            <span>TAP TO PLAY<small>Or tap Skip intro to enter directly.</small></span>
          </button>
        ) : (
          <div ref={hint} className="cinematic-video-scroll">
            <span aria-hidden="true">▶</span>
            <span>PLAYING INTRO<small>Auto-playing · Skip anytime above.</small></span>
          </div>
        )}
        {portalEnabled && <div ref={lookHint} className="cinematic-video-scroll cinematic-look-hint" hidden><span aria-hidden="true">↔</span><span>DRAG TO LOOK AROUND<small>Opening automatically…</small></span></div>}
        <div className="cinematic-video-meter" aria-hidden="true"><span ref={meter}>0%</span><div><i ref={track} /></div></div>
        {!preludeDone && <RicorrenzaPrelude onComplete={finishPrelude} />}
      </div>
    </>}
    {!enabled && !['reduced-motion', 'deep-link', 'disabled', 'offline', 'save-data'].includes(bypassReason || '') &&
      <a className="cinematic-replay" href="/?intro=replay">Replay intro <span aria-hidden="true">↗</span></a>}
    <div ref={home} className="cinematic-real-home" tabIndex={-1} data-cinematic-homepage>{children}</div>
  </div>;
}
