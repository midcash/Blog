import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  GONGMA_EVENTS,
  STORAGE_KEYS,
  type PageContextPayload,
  type SearchEntry,
  type ThemeMode,
} from '../lib/site-types';
import {
  ArrowheadTip,
  ArrowLeftIcon,
  ArrowUpIcon,
  BowPegasusEmblem,
  CloseIcon,
  ContrastIcon,
  MenuIcon,
  ReplayIcon,
  SearchIcon,
  ThemeToggleIcon,
  TocListIcon,
} from './IslandIcons';

export interface DynamicIslandProps {
  siteName: string;
  codename: string;
  easterEggs: readonly string[];
  searchIndex: SearchEntry[];
  initialContext: PageContextPayload;
}

type DrawerTab = 'search' | 'toc';

interface NavLinkItem {
  label: string;
  href: string;
  match: (pathname: string) => boolean;
}

const NAV_LINKS: readonly NavLinkItem[] = [
  {
    label: '首页',
    href: '/',
    match: (p) => p === '/' || p.startsWith('/blog'),
  },
  {
    label: 'Note',
    href: '/note/',
    match: (p) => p === '/note' || p.startsWith('/note/'),
  },
  {
    label: '关于',
    href: '/about/',
    match: (p) => p === '/about' || p.startsWith('/about/'),
  },
] as const;

/**
 * First-Principles Spring Tuning:
 * - `stiffness: 420, damping: 34, mass: 0.9` gives a zeta (damping ratio) of
 *   `34 / (2 * sqrt(420 * 0.9)) ≈ 0.87` — critically crisp with almost zero
 *   wobble, matching an inked bowstring snapping cleanly to rest.
 * - `IMPACT_SPRING` lowers damping slightly (`28`, zeta ≈ 0.70) so when the
 *   entrance ink-arrow strikes the top bezel, the island exhibits a single
 *   tactile settle bounce before locking in.
 */
const ISLAND_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.9,
};

const IMPACT_SPRING = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 28,
  mass: 0.85,
};

const CONTENT_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1] as const,
};

const READING_SCROLL_THRESHOLD = 120;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function normalizePath(path: string): string {
  if (!path) return '/';
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

function getMobilePageLabel(context: PageContextPayload): string | null {
  const norm = normalizePath(context.pathname);
  if (norm === '/') return null;
  if (norm === '/note') return 'Note';
  if (norm === '/about') return '关于';
  if (context.isArticle) {
    return norm.startsWith('/note/') ? 'Note' : '文章';
  }
  return null;
}

/**
 * Reads the serialized page metadata emitted by BaseLayout.astro on every
 * navigation. Because `<DynamicIsland transition:persist="dynamic-island" />`
 * survives across Astro `<ClientRouter />` swaps, its React props stay frozen
 * at the first hydrated route — reading this DOM payload on `astro:page-load`
 * keeps the persistent island synchronized with the active page.
 */
function readPageContextFromDom(): PageContextPayload | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('gongma-page-context');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as PageContextPayload;
  } catch {
    return null;
  }
}

function readThemeFromDom(): ThemeMode {
  if (typeof document === 'undefined') return 'day';
  return document.documentElement.dataset.theme === 'night' ? 'night' : 'day';
}

/**
 * Dispatches custom site events on `document` with `bubbles: true` so both
 * `document.addEventListener(...)` and `window.addEventListener(...)` listeners
 * receive the event exactly once.
 */
function dispatchGongmaEvent(name: string, detail?: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  document.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
}

