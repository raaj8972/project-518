import React, { useEffect } from 'react';
import Lenis from 'lenis';
import { INTRO_PHASE_EVENT } from '../cinematic/introCapability';

export const SmoothScroll: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useEffect(() => {
    let frame: number | null = null;
    let disposed = false;
    const isIntroActive = () => document.documentElement.dataset.cinematicIntro === 'active';
    // Initialize Lenis with optimized settings, yielding direct 1:1 scroll to the intro scrub.
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // easeOutExpo
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 2,
      infinite: false,
      virtualScroll: () => !isIntroActive(),
    });

    const immediateScroll = (event: Event) => {
      const top = (event as CustomEvent<{ top: number }>).detail?.top;
      if (typeof top === 'number' && Number.isFinite(top)) lenis.scrollTo(top, { immediate: true, force: true });
    };
    window.addEventListener('rico:scroll-to', immediateScroll);

    function raf(time: number) {
      frame = null;
      if (disposed || document.hidden || isIntroActive()) return;
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    }

    const syncVisibility = () => {
      if (document.hidden || isIntroActive()) {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
      } else if (!disposed) {
        (lenis as { resize?: () => void }).resize?.();
        if (frame === null) frame = requestAnimationFrame(raf);
      }
    };
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener(INTRO_PHASE_EVENT, syncVisibility);
    syncVisibility();

    // Cleanup on unmount
    return () => {
      disposed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener(INTRO_PHASE_EVENT, syncVisibility);
      lenis.destroy();
      window.removeEventListener('rico:scroll-to', immediateScroll);
    };
  }, []);

  return <>{children}</>;
};
