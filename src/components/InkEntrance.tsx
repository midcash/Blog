import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { InkCanvasEngine } from '../lib/ink-canvas';
import { GONGMA_EVENTS, STORAGE_KEYS } from '../lib/site-types';

/**
 * ============================================================================
 * 弓马录 (Gongma-lu) — InkEntrance ("满弓破空 → 箭痕收束成灵动岛")
 * ----------------------------------------------------------------------------
 * FIRST-PRINCIPLES ANIMATION ARCHITECTURE:
 * 1. Hybrid Canvas 2D + GSAP + Scoped SVG feTurbulence:
 *    - Canvas 2D (`InkCanvasEngine`) renders the high-frequency bowstring
 *      harmonic recoil, tapered calligraphy ribbon, shattering chessboard, and
 *      pooled pegasus feathers at native 60/120fps without DOM thrashing.
 *    - GSAP Timeline orchestrates deterministic beats (~1.42s total):
 *      draw (0.00–0.44s) -> tension beat (0.44–0.48s) -> release & arc flight
 *      (0.48–0.90s) -> Dynamic Island impact handoff (0.90s) -> diagonal
 *      curtain wipe (0.92–1.42s).
 *    - SVG `feTurbulence` + `feDisplacementMap` is intentionally scoped to a
 *      small decorative ink-bleed crest/border accent rather than the full
 *      viewport canvas, delivering organic Xuan-paper ink edges at negligible
 *      GPU shader cost.
 *
 * 2. GPU-Composited Exit Wipe:
 *    The full-screen backdrop exits via animated `clip-path: polygon(...)` and
 *    `opacity` (`will-change: clip-path, opacity`), allowing the browser's
 *    compositor to wipe the diagonal curtain cleanly without triggering layout.
 *
 * 3. Astro View Transitions (`transition:persist="ink-entrance"`):
 *    This component stays mounted across client-side navigations so first-visit
 *    logic executes once, while `GONGMA_EVENTS.REPLAY_ENTRANCE` can replay the
 *    full sequence cleanly on any route at any time.
 * ============================================================================
 */

function readEntranceSeen(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.ENTRANCE_SEEN) === '1';
  } catch {
    return false;
  }
}