export default function DynamicIsland({
  siteName,
  codename,
  easterEggs,
  searchIndex,
  initialContext,
}: DynamicIslandProps): ReactElement {
  const [context, setContext] = useState<PageContextPayload>(initialContext);
  const [theme, setTheme] = useState<ThemeMode>('day');
  const [isMobile, setIsMobile] = useState(false);

  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<DrawerTab>('search');

  const [scrollY, setScrollY] = useState(0);
  const [readProgress, setReadProgress] = useState(0);
  const [activeHeadingSlug, setActiveHeadingSlug] = useState<string>('');

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [eggIndex, setEggIndex] = useState(0);
  const [showEgg, setShowEgg] = useState(false);

  // Entrance coordination: stay poised off-axis while InkEntrance plays,
  // then spring-lock into the top bezel when ENTRANCE_COMPLETE arrives.
  const [isPoised, setIsPoised] = useState(false);
  const [impactPulse, setImpactPulse] = useState(false);
  const [pageLoadTick, setPageLoadTick] = useState(0);

  const isPoisedRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const resultLinkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const handledEventsRef = useRef(new WeakSet<Event>());

  const hasToc = context.headings.length > 0;
  const isReadingPill = !isExpanded && context.isArticle && scrollY > READING_SCROLL_THRESHOLD;

  const activeHeadingText = useMemo(() => {
    if (activeHeadingSlug) {
      const match = context.headings.find((h) => h.slug === activeHeadingSlug);
      if (match) return match.text;
    }
    return context.articleTitle || siteName;
  }, [activeHeadingSlug, context.articleTitle, context.headings, siteName]);

  const filteredEntries = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return searchIndex;
    return searchIndex.filter((entry) => {
      const badge = entry.collection === 'note' ? 'note 笔记' : 'blog 文章';
      const haystack = `${entry.title} ${entry.description} ${badge} ${entry.date}`.toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [query, searchIndex]);

  // Keep keyboard selection inside filtered result bounds.
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, isExpanded]);

  // Synchronize initial client state before first paint to prevent visual flicker
  // without causing SSR hydration mismatches.
  useIsomorphicLayoutEffect(() => {
    setTheme(readThemeFromDom());
    const domCtx = readPageContextFromDom();
    if (domCtx) setContext(domCtx);

    if (document.documentElement.dataset.entrance === 'playing') {
      isPoisedRef.current = true;
      setIsPoised(true);
    }
  }, []);

  // Track responsive mobile breakpoint (< 640px).
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Coordinate with InkEntrance via both custom events (on window & document,
  // deduplicated by WeakSet) and a MutationObserver fallback on `data-entrance`
  // so the island can never be stranded hidden even if hydration finishes late.
  useEffect(() => {
    let pulseTimer: number | undefined;

    const triggerImpactSettle = () => {
      if (isPoisedRef.current) {
        isPoisedRef.current = false;
        setIsPoised(false);
        setImpactPulse(true);
        window.clearTimeout(pulseTimer);
        pulseTimer = window.setTimeout(() => setImpactPulse(false), 560);
      } else {
        setIsPoised(false);
      }
    };

    const handleComplete = (e: Event) => {
      if (handledEventsRef.current.has(e)) return;
      handledEventsRef.current.add(e);
      triggerImpactSettle();
    };

    const handleReplay = (e: Event) => {
      if (handledEventsRef.current.has(e)) return;
      handledEventsRef.current.add(e);
      setIsExpanded(false);
      isPoisedRef.current = true;
      setIsPoised(true);
    };

    const handleThemeSync = (e: Event) => {
      if (handledEventsRef.current.has(e)) return;
      handledEventsRef.current.add(e);
      setTheme(readThemeFromDom());
    };

    const targets: EventTarget[] = [window, document];
    for (const t of targets) {
      t.addEventListener(GONGMA_EVENTS.ENTRANCE_COMPLETE, handleComplete);
      t.addEventListener(GONGMA_EVENTS.REPLAY_ENTRANCE, handleReplay);
      t.addEventListener(GONGMA_EVENTS.THEME_CHANGE, handleThemeSync);
    }

    const observer = new MutationObserver(() => {
      const state = document.documentElement.dataset.entrance;
      if (state === 'playing') {
        isPoisedRef.current = true;
        setIsPoised(true);
      } else if (state === 'done') {
        triggerImpactSettle();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-entrance'],
    });

    return () => {
      window.clearTimeout(pulseTimer);
      observer.disconnect();
      for (const t of targets) {
        t.removeEventListener(GONGMA_EVENTS.ENTRANCE_COMPLETE, handleComplete);
        t.removeEventListener(GONGMA_EVENTS.REPLAY_ENTRANCE, handleReplay);
        t.removeEventListener(GONGMA_EVENTS.THEME_CHANGE, handleThemeSync);
      }
    };
  }, []);

  // Re-sync context, theme, and scroll state across Astro View Transitions.
  useEffect(() => {
    const handlePageLoad = () => {
      const nextCtx = readPageContextFromDom();
      if (nextCtx) {
        setContext(nextCtx);
        setActiveHeadingSlug(nextCtx.headings[0]?.slug ?? '');
      }
      setTheme(readThemeFromDom());
      setIsExpanded(false);
      setQuery('');
      setScrollY(window.scrollY);
      const scrollable = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      setReadProgress(Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)));
      // Increment tick so IntersectionObserver always re-binds to swapped DOM nodes.
      setPageLoadTick((t) => t + 1);
    };

    const handleAfterSwap = () => {
      setTheme(readThemeFromDom());
    };

    document.addEventListener('astro:page-load', handlePageLoad);
    document.addEventListener('astro:after-swap', handleAfterSwap);
    return () => {
      document.removeEventListener('astro:page-load', handlePageLoad);
      document.removeEventListener('astro:after-swap', handleAfterSwap);
    };
  }, []);

  // Scroll progress tracking throttled to animation frames (120fps-friendly).
  useEffect(() => {
    let rafId = 0;

    const computeScroll = () => {
      rafId = 0;
      const currentY = window.scrollY;
      setScrollY(currentY);
      const scrollable = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const pct = Math.min(100, Math.max(0, (currentY / scrollable) * 100));
      setReadProgress(pct);
    };

    const onScrollOrResize = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(computeScroll);
      }
    };

    computeScroll();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [context.pathname]);

  /**
   * First-Principles Scrollspy (`IntersectionObserver` + rAF scroll fallback):
   * `IntersectionObserver` watches `.prose h2[id], .prose h3[id]` crossing the
   * upper reading band beneath the floating Dynamic Island (`-96px 0px -65% 0px`),
   * while a passive rAF-throttled `scroll` + `resize` fallback ensures fast wheel
   * flicks or programmatic `scrollTo` jumps that skip completely past the band
   * still resolve the exact last heading above the reading line (`top <= 132px`).
   * Both paths share `resolveActiveHeading()` so active state never flickers.
   */
  useEffect(() => {
    if (!context.isArticle || context.headings.length === 0) {
      setActiveHeadingSlug('');
      return;
    }

    const headingElements = Array.from(
      document.querySelectorAll<HTMLElement>('.prose h2[id], .prose h3[id]'),
    );
    if (headingElements.length === 0) {
      setActiveHeadingSlug(context.headings[0]?.slug ?? '');
      return;
    }

    let rafId = 0;

    const resolveActiveHeading = () => {
      rafId = 0;
      let current = headingElements[0].id;
      for (const el of headingElements) {
        if (el.getBoundingClientRect().top <= 132) {
          current = el.id;
        } else {
          break;
        }
      }
      setActiveHeadingSlug(current);
    };

    const scheduleResolve = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(resolveActiveHeading);
      }
    };

    const observer = new IntersectionObserver(
      () => {
        scheduleResolve();
      },
      {
        rootMargin: '-96px 0px -65% 0px',
        threshold: [0, 1],
      },
    );

    for (const el of headingElements) {
      observer.observe(el);
    }

    window.addEventListener('scroll', scheduleResolve, { passive: true });
    window.addEventListener('resize', scheduleResolve, { passive: true });
    resolveActiveHeading();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('scroll', scheduleResolve);
      window.removeEventListener('resize', scheduleResolve);
    };
  }, [context.pathname, context.isArticle, context.headings, pageLoadTick]);

  const openDrawer = useCallback(
    (tab: DrawerTab) => {
      const targetTab = tab === 'toc' && !hasToc ? 'search' : tab;
      setActiveTab(targetTab);
      setIsExpanded(true);
    },
    [hasToc],
  );

  const closeDrawer = useCallback(() => {
    setIsExpanded(false);
  }, []);

  // Global keyboard shortcuts: Cmd/Ctrl+K toggles Search drawer; Escape closes.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isExpanded && activeTab === 'search') {
          setIsExpanded(false);
        } else {
          setActiveTab('search');
          setIsExpanded(true);
        }
        return;
      }
      if (e.key === 'Escape' && isExpanded) {
        e.preventDefault();
        setIsExpanded(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded, activeTab]);

  // Focus search field smoothly when drawer opens to search tab.
  useEffect(() => {
    if (isExpanded && activeTab === 'search') {
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isExpanded, activeTab]);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = theme === 'day' ? 'night' : 'day';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, next);
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
    dispatchGongmaEvent(GONGMA_EVENTS.THEME_CHANGE, { theme: next });
  }, [theme]);

  const triggerReplayEntrance = useCallback(() => {
    setIsExpanded(false);
    dispatchGongmaEvent(GONGMA_EVENTS.REPLAY_ENTRANCE);
  }, []);

  const cycleEasterEgg = useCallback(() => {
    if (easterEggs.length === 0) return;
    setShowEgg(true);
    setEggIndex((prev) => (prev + 1) % easterEggs.length);
  }, [easterEggs.length]);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const scrollToHeading = useCallback((slug: string) => {
    setIsExpanded(false);
    const target = document.getElementById(slug);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try {
        window.history.replaceState(null, '', `#${slug}`);
      } catch {
        // Ignore history restrictions.
      }
    }
  }, []);

  const handleSearchKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLInputElement>) => {
      if (filteredEntries.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = (selectedIndex + 1) % filteredEntries.length;
        setSelectedIndex(nextIdx);
        resultLinkRefs.current[nextIdx]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          (selectedIndex - 1 + filteredEntries.length) % filteredEntries.length;
        setSelectedIndex(prevIdx);
        resultLinkRefs.current[prevIdx]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const link = resultLinkRefs.current[selectedIndex];
        const entry = filteredEntries[selectedIndex];
        setIsExpanded(false);
        if (link) {
          // Clicking the rendered anchor lets Astro <ClientRouter /> handle the
          // navigation with View Transitions intact instead of a hard reload.
          link.click();
        } else if (entry) {
          window.location.href = entry.href;
        }
      }
    },
    [filteredEntries, selectedIndex],
  );

  // Clicking non-interactive surface of the collapsed resting pill toggles drawer.
  const handlePillSurfaceClick = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (isExpanded) return;
      const target = e.target as HTMLElement;
      if (target.closest('a, button, input')) return;
      openDrawer(isReadingPill && hasToc ? 'toc' : 'search');
    },
    [isExpanded, isReadingPill, hasToc, openDrawer],
  );

  const mobilePageLabel = getMobilePageLabel(context);
  const progressClamped = Math.min(100, Math.max(0, Math.round(readProgress)));
  const currentEgg = easterEggs[eggIndex % Math.max(1, easterEggs.length)] ?? '';

  return (
    <MotionConfig reducedMotion="user">
      {/* Click-outside backdrop when the Tactical Drawer is expanded */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            key="island-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeDrawer}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-black/20 backdrop-blur-[2px]"
          />
        )}
      </AnimatePresence>

      {/*
        First-Principles FLIP (`layout` & `layoutId`):
        Motion animates width/height changes between the 4 island states using
        FLIP (First-Last-Invert-Play): it measures the old & new bounding boxes,
        inverts the delta via GPU-composited `transform: translate + scale`, and
        springs back to identity — avoiding per-frame CSS layout reflow.
        - `borderRadius` is animated via `animate` so Motion applies inverse
          scale correction and corners never warp during morphs.
        - Keeping `fixed inset-x-0 flex justify-center` outside the `layout`
          node avoids CSS `translateX(-50%)` colliding with FLIP transforms
          while guaranteeing a 12px horizontal margin (`px-3`) on 375px screens.
      */}
      <div className="fixed top-4 inset-x-0 z-40 flex justify-center px-3 pointer-events-none">
        <motion.div
          layout
          role="navigation"
          aria-label="主导航与灵动岛控制面板"
          onClick={handlePillSurfaceClick}
          initial={false}
          animate={
            isPoised
              ? { opacity: 0, y: -28, scale: 0.88, borderRadius: 9999 }
              : {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  borderRadius: isExpanded ? 24 : 9999,
                }
          }
          transition={{
            layout: ISLAND_SPRING,
            default: isPoised ? ISLAND_SPRING : IMPACT_SPRING,
          }}
          style={{
            backgroundColor: 'var(--island-bg)',
            color: 'var(--island-text)',
            borderColor: impactPulse ? 'var(--ink-crimson)' : 'var(--island-border)',
            boxShadow: impactPulse
              ? 'var(--island-shadow), 0 0 0 2px var(--ink-crimson)'
              : 'var(--island-shadow)',
          }}
          className={[
            'pointer-events-auto relative border overflow-hidden select-none',
            'max-w-[calc(100vw-24px)]',
            isExpanded ? 'w-[min(560px,calc(100vw-24px))]' : 'w-auto',
            !isExpanded ? 'cursor-pointer' : '',
          ].join(' ')}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {/* ==============================================================
                STATE 3: EXPANDED TACTICAL DRAWER (展开控制面板)
               ============================================================== */}
            {isExpanded ? (
              <motion.div
                key="island-expanded"
                layout="position"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={CONTENT_TRANSITION}
                className="flex flex-col"
              >
                {/* Kazimierz / Platinum Tactical Header */}
                <div
                  className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b"
                  style={{ borderColor: 'var(--island-border)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <a
                      href="/"
                      onClick={closeDrawer}
                      className="inline-flex items-center gap-1.5 shrink-0 no-underline hover:opacity-90 transition-opacity"
                    >
                      <BowPegasusEmblem className="w-5 h-5" />
                      <span
                        className="text-sm font-semibold tracking-wide"
                        style={{ fontFamily: 'var(--font-serif)' }}
                      >
                        {siteName}
                      </span>
                    </a>

                    <span
                      className="h-3.5 w-px shrink-0"
                      style={{ backgroundColor: 'var(--island-border)' }}
                      aria-hidden="true"
                    />

                    <button
                      type="button"
                      onClick={cycleEasterEgg}
                      onMouseEnter={() => setShowEgg(true)}
                      onMouseLeave={() => setShowEgg(false)}
                      title="点击切换白金战术语音"
                      className="group inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono tracking-wider transition-colors min-w-0 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--island-pill-active)',
                        color: 'var(--island-muted)',
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: 'var(--ink-crimson)' }}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {showEgg && currentEgg
                          ? currentEgg
                          : `${codename} · ARCHER STANDBY`}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={closeDrawer}
                    aria-label="关闭控制面板"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-mono transition-colors shrink-0 cursor-pointer hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--island-pill-active)',
                      color: 'var(--island-muted)',
                    }}
                  >
                    <span className="hidden sm:inline">ESC</span>
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Drawer Tab Switcher */}
                <div
                  className="flex items-center justify-between gap-2 px-4 pt-2.5 pb-2 border-b"
                  style={{ borderColor: 'var(--island-border)' }}
                >
                  {hasToc ? (
                    <div
                      role="tablist"
                      aria-label="面板标签切换"
                      className="inline-flex items-center gap-1 p-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--island-pill-active)' }}
                    >
                      {(
                        [
                          { id: 'search', label: '站内检索', icon: SearchIcon },
                          { id: 'toc', label: '文章目录', icon: TocListIcon },
                        ] as const
                      ).map(({ id, label, icon: TabIcon }) => {
                        const isActive = activeTab === id;
                        return (
                          <button
                            key={id}
                            role="tab"
                            type="button"
                            aria-selected={isActive}
                            onClick={() => setActiveTab(id)}
                            className="relative inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer"
                            style={{
                              color: isActive
                                ? 'var(--island-text)'
                                : 'var(--island-muted)',
                            }}
                          >
                            {isActive && (
                              <motion.span
                                layoutId="island-drawer-tab"
                                transition={ISLAND_SPRING}
                                className="absolute inset-0 rounded-full"
                                style={{
                                  backgroundColor: 'var(--island-pill-active)',
                                  boxShadow: 'inset 0 0 0 1px var(--island-border)',
                                }}
                              />
                            )}
                            <TabIcon className="w-3.5 h-3.5 relative z-10" />
                            <span className="relative z-10">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      className="inline-flex items-center gap-1.5 text-xs font-medium"
                      style={{ color: 'var(--island-muted)' }}
                    >
                      <SearchIcon className="w-3.5 h-3.5" />
                      <span>站内检索</span>
                    </div>
                  )}

                  <span
                    className="text-[11px] font-mono tabular-nums"
                    style={{ color: 'var(--island-muted)' }}
                  >
                    {activeTab === 'toc' && hasToc
                      ? `${context.headings.length} 节 · ${progressClamped}%`
                      : `${filteredEntries.length} / ${searchIndex.length}`}
                  </span>
                </div>

                {/* Drawer Body: Search or TOC */}
                <div className="px-4 py-3">
                  {activeTab === 'toc' && hasToc ? (
                    <div className="max-h-64 overflow-y-auto pr-1 space-y-0.5">
                      {context.headings.map((heading) => {
                        const isCurrent = activeHeadingSlug === heading.slug;
                        const isH3 = heading.depth >= 3;
                        return (
                          <button
                            key={heading.slug}
                            type="button"
                            onClick={() => scrollToHeading(heading.slug)}
                            className={[
                              'w-full text-left flex items-center gap-2 py-1.5 px-2.5 rounded-lg text-xs transition-colors cursor-pointer',
                              isH3 ? 'pl-6' : '',
                            ].join(' ')}
                            style={{
                              backgroundColor: isCurrent
                                ? 'var(--island-pill-active)'
                                : 'transparent',
                              color: isCurrent
                                ? 'var(--island-text)'
                                : 'var(--island-muted)',
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0 transition-transform"
                              style={{
                                backgroundColor: isCurrent
                                  ? 'var(--ink-crimson)'
                                  : 'var(--island-border)',
                                transform: isCurrent ? 'scale(1.15)' : 'scale(0.85)',
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate leading-snug">{heading.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div>
                      <div
                        className="flex items-center gap-2 px-3 py-2 rounded-xl border mb-2.5"
                        style={{
                          borderColor: 'var(--island-border)',
                          backgroundColor: 'var(--island-pill-active)',
                        }}
                      >
                        <SearchIcon className="w-4 h-4 shrink-0 opacity-70" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          onKeyDown={handleSearchKeyDown}
                          placeholder="检索文章与笔记标题、摘要、日期…"
                          aria-label="站内检索"
                          className="w-full bg-transparent text-sm outline-none placeholder:opacity-55"
                          style={{ color: 'var(--island-text)' }}
                        />
                        {query && (
                          <button
                            type="button"
                            onClick={() => setQuery('')}
                            aria-label="清空检索"
                            className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer"
                          >
                            <CloseIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div
                        className="max-h-60 overflow-y-auto pr-0.5 space-y-1"
                        role="listbox"
                        aria-label="检索结果"
                      >
                        {filteredEntries.length === 0 ? (
                          <div
                            className="py-6 text-center text-xs"
                            style={{ color: 'var(--island-muted)' }}
                          >
                            未找到匹配「{query}」的篇章
                          </div>
                        ) : (
                          filteredEntries.map((entry, idx) => {
                            const isSelected = idx === selectedIndex;
                            const isNote = entry.collection === 'note';
                            return (
                              <a
                                key={entry.href}
                                ref={(el) => {
                                  resultLinkRefs.current[idx] = el;
                                }}
                                href={entry.href}
                                role="option"
                                aria-selected={isSelected}
                                onMouseEnter={() => setSelectedIndex(idx)}
                                onClick={closeDrawer}
                                className="flex items-start justify-between gap-3 px-3 py-2 rounded-xl no-underline transition-colors"
                                style={{
                                  backgroundColor: isSelected
                                    ? 'var(--island-pill-active)'
                                    : 'transparent',
                                }}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="inline-block px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0"
                                      style={{
                                        backgroundColor: isSelected
                                          ? 'var(--ink-crimson)'
                                          : 'var(--island-pill-active)',
                                        color: isSelected
                                          ? '#f6f5f0'
                                          : 'var(--island-muted)',
                                      }}
                                    >
                                      {isNote ? 'Note' : '文章'}
                                    </span>
                                    <span className="text-xs sm:text-sm font-medium truncate">
                                      {entry.title}
                                    </span>
                                  </div>
                                  {entry.description && (
                                    <p
                                      className="text-[11px] truncate mt-0.5 mb-0"
                                      style={{ color: 'var(--island-muted)' }}
                                    >
                                      {entry.description}
                                    </p>
                                  )}
                                </div>
                                <span
                                  className="text-[11px] font-mono tabular-nums shrink-0 pt-0.5"
                                  style={{ color: 'var(--island-muted)' }}
                                >
                                  {entry.date}
                                </span>
                              </a>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Actions Footer (+ Mobile Nav Links) */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t"
                  style={{ borderColor: 'var(--island-border)' }}
                >
                  {/* Mobile Navigation Links */}
                  <div className="flex sm:hidden items-center gap-1">
                    {NAV_LINKS.map((item) => {
                      const active = item.match(context.pathname);
                      return (
                        <a
                          key={item.href}
                          href={item.href}
                          onClick={closeDrawer}
                          className="px-2.5 py-1 rounded-full text-xs font-medium no-underline transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--island-pill-active)'
                              : 'transparent',
                            color: active
                              ? 'var(--island-text)'
                              : 'var(--island-muted)',
                          }}
                        >
                          {item.label}
                        </a>
                      );
                    })}
                  </div>

                  {/* Desktop Keyboard Hint */}
                  <div
                    className="hidden sm:flex items-center gap-2 text-[11px] font-mono"
                    style={{ color: 'var(--island-muted)' }}
                  >
                    <span>↑↓ 选择</span>
                    <span>·</span>
                    <span>↵ 跳转</span>
                  </div>

                  {/* Quick Actions: Replay Entrance + Day/Night Flip */}
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={triggerReplayEntrance}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-opacity hover:opacity-100 opacity-85 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--island-pill-active)',
                        color: 'var(--island-text)',
                      }}
                    >
                      <ReplayIcon className="w-3.5 h-3.5" />
                      <span>重播入场</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-opacity hover:opacity-100 opacity-85 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--island-pill-active)',
                        color: 'var(--island-text)',
                      }}
                    >
                      <ContrastIcon className="w-3.5 h-3.5" />
                      <span>{theme === 'day' ? '玄墨黑夜' : '宣纸白昼'}</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : isReadingPill ? (
              /* ==============================================================
                 STATE 2: ARTICLE READING PROGRESS PILL (文章阅读进度态)
                 Desktop & Mobile Adaptive
                 ============================================================== */
              <motion.div
                key={isMobile ? 'island-reading-mobile' : 'island-reading-desktop'}
                layout="position"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={CONTENT_TRANSITION}
                className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-2"
              >
                {/* [← 返回] */}
                <a
                  href={context.backHref || '/'}
                  aria-label={context.backLabel || '返回列表'}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium no-underline shrink-0 transition-opacity hover:opacity-100 opacity-85"
                  style={{ backgroundColor: 'var(--island-pill-active)' }}
                >
                  <ArrowLeftIcon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">返回</span>
                </a>

                {/* Center clickable Reading Progress & Live Section (opens TOC) */}
                <button
                  type="button"
                  onClick={() => openDrawer(hasToc ? 'toc' : 'search')}
                  title={hasToc ? '点击展开文章目录' : '点击展开检索面板'}
                  className="flex flex-col justify-center gap-1 min-w-[148px] sm:min-w-[230px] max-w-[195px] sm:max-w-[300px] text-left cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-medium truncate leading-none group-hover:opacity-100 opacity-95">
                      {activeHeadingText}
                    </span>
                    <span
                      className="text-[11px] font-mono tabular-nums shrink-0 leading-none"
                      style={{ color: 'var(--island-muted)' }}
                    >
                      {progressClamped}%
                    </span>
                  </div>

                  {/* Ink line track + Razor-sharp crimson arrowhead tip */}
                  <div className="relative flex items-center h-2.5 w-full">
                    <div
                      className="h-[1.5px] w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--island-border)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${readProgress}%`,
                          background:
                            'linear-gradient(90deg, var(--island-text) 0%, var(--ink-crimson) 100%)',
                        }}
                      />
                    </div>
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none flex items-center"
                      style={{ left: `${Math.max(2, Math.min(98, readProgress))}%` }}
                    >
                      <ArrowheadTip className="w-2.5 h-2.5" />
                    </span>
                  </div>
                </button>

                {/* [↑] Scroll to top */}
                <button
                  type="button"
                  onClick={scrollToTop}
                  aria-label="回到顶部"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0 transition-opacity hover:opacity-100 opacity-85 cursor-pointer"
                  style={{ backgroundColor: 'var(--island-pill-active)' }}
                >
                  <ArrowUpIcon className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ) : isMobile ? (
              /* ==============================================================
                 STATE 4: MOBILE COMPACT RESTING PILL (移动端自适应折叠态)
                 ============================================================== */
              <motion.div
                key="island-mobile-resting"
                layout="position"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={CONTENT_TRANSITION}
                className="flex items-center gap-2 px-3 py-1.5"
              >
                <a
                  href="/"
                  className="inline-flex items-center gap-1.5 no-underline min-w-0"
                >
                  <BowPegasusEmblem className="w-5 h-5 shrink-0" />
                  <span
                    className="text-sm font-semibold tracking-wide whitespace-nowrap"
                    style={{ fontFamily: 'var(--font-serif)' }}
                  >
                    {siteName}
                  </span>
                  {mobilePageLabel && (
                    <span
                      className="text-[11px] font-mono truncate max-w-[56px]"
                      style={{ color: 'var(--island-muted)' }}
                    >
                      · {mobilePageLabel}
                    </span>
                  )}
                </a>

                <span
                  className="h-3.5 w-px shrink-0"
                  style={{ backgroundColor: 'var(--island-border)' }}
                  aria-hidden="true"
                />

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'day' ? '切换至玄墨黑夜' : '切换至宣纸白昼'}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors cursor-pointer"
                  style={{ backgroundColor: 'var(--island-pill-active)' }}
                >
                  <ThemeToggleIcon isNight={theme === 'night'} className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => openDrawer('search')}
                  aria-label="展开导航与检索菜单"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors cursor-pointer"
                  style={{ backgroundColor: 'var(--island-pill-active)' }}
                >
                  <MenuIcon className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ) : (
              /* ==============================================================
                 STATE 1: DESKTOP RESTING NAV PILL (日常导航态)
                 ============================================================== */
              <motion.div
                key="island-desktop-resting"
                layout="position"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={CONTENT_TRANSITION}
                className="flex items-center gap-2 px-3 py-1.5"
              >
                {/* Brand Emblem + Site Name */}
                <a
                  href="/"
                  className="inline-flex items-center gap-1.5 pl-0.5 pr-1 no-underline hover:opacity-90 transition-opacity shrink-0"
                >
                  <BowPegasusEmblem className="w-5 h-5" />
                  <span
                    className="text-sm font-semibold tracking-wide whitespace-nowrap"
                    style={{ fontFamily: 'var(--font-serif)' }}
                  >
                    {siteName}
                  </span>
                </a>

                <span
                  className="hidden sm:block h-3.5 w-px shrink-0"
                  style={{ backgroundColor: 'var(--island-border)' }}
                  aria-hidden="true"
                />

                {/* Shared-Element Sliding Active Nav Pill (`layoutId`) */}
                <div className="hidden sm:flex items-center gap-0.5">
                  {NAV_LINKS.map((item) => {
                    const active = item.match(context.pathname);
                    return (
                      <a
                        key={item.href}
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className="relative px-3 py-1 rounded-full text-xs font-medium no-underline transition-colors whitespace-nowrap"
                        style={{
                          color: active ? 'var(--island-text)' : 'var(--island-muted)',
                        }}
                      >
                        {active && (
                          <motion.span
                            layoutId="island-nav-active"
                            transition={ISLAND_SPRING}
                            className="absolute inset-0 rounded-full"
                            style={{ backgroundColor: 'var(--island-pill-active)' }}
                          />
                        )}
                        <span className="relative z-10">{item.label}</span>
                      </a>
                    );
                  })}
                </div>

                <span
                  className="h-3.5 w-px shrink-0"
                  style={{ backgroundColor: 'var(--island-border)' }}
                  aria-hidden="true"
                />

                {/* Quick Day / Night Theme Toggle */}
                <button
                  type="button"
                  onClick={toggleTheme}
                  title={theme === 'day' ? '切换至玄墨黑夜' : '切换至宣纸白昼'}
                  aria-label={theme === 'day' ? '切换至玄墨黑夜' : '切换至宣纸白昼'}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full transition-opacity hover:opacity-100 opacity-85 cursor-pointer"
                  style={{ backgroundColor: 'var(--island-pill-active)' }}
                >
                  <ThemeToggleIcon isNight={theme === 'night'} className="w-3.5 h-3.5" />
                </button>

                {/* Search / Expand Tactical Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => openDrawer('search')}
                  aria-label="打开站内检索与控制面板 (Cmd/Ctrl+K)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-opacity hover:opacity-100 opacity-90 cursor-pointer"
                  style={{ backgroundColor: 'var(--island-pill-active)' }}
                >
                  <SearchIcon className="w-3.5 h-3.5" />
                  <kbd
                    className="text-[10px] font-mono tracking-tight"
                    style={{ color: 'var(--island-muted)' }}
                  >
                    ⌘K
                  </kbd>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