function markEntranceSeen(): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.ENTRANCE_SEEN, '1');
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function InkEntrance(): React.ReactElement | null {
  const [isActive, setIsActive] = useState(false);
  const [playNonce, setPlayNonce] = useState(0);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captionRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const inkRingRef = useRef<SVGSVGElement | null>(null);

  const engineRef = useRef<InkCanvasEngine | null>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const hasCompletedCurrentRunRef = useRef(false);

  const teardownRuntime = useCallback(() => {
    if (timelineRef.current) {
      timelineRef.current.kill();
      timelineRef.current = null;
    }
    if (resizeObserverRef.current) {
      resizeObserverRef.current.disconnect();
      resizeObserverRef.current = null;
    }
    if (engineRef.current) {
      engineRef.current.destroy();
      engineRef.current = null;
    }
  }, []);

  /** Idempotent handoff that unlocks scroll, reveals <main>, and wakes DynamicIsland. */
  const emitEntranceComplete = useCallback(() => {
    if (hasCompletedCurrentRunRef.current) return;
    hasCompletedCurrentRunRef.current = true;
    markEntranceSeen();
    document.documentElement.dataset.entrance = 'done';
    window.dispatchEvent(new CustomEvent(GONGMA_EVENTS.ENTRANCE_COMPLETE));
  }, []);

  /** Immediately skips the active entrance (click or Escape). */
  const skipEntrance = useCallback(() => {
    teardownRuntime();
    emitEntranceComplete();
    setIsActive(false);
  }, [emitEntranceComplete, teardownRuntime]);

  /** Starts or restarts the full entrance sequence. */
  const startSequence = useCallback(() => {
    teardownRuntime();
    hasCompletedCurrentRunRef.current = false;
    document.documentElement.dataset.entrance = 'playing';
    setIsActive(true);
    setPlayNonce((n) => n + 1);
  }, [teardownRuntime]);

  // Initial mount decision + persistent event listeners across Astro View Transitions
  useEffect(() => {
    const shouldAutoPlay = !readEntranceSeen() && !prefersReducedMotion();

    if (shouldAutoPlay) {
      startSequence();
    } else {
      hasCompletedCurrentRunRef.current = false;
      emitEntranceComplete();
    }

    const handleReplay = () => {
      startSequence();
    };

    const handleThemeChange = () => {
      engineRef.current?.syncTheme();
    };

    // Guard against leaving `data-entrance="playing"` stuck if a route swaps mid-animation
    const handleBeforeSwap = () => {
      if (document.documentElement.dataset.entrance === 'playing') {
        skipEntrance();
      }
    };

    window.addEventListener(GONGMA_EVENTS.REPLAY_ENTRANCE, handleReplay);
    window.addEventListener(GONGMA_EVENTS.THEME_CHANGE, handleThemeChange);
    document.addEventListener('astro:before-swap', handleBeforeSwap);

    return () => {
      window.removeEventListener(GONGMA_EVENTS.REPLAY_ENTRANCE, handleReplay);
      window.removeEventListener(GONGMA_EVENTS.THEME_CHANGE, handleThemeChange);
      document.removeEventListener('astro:before-swap', handleBeforeSwap);
      teardownRuntime();
    };
  }, [emitEntranceComplete, skipEntrance, startSequence, teardownRuntime]);

  // Escape key skip listener while overlay is active
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        skipEntrance();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, skipEntrance]);

  // Orchestrate Canvas 2D engine + GSAP Timeline whenever a run activates
  useEffect(() => {
    if (!isActive || playNonce === 0) return;

    const canvas = canvasRef.current;
    const backdrop = backdropRef.current;
    const overlay = overlayRef.current;
    const caption = captionRef.current;
    const hint = hintRef.current;
    const inkRing = inkRingRef.current;

    if (!canvas || !backdrop || !overlay) return;

    const engine = new InkCanvasEngine(canvas);
    engine.reset();
    engine.start();
    engineRef.current = engine;

    const handleResize = () => {
      engine.resize(window.innerWidth, window.innerHeight);
    };

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(handleResize);
      ro.observe(overlay);
      resizeObserverRef.current = ro;
    }
    window.addEventListener('resize', handleResize);

    // Reset DOM wipe & caption starting geometry
    gsap.set(backdrop, {
      opacity: 1,
      clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)',
    });
    if (caption) gsap.set(caption, { opacity: 0, y: 10 });
    if (hint) gsap.set(hint, { opacity: 0, y: 6 });
    if (inkRing) gsap.set(inkRing, { opacity: 0, scale: 0.88, rotate: -10 });

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      onComplete: () => {
        emitEntranceComplete();
        teardownRuntime();
        setIsActive(false);
      },
    });
    timelineRef.current = tl;

    // -----------------------------------------------------------------------
    // PHASE 1 (0.00s – 0.44s): Reflex bow materializes, chessboard illuminates,
    // bowstring draws back to full tension.
    // -----------------------------------------------------------------------
    tl.to(
      engine.state,
      {
        bowOpacity: 1,
        duration: 0.2,
        ease: 'power2.out',
      },
      0
    )
      .to(
        engine.state,
        {
          chessReveal: 1,
          duration: 0.36,
          ease: 'power2.out',
        },
        0.02
      )
      .to(
        engine.state,
        {
          drawProgress: 1,
          duration: 0.44,
          ease: 'power2.inOut',
        },
        0
      );

    if (inkRing) {
      tl.to(
        inkRing,
        {
          opacity: 0.28,
          scale: 1,
          rotate: 0,
          duration: 0.42,
          ease: 'power2.out',
        },
        0.02
      );
    }

    if (caption) {
      tl.to(
        caption,
        { opacity: 0.88, y: 0, duration: 0.28, ease: 'power2.out' },
        0.06
      );
    }
    if (hint) {
      tl.to(
        hint,
        { opacity: 0.62, y: 0, duration: 0.28, ease: 'power2.out' },
        0.1
      );
    }

    // -----------------------------------------------------------------------
    // PHASE 2 (0.48s – 0.90s): RELEASE after 40ms tension anticipation beat!
    // Bowstring snaps with damped harmonic oscillation, chessboard fractures,
    // ink arrow streaks upward along sweeping arc into Dynamic Island anchor.
    // -----------------------------------------------------------------------
    tl.call(() => engine.triggerRelease(), undefined, 0.48)
      .to(
        engine.state,
        {
          chessFracture: 1,
          duration: 0.48,
          ease: 'power2.out',
        },
        0.48
      )
      .to(
        engine.state,
        {
          arrowProgress: 1,
          duration: 0.42,
          ease: 'power3.in',
        },
        0.48
      )
      .to(
        engine.state,
        {
          bowOpacity: 0,
          duration: 0.44,
          ease: 'power2.in',
        },
        0.58
      );

    if (inkRing) {
      tl.to(
        inkRing,
        {
          opacity: 0,
          scale: 1.24,
          rotate: 12,
          duration: 0.36,
          ease: 'power2.out',
        },
        0.48
      );
    }

    if (caption) {
      tl.to(
        caption,
        { opacity: 0, y: -8, duration: 0.24, ease: 'power2.in' },
        0.64
      );
    }
    if (hint) {
      tl.to(
        hint,
        { opacity: 0, duration: 0.2, ease: 'power2.in' },
        0.66
      );
    }

    // -----------------------------------------------------------------------
    // PHASE 3 (0.90s – 1.42s): IMPACT & HANDOFF to Dynamic Island +
    // GPU-composited diagonal curtain reveal.
    // -----------------------------------------------------------------------
    tl.call(
      () => {
        engine.triggerImpact();
        emitEntranceComplete();
      },
      undefined,
      0.9
    )
      .to(
        engine.state,
        {
          impactProgress: 1,
          duration: 0.48,
          ease: 'power2.out',
        },
        0.9
      )
      .to(
        backdrop,
        {
          // Diagonal ink-slash curtain wipe slicing upward toward the Dynamic Island
          keyframes: [
            {
              clipPath: 'polygon(0% 0%, 100% 0%, 100% 54%, 0% 0%)',
              opacity: 0.92,
              duration: 0.24,
              ease: 'power2.in',
            },
            {
              clipPath: 'polygon(0% 0%, 100% 0%, 100% 0%, 0% 0%)',
              opacity: 0,
              duration: 0.26,
              ease: 'power3.out',
            },
          ],
        },
        0.92
      )
      .to(
        engine.state,
        {
          canvasOpacity: 0,
          duration: 0.34,
          ease: 'power2.out',
        },
        1.08
      );

    return () => {
      window.removeEventListener('resize', handleResize);
      teardownRuntime();
    };
  }, [emitEntranceComplete, isActive, playNonce, teardownRuntime]);

  if (!isActive) return null;

  return (
    <div
      ref={overlayRef}
      role="presentation"
      aria-label="弓马录入场动画，点击或按 Escape 键跳过"
      onClick={skipEntrance}
      className="fixed inset-0 z-50 cursor-pointer select-none overflow-hidden"
    >
      {/* Full-screen Xuan paper / Obsidian ink backdrop wiped diagonally on handoff */}
      <div
        ref={backdropRef}
        className="absolute inset-0 will-change-[clip-path,opacity]"
        style={{ backgroundColor: 'var(--bg)' }}
      >
        {/* Subtle organic ink-edge vignette & SVG feTurbulence calligraphic ring accent */}
        <svg
          ref={inkRingRef}
          aria-hidden="true"
          viewBox="0 0 420 420"
          className="pointer-events-none absolute left-1/2 top-[58%] h-[min(68vw,360px)] w-[min(68vw,360px)] -translate-x-1/2 -translate-y-1/2"
          style={{ color: 'var(--text)' }}
        >
          <defs>
            {/* Scoped feTurbulence filter for organic Xuan-paper ink bleed edges */}
            <filter
              id="gongma-ink-edge"
              x="-15%"
              y="-15%"
              width="130%"
              height="130%"
            >
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.032"
                numOctaves={3}
                seed={7}
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale={9}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
          <g filter="url(#gongma-ink-edge)" fill="none">
            <circle
              cx="210"
              cy="210"
              r="158"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeDasharray="240 42 92 28 164 60"
              opacity="0.72"
            />
            <circle
              cx="210"
              cy="210"
              r="146"
              stroke="var(--ink-crimson)"
              strokeWidth="1.1"
              strokeDasharray="58 290"
              opacity="0.82"
            />
          </g>
        </svg>
      </div>

      {/* High-DPI Canvas 2D surface: chessboard, reflex bow, string physics, arrow & particles */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />

      {/* Subtle Platinum flavor calligraphy subtitle */}
      <div
        ref={captionRef}
        className="pointer-events-none absolute inset-x-0 bottom-14 flex flex-col items-center gap-1.5 text-center"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="inline-block h-1.5 w-1.5 rotate-45"
            style={{ backgroundColor: 'var(--ink-crimson)' }}
          />
          <span
            className="text-xs font-medium tracking-[0.34em] sm:text-sm"
            style={{
              color: 'var(--text)',
              fontFamily: 'var(--font-serif)',
            }}
          >
            白羽落墨 · 弦定即发
          </span>
          <span
            className="inline-block h-1.5 w-1.5 rotate-45"
            style={{ backgroundColor: 'var(--ink-crimson)' }}
          />
        </div>
      </div>

      {/* Accessible skip prompt */}
      <div
        ref={hintRef}
        className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center"
      >
        <span
          className="text-[11px] tracking-[0.2em]"
          style={{
            color: 'var(--muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          点击或按 ESC 跳过 · DRAW &amp; RELEASE
        </span>
      </div>
    </div>
  );
}
