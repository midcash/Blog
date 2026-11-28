import type { ThemeMode } from './site-types';

/**
 * ============================================================================
 * 弓马录 (Gongma-lu) — Canvas 2D Ink & Bowstring Physics Engine
 * ----------------------------------------------------------------------------
 * FIRST-PRINCIPLES ARCHITECTURE:
 * 1. Why Canvas 2D + GSAP instead of DOM/CSS nodes?
 *    Animating 100+ ink droplets, tumbling pegasus feathers, a shattering
 *    angled chessboard, a tapered variable-width calligraphic ribbon, and a
 *    high-frequency vibrating bowstring in DOM would trigger heavy layout/style
 *    recalculations and excessive compositor layer memory. A single high-DPI
 *    Canvas 2D surface lets us rasterize all geometry in one GPU texture upload
 *    per frame while GSAP drives normalized timeline parameters smoothly
 *    outside React's reconciliation loop.
 *
 * 2. High-DPI (devicePixelRatio) Scaling:
 *    CSS pixels and physical display pixels differ on Retina / HiDPI screens.
 *    We scale the canvas backing store by `dpr = Math.min(devicePixelRatio, 2)`
 *    and apply `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` so all drawing math
 *    stays in crisp CSS coordinates without paying a 9x fill-rate tax on 3x
 *    mobile displays.
 *
 * 3. Damped Harmonic Oscillation (Bowstring Recoil):
 *    On arrow release, the bowstring follows the physical underdamped harmonic
 *    equation: x(t) = -A * exp(-zeta * t) * cos(omega * t). Coupled with two
 *    phase-lagged ghost echoes, this creates an authentic, high-frequency
 *    string twang readable even on 60Hz displays.
 *
 * 4. Zero-Allocation / Bounded Particle Pools:
 *    All ink droplets, feather slivers, crimson sparks, and ribbon spine
 *    points are pre-allocated once at engine construction and mutated in-place
 *    during rAF ticks, preventing garbage-collection stutters mid-animation.
 * ============================================================================
 */

export interface InkThemePalette {
  mode: ThemeMode;
  bg: string;
  inkPrimary: string;
  inkSecondary: string;
  inkRgb: readonly [number, number, number];
  featherCore: string;
  featherEdge: string;
  chessRgb: readonly [number, number, number];
  chessMaxAlpha: number;
  crimson: string;
  crimsonBright: string;
  crimsonRgb: readonly [number, number, number];
  islandFlashRgb: readonly [number, number, number];
}

export interface InkCanvasState {
  /** Overall bow & chessboard presence (0 -> 1) */
  bowOpacity: number;
  /** Bowstring pull tension (0 = rest, 1 = full draw) */
  drawProgress: number;
  /** Angled monochrome chessboard illumination wave (0 -> 1) */
  chessReveal: number;
  /** Chessboard radial shockwave fracture after release (0 -> 1) */
  chessFracture: number;
  /** Arrow flight progress along upward Bezier arc to Dynamic Island (0 -> 1) */
  arrowProgress: number;
  /** Convergence ring & island pill handoff pulse at top-center (0 -> 1) */
  impactProgress: number;
  /** Master canvas opacity for clean exit dissipation (1 -> 0) */
  canvasOpacity: number;
}

interface Droplet {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  life: number;
  alpha: number;
}

interface Feather {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  length: number;
  width: number;
  flutterPhase: number;
  flutterFreq: number;
  age: number;
  life: number;
  alpha: number;
}

interface Spark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
}

interface TrailPoint {
  active: boolean;
  x: number;
  y: number;
  nx: number;
  ny: number;
  age: number;
  maxAge: number;
  baseWidth: number;
}

const MAX_DROPLETS = 76;
const MAX_FEATHERS = 30;
const MAX_SPARKS = 40;
const MAX_TRAIL_POINTS = 52;

/** Top-center Dynamic Island anchor Y coordinate in CSS pixels (top-4 + half pill height). */
export const ISLAND_ANCHOR_Y = 39;

const DAY_PALETTE: InkThemePalette = {
  mode: 'day',
  bg: '#F6F5F0',
  inkPrimary: '#121214',
  inkSecondary: '#3A3936',
  inkRgb: [18, 18, 20],
  featherCore: '#141418',
  featherEdge: '#3F3D39',
  chessRgb: [18, 18, 20],
  chessMaxAlpha: 0.115,
  crimson: '#B91C1C',
  crimsonBright: '#EF4444',
  crimsonRgb: [185, 28, 28],
  islandFlashRgb: [17, 17, 19],
};

const NIGHT_PALETTE: InkThemePalette = {
  mode: 'night',
  bg: '#0C0C0E',
  inkPrimary: '#F3F1EB',
  inkSecondary: '#A8A49B',
  inkRgb: [243, 241, 235],
  featherCore: '#1E1E26',
  featherEdge: '#E8E5DC',
  chessRgb: [243, 241, 235],
  chessMaxAlpha: 0.105,
  crimson: '#DC2626',
  crimsonBright: '#F87171',
  crimsonRgb: [220, 38, 38],
  islandFlashRgb: [242, 240, 233],
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function rgba(rgb: readonly [number, number, number], a: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp(a, 0, 1).toFixed(4)})`;
}

/** Deterministic cheap spatial hash in [0, 1) for chessboard tile fracture dispersion. */
function tileHash(col: number, row: number): number {
  const n = Math.sin(col * 127.1 + row * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function resolveActiveTheme(): ThemeMode {
  if (typeof document === 'undefined') return 'day';
  return document.documentElement.dataset.theme === 'night' ? 'night' : 'day';
}

export function getInkPalette(theme: ThemeMode): InkThemePalette {
  return theme === 'night' ? NIGHT_PALETTE : DAY_PALETTE;
}

export class InkCanvasEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private palette: InkThemePalette = DAY_PALETTE;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private released = false;
  private releaseElapsed = 0;
  private lastArrowProgress = 0;
  private trailCursor = 0;
  private emitCarry = 0;

  /**
   * Mutable state object tweened directly by GSAP timelines.
   * Keeping this plain object outside React state avoids re-renders at 60-120fps.
   */
  public readonly state: InkCanvasState = {
    bowOpacity: 0,
    drawProgress: 0,
    chessReveal: 0,
    chessFracture: 0,
    arrowProgress: 0,
    impactProgress: 0,
    canvasOpacity: 1,
  };

  // Pre-allocated bounded pools (zero runtime heap churn in rAF loop)
  private readonly droplets: Droplet[];
  private readonly feathers: Feather[];
  private readonly sparks: Spark[];
  private readonly trail: TrailPoint[];

  // Reusable scratch buffers for zero-allocation rAF rendering
  private readonly arrowPos = { x: 0, y: 0, angle: -Math.PI / 2 };
  private readonly orderedTrail: TrailPoint[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });

    this.droplets = Array.from({ length: MAX_DROPLETS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 2,
      age: 0,
      life: 1,
      alpha: 1,
    }));

    this.feathers = Array.from({ length: MAX_FEATHERS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      vAngle: 0,
      length: 18,
      width: 5,
      flutterPhase: 0,
      flutterFreq: 7,
      age: 0,
      life: 1,
      alpha: 1,
    }));

    this.sparks = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 3,
      age: 0,
      life: 0.5,
    }));

    this.trail = Array.from({ length: MAX_TRAIL_POINTS }, () => ({
      active: false,
      x: 0,
      y: 0,
      nx: 1,
      ny: 0,
      age: 0,
      maxAge: 0.42,
      baseWidth: 5,
    }));

    this.syncTheme();
    this.resize();
  }

  public syncTheme(theme?: ThemeMode): ThemeMode {
    const resolved = theme ?? resolveActiveTheme();
    this.palette = getInkPalette(resolved);
    return resolved;
  }

  public resize(explicitWidth?: number, explicitHeight?: number): void {
    const cssWidth = Math.max(1, Math.round(explicitWidth ?? window.innerWidth));
    const cssHeight = Math.max(1, Math.round(explicitHeight ?? window.innerHeight));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssWidth;
    this.height = cssHeight;
    this.dpr = nextDpr;

    this.canvas.width = Math.round(cssWidth * nextDpr);
    this.canvas.height = Math.round(cssHeight * nextDpr);
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;

    if (this.ctx) {
      this.ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
    }
  }

  public reset(): void {
    this.state.bowOpacity = 0;
    this.state.drawProgress = 0;
    this.state.chessReveal = 0;
    this.state.chessFracture = 0;
    this.state.arrowProgress = 0;
    this.state.impactProgress = 0;
    this.state.canvasOpacity = 1;

    this.released = false;
    this.releaseElapsed = 0;
    this.lastArrowProgress = 0;
    this.trailCursor = 0;
    this.emitCarry = 0;
    this.lastTimestamp = 0;

    for (let i = 0; i < MAX_DROPLETS; i++) this.droplets[i].active = false;
    for (let i = 0; i < MAX_FEATHERS; i++) this.feathers[i].active = false;
    for (let i = 0; i < MAX_SPARKS; i++) this.sparks[i].active = false;
    for (let i = 0; i < MAX_TRAIL_POINTS; i++) this.trail[i].active = false;

    this.syncTheme();
    this.clearCanvas();
  }

  /** Called by GSAP timeline at the exact moment the bowstring snaps forward. */
  public triggerRelease(): void {
    if (this.released) return;
    this.released = true;
    this.releaseElapsed = 0;

    const { cx, cy, aimAngle } = this.getBowGeometry();
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);

    // Ink splash burst around the grip & bowstring recoil line
    for (let i = 0; i < 24; i++) {
      const spread = (Math.random() - 0.5) * 2.1;
      const angle = aimAngle + spread;
      const speed = 130 + Math.random() * 320;
      this.spawnDroplet(
        cx + (Math.random() - 0.5) * 18,
        cy + (Math.random() - 0.5) * 18,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        1.6 + Math.random() * 3.4,
        0.45 + Math.random() * 0.42,
        0.55 + Math.random() * 0.4
      );
    }

    // Black-winged pegasus feather slivers peeling off the bow limbs
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const limbOffset = (22 + Math.random() * 68) * side;
      const px = cx - sinA * limbOffset;
      const py = cy + cosA * limbOffset;
      const ejectAngle = aimAngle + side * (0.45 + Math.random() * 0.85);
      const speed = 85 + Math.random() * 195;
      this.spawnFeather(
        px,
        py,
        Math.cos(ejectAngle) * speed,
        Math.sin(ejectAngle) * speed,
        ejectAngle + (Math.random() - 0.5) * 0.6,
        14 + Math.random() * 14,
        0.62 + Math.random() * 0.48
      );
    }

    // Sharp crimson sparks from the arrow nock & crimson arrowhead
    for (let i = 0; i < 14; i++) {
      const angle = aimAngle + (Math.random() - 0.5) * 1.25;
      const speed = 180 + Math.random() * 340;
      this.spawnSpark(
        cx + cosA * 12,
        cy + sinA * 12,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        2.2 + Math.random() * 2.6,
        0.26 + Math.random() * 0.24
      );
    }
  }

  /** Called by GSAP timeline when the ink arrow lands on the Dynamic Island anchor. */
  public triggerImpact(): void {
    const tx = this.width * 0.5;
    const ty = ISLAND_ANCHOR_Y;

    // Horizontal ink mist burst matching the Dynamic Island pill silhouette
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const angle = (side > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.85;
      const speed = 110 + Math.random() * 290;
      this.spawnDroplet(
        tx + (Math.random() - 0.5) * 26,
        ty + (Math.random() - 0.5) * 8,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed * 0.48,
        1.4 + Math.random() * 2.8,
        0.35 + Math.random() * 0.34,
        0.5 + Math.random() * 0.38
      );
    }

    // Final fluttering feathers orbiting the island convergence
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 65 + Math.random() * 155;
      this.spawnFeather(
        tx + (Math.random() - 0.5) * 32,
        ty + (Math.random() - 0.5) * 10,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed * 0.65 + 24,
        angle,
        12 + Math.random() * 10,
        0.52 + Math.random() * 0.36
      );
    }

    // Crimson convergence glints
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 120 + Math.random() * 240;
      this.spawnSpark(
        tx,
        ty,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed * 0.55,
        2 + Math.random() * 2.5,
        0.24 + Math.random() * 0.22
      );
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - this.lastTimestamp) / 1000, 0.05);
      this.lastTimestamp = now;
      this.step(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.stop();
    this.clearCanvas();
    this.ctx = null;
  }

  private clearCanvas(): void {
    if (!this.ctx) return;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  private getBowGeometry() {
    const cx = this.width * 0.5;
    const cy = this.height * 0.58;
    const minDim = Math.min(this.width, this.height);
    const halfSpan = clamp(minDim * 0.23, 88, 178);
    const maxPull = halfSpan * 0.62;
    // Slight heroic counterclockwise cant (-8.5 deg) so the arrow sweeps upward in a graceful ink arc
    const aimAngle = -Math.PI / 2 - 0.145;
    return { cx, cy, halfSpan, maxPull, aimAngle };
  }

  /** Computes arrow world position and tangent angle along its upward quadratic Bezier arc. */
  private sampleArrowArc(t: number): void {
    const { cx, cy, halfSpan, aimAngle } = this.getBowGeometry();
    const tx = this.width * 0.5;
    const ty = ISLAND_ANCHOR_Y;

    // Launch starts at the bow grip forward face
    const p0x = cx + Math.cos(aimAngle) * (halfSpan * 0.12);
    const p0y = cy + Math.sin(aimAngle) * (halfSpan * 0.12);

    const chordDist = Math.hypot(tx - p0x, ty - p0y);
    // Control point shoots out along aimAngle so the trajectory has a calligraphic curve
    const p1x = p0x + Math.cos(aimAngle) * (chordDist * 0.52);
    const p1y = p0y + Math.sin(aimAngle) * (chordDist * 0.52);

    const omt = 1 - t;
    this.arrowPos.x = omt * omt * p0x + 2 * omt * t * p1x + t * t * tx;
    this.arrowPos.y = omt * omt * p0y + 2 * omt * t * p1y + t * t * ty;

    // Exact derivative B'(t) for true tangent orientation
    const dx = 2 * omt * (p1x - p0x) + 2 * t * (tx - p1x);
    const dy = 2 * omt * (p1y - p0y) + 2 * t * (ty - p1y);
    this.arrowPos.angle = Math.atan2(dy, dx);
  }

  private step(dt: number): void {
    if (this.released) {
      this.releaseElapsed += dt;
    }

    // Record tapered ink ribbon trail points & emit slipstream particles while arrow is in flight
    const ap = this.state.arrowProgress;
    if (this.released && ap > 0 && ap < 0.995 && ap > this.lastArrowProgress) {
      const deltaProgress = ap - this.lastArrowProgress;
      const subSteps = Math.max(1, Math.min(5, Math.ceil(deltaProgress * 36)));

      for (let s = 1; s <= subSteps; s++) {
        const sampleT = this.lastArrowProgress + (deltaProgress * s) / subSteps;
        this.sampleArrowArc(sampleT);
        const nx = -Math.sin(this.arrowPos.angle);
        const ny = Math.cos(this.arrowPos.angle);

        const pt = this.trail[this.trailCursor];
        pt.active = true;
        pt.x = this.arrowPos.x;
        pt.y = this.arrowPos.y;
        pt.nx = nx;
        pt.ny = ny;
        pt.age = 0;
        pt.maxAge = 0.42;
        pt.baseWidth = 6.2 - sampleT * 1.8;
        this.trailCursor = (this.trailCursor + 1) % MAX_TRAIL_POINTS;
      }

      // Emit ink droplets, feather slivers & crimson sparks in arrow wake
      this.emitCarry += deltaProgress * 42;
      while (this.emitCarry >= 1) {
        this.emitCarry -= 1;
        this.sampleArrowArc(ap);
        const backAngle = this.arrowPos.angle + Math.PI;
        const spread = (Math.random() - 0.5) * 1.1;
        const speed = 55 + Math.random() * 140;

        this.spawnDroplet(
          this.arrowPos.x + (Math.random() - 0.5) * 10,
          this.arrowPos.y + (Math.random() - 0.5) * 10,
          Math.cos(backAngle + spread) * speed,
          Math.sin(backAngle + spread) * speed,
          1.2 + Math.random() * 2.5,
          0.32 + Math.random() * 0.28,
          0.45 + Math.random() * 0.42
        );

        if (Math.random() < 0.34) {
          this.spawnFeather(
            this.arrowPos.x + (Math.random() - 0.5) * 14,
            this.arrowPos.y + (Math.random() - 0.5) * 14,
            Math.cos(backAngle + spread * 1.2) * (40 + Math.random() * 85),
            Math.sin(backAngle + spread * 1.2) * (40 + Math.random() * 85),
            this.arrowPos.angle + (Math.random() - 0.5) * 1.2,
            11 + Math.random() * 11,
            0.48 + Math.random() * 0.36
          );
        }

        if (Math.random() < 0.45) {
          this.spawnSpark(
            this.arrowPos.x,
            this.arrowPos.y,
            Math.cos(backAngle + spread * 0.7) * (90 + Math.random() * 160),
            Math.sin(backAngle + spread * 0.7) * (90 + Math.random() * 160),
            1.6 + Math.random() * 2.1,
            0.2 + Math.random() * 0.16
          );
        }
      }
    }
    this.lastArrowProgress = ap;

    // Age ribbon spine points
    for (let i = 0; i < MAX_TRAIL_POINTS; i++) {
      const pt = this.trail[i];
      if (!pt.active) continue;
      pt.age += dt;
      if (pt.age >= pt.maxAge) pt.active = false;
    }

    // Update droplets with viscous air drag
    const dropletDrag = Math.exp(-3.4 * dt);
    for (let i = 0; i < MAX_DROPLETS; i++) {
      const d = this.droplets[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        continue;
      }
      d.vx *= dropletDrag;
      d.vy = d.vy * dropletDrag + 72 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }

    // Update feathers with gentle aerodynamic flutter & drift
    const featherDrag = Math.exp(-2.6 * dt);
    for (let i = 0; i < MAX_FEATHERS; i++) {
      const f = this.feathers[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        continue;
      }
      f.vx *= featherDrag;
      f.vy = f.vy * featherDrag + 28 * dt;
      const sway = Math.sin(f.age * f.flutterFreq + f.flutterPhase) * 28;
      f.x += (f.vx + sway) * dt;
      f.y += f.vy * dt;
      f.angle += f.vAngle * dt;
    }

    // Update crimson sparks
    const sparkDrag = Math.exp(-5.2 * dt);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      s.vx *= sparkDrag;
      s.vy *= sparkDrag;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const masterAlpha = clamp(this.state.canvasOpacity, 0, 1);
    if (masterAlpha <= 0.002) return;

    ctx.save();
    ctx.globalAlpha = masterAlpha;

    this.drawChessboard(ctx);
    this.drawBowAndString(ctx);
    this.drawInkRibbonTrail(ctx);
    this.drawParticles(ctx);
    this.drawFlyingArrow(ctx);
    this.drawImpactConvergence(ctx);

    ctx.restore();
  }

  /**
   * 1. Angled Monochrome Chessboard Shockwave
   *    Briefly illuminates around the reflex bow during draw, then fractures
   *    outward tile-by-tile on release.
   */
  private drawChessboard(ctx: CanvasRenderingContext2D): void {
    const reveal = this.state.chessReveal;
    const fracture = this.state.chessFracture;
    if (reveal <= 0.005 || fracture >= 0.995) return;

    const { cx, cy } = this.getBowGeometry();
    const minDim = Math.min(this.width, this.height);
    const tileSize = clamp(minDim * 0.056, 32, 52);
    const maxRadius = Math.min(Math.hypot(cx, cy) * 0.68, 430);
    const gridExtent = Math.ceil(maxRadius / tileSize) + 1;
    const pal = this.palette;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.44); // ~ -25 deg angled Kazimierz chessboard plane

    for (let row = -gridExtent; row <= gridExtent; row++) {
      for (let col = -gridExtent; col <= gridExtent; col++) {
        // Checkerboard parity: only render alternating tiles
        if (((row + col) & 1) !== 0) continue;

        const baseX = col * tileSize;
        const baseY = row * tileSize;
        const dist = Math.hypot(baseX, baseY);
        if (dist > maxRadius) continue;

        const normDist = dist / maxRadius;
        const wave = clamp(reveal * 1.55 - normDist * 0.95, 0, 1);
        if (wave <= 0.005) continue;

        const radialFade = Math.pow(1 - normDist, 1.35);
        const h = tileHash(col, row);
        const fractureFade = 1 - clamp(fracture * (1.1 + h * 0.55), 0, 1);
        const tileAlpha = pal.chessMaxAlpha * wave * radialFade * fractureFade;
        if (tileAlpha <= 0.002) continue;

        // Fracture outward along radial direction with deterministic spin
        const invDist = dist > 0.001 ? 1 / dist : 0;
        const push = fracture * fracture * (30 + h * 54);
        const dx = baseX + baseX * invDist * push;
        const dy = baseY + baseY * invDist * push;
        const scale = 1 - fracture * (0.18 + h * 0.25);
        const half = tileSize * 0.5 * scale;

        ctx.save();
        ctx.translate(dx, dy);
        if (fracture > 0.001) {
          ctx.rotate((h - 0.5) * fracture * 0.42);
        }
        ctx.fillStyle = rgba(pal.chessRgb, tileAlpha);
        ctx.fillRect(-half, -half, half * 2, half * 2);

        // Crisp hairline bevel on inner tiles right before fracture
        if (normDist < 0.55 && tileAlpha > 0.025) {
          ctx.strokeStyle = rgba(pal.chessRgb, tileAlpha * 0.65);
          ctx.lineWidth = 0.75;
          ctx.strokeRect(-half, -half, half * 2, half * 2);
        }
        ctx.restore();
      }
    }

    // Crisp shockwave fracture ring expanding from bow on release
    if (fracture > 0.01 && fracture < 0.92) {
      const shockR = 24 + fracture * maxRadius * 0.96;
      const shockAlpha = (1 - fracture) * 0.34;
      ctx.beginPath();
      ctx.arc(0, 0, shockR, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(pal.inkRgb, shockAlpha);
      ctx.lineWidth = Math.max(0.6, (1 - fracture) * 2.2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * 2. Sharp Calligraphic Reflex Bow + Physically Vibrating Bowstring
   *    Bow limbs flex backward under tension and recoil smoothly on release;
   *    the bowstring twangs with damped harmonic oscillation + ghost afterimages.
   */
  private drawBowAndString(ctx: CanvasRenderingContext2D): void {
    const bowAlpha = this.state.bowOpacity;
    if (bowAlpha <= 0.004) return;

    const { cx, cy, halfSpan, maxPull, aimAngle } = this.getBowGeometry();
    const pal = this.palette;

    // Compute physical tension & damped harmonic string displacement
    let limbFlex = this.state.drawProgress;
    let stringCenterX = 0;

    // Resting string anchor offset in local bow coordinates
    const baseTipX = -halfSpan * 0.24;
    if (!this.released) {
      stringCenterX = baseTipX - this.state.drawProgress * maxPull;
    } else {
      const t = this.releaseElapsed;
      // Physical underdamped harmonic oscillator: A * e^(-zeta*t) * cos(omega*t)
      const omega = 60; // ~9.5 Hz crisp bowstring twang
      const damping = 6.6;
      const recoil = Math.exp(-damping * t) * Math.cos(omega * t);
      stringCenterX = baseTipX - maxPull * recoil;
      // Slower limb springback resonance
      limbFlex = Math.exp(-9.5 * t) * Math.cos(24 * t) * 0.22;
    }

    const tipX = baseTipX - limbFlex * halfSpan * 0.14;
    const tipY = halfSpan * (1 - limbFlex * 0.075);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(aimAngle);
    ctx.globalAlpha *= bowAlpha;

    // Subtle ink-wash tension crescent behind bow grip (tightens as bow reaches full draw)
    if (!this.released && this.state.drawProgress > 0.05) {
      const dp = this.state.drawProgress;
      ctx.beginPath();
      ctx.arc(halfSpan * 0.06, 0, halfSpan * (0.94 - dp * 0.08), -0.95, 0.95);
      ctx.strokeStyle = rgba(pal.inkRgb, 0.09 + dp * 0.14);
      ctx.lineWidth = 1.2 + dp * 1.4;
      ctx.stroke();
    }

    // Draw symmetric recurve/reflex bow limbs as tapered calligraphic silhouettes
    for (const dir of [-1, 1] as const) {
      const ySign = dir;
      const gripOuterX = halfSpan * 0.11;
      const gripInnerX = halfSpan * 0.045;
      const midX = halfSpan * 0.075 - limbFlex * halfSpan * 0.09;
      const midY = ySign * halfSpan * 0.44;
      const recurveX = halfSpan * 0.16 - limbFlex * halfSpan * 0.13;
      const recurveY = ySign * halfSpan * 0.78;
      const endTipX = tipX + halfSpan * 0.055; // characteristic Asian reflex siyah tip
      const endTipY = ySign * tipY;

      ctx.beginPath();
      // Outer spine curve (grip -> belly -> reflex recurve -> sharp siyah tip)
      ctx.moveTo(gripOuterX, 0);
      ctx.bezierCurveTo(
        midX + 6,
        midY * 0.62,
        recurveX + 4,
        recurveY,
        endTipX,
        endTipY
      );
      // Inner spine curve returning to grip (tapered thickness for calligraphic razor look)
      ctx.bezierCurveTo(
        recurveX - 6,
        recurveY * 0.96,
        midX - 5,
        midY * 0.66,
        gripInnerX,
        0
      );
      ctx.closePath();
      ctx.fillStyle = pal.inkPrimary;
      ctx.fill();

      // Secondary wispy dry-brush ink accent stroke hugging outer limb
      ctx.beginPath();
      ctx.moveTo(gripOuterX + 2, ySign * 10);
      ctx.quadraticCurveTo(
        midX + 10,
        midY * 0.78,
        recurveX + 2,
        recurveY * 0.92
      );
      ctx.strokeStyle = rgba(pal.inkRgb, 0.24);
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Center grip geometric emblem + razor crimson binding band
    ctx.fillStyle = pal.inkPrimary;
    ctx.fillRect(halfSpan * 0.035, -13, halfSpan * 0.082, 26);
    ctx.fillStyle = pal.crimson;
    ctx.fillRect(halfSpan * 0.04, -2.5, halfSpan * 0.076, 5);

    // Draw bowstring (plus two phase-lagged motion-blur echoes during post-release twang)
    if (this.released && this.releaseElapsed < 0.72) {
      const omega = 60;
      const damping = 6.6;
      for (let g = 1; g <= 2; g++) {
        const gt = Math.max(0, this.releaseElapsed - g * 0.0085);
        const gRecoil = Math.exp(-damping * gt) * Math.cos(omega * gt);
        const gx = baseTipX - maxPull * gRecoil;
        const gAlpha = (g === 1 ? 0.32 : 0.16) * Math.exp(-4.2 * this.releaseElapsed);
        ctx.beginPath();
        ctx.moveTo(tipX, -tipY);
        ctx.quadraticCurveTo(gx, 0, tipX, tipY);
        ctx.strokeStyle = rgba(pal.inkRgb, gAlpha);
        ctx.lineWidth = g === 1 ? 1.5 : 1.0;
        ctx.stroke();
      }
    }

    // Primary bowstring
    ctx.beginPath();
    ctx.moveTo(tipX, -tipY);
    if (!this.released) {
      // Sharp V-tension when drawn
      ctx.lineTo(stringCenterX, 0);
      ctx.lineTo(tipX, tipY);
    } else {
      // Smooth curved wave during elastic oscillation
      ctx.quadraticCurveTo(stringCenterX, 0, tipX, tipY);
    }
    ctx.strokeStyle = rgba(pal.inkRgb, 0.88);
    ctx.lineWidth = 1.65;
    ctx.stroke();

    // Draw the nocked arrow resting on the string BEFORE release
    if (!this.released) {
      const dp = this.state.drawProgress;
      const arrowLen = halfSpan * 1.18;
      const tailX = stringCenterX;
      const headX = tailX + arrowLen;

      // Subtle crimson tension line from nock to arrowhead
      ctx.beginPath();
      ctx.moveTo(tailX, 0);
      ctx.lineTo(headX - 10, 0);
      ctx.strokeStyle = pal.inkPrimary;
      ctx.lineWidth = 2.3;
      ctx.stroke();

      // Nock fletching (swept-back pegasus wings)
      this.drawArrowFletching(ctx, tailX + 5, 0, 1);

      // Razor crimson arrowhead
      this.drawArrowhead(ctx, headX, 0, 1.05 + dp * 0.14);

      // Full-draw crimson focus flare at arrowhead tip (classic anticipation beat)
      if (dp > 0.62) {
        const flare = clamp((dp - 0.62) / 0.38, 0, 1);
        this.drawCrimsonStar(ctx, headX + 4, 0, 6 + flare * 16, flare * 0.9);
      }
    }

    ctx.restore();
  }

  /**
   * 3. Tapered Ink-Wash Calligraphy Ribbon Trail
   *    Constructs a variable-width polygon envelope along the arrow's Bezier
   *    spine plus thin dry-brush (飞白) offset ink filaments.
   */
  private drawInkRibbonTrail(ctx: CanvasRenderingContext2D): void {
    // Collect active spine points in chronological order (oldest -> newest)
    let count = 0;
    const pal = this.palette;

    // Locate oldest active slot starting from trailCursor into reusable scratch buffer
    const ordered = this.orderedTrail;
    ordered.length = 0;
    for (let i = 0; i < MAX_TRAIL_POINTS; i++) {
      const idx = (this.trailCursor + i) % MAX_TRAIL_POINTS;
      const pt = this.trail[idx];
      if (pt.active) {
        ordered.push(pt);
        count++;
      }
    }
    if (count < 2) return;

    ctx.save();

    // Primary tapered ink-wash polygon ribbon
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const pt = ordered[i];
      const lifeRatio = 1 - pt.age / pt.maxAge;
      const tPos = i / (count - 1);
      // Taper sharply at tail, fullest near head, then razor-point at very tip
      const taper = Math.sin(tPos * Math.PI * 0.88) * lifeRatio;
      const halfW = pt.baseWidth * taper;
      const lx = pt.x + pt.nx * halfW;
      const ly = pt.y + pt.ny * halfW;
      if (i === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    for (let i = count - 1; i >= 0; i--) {
      const pt = ordered[i];
      const lifeRatio = 1 - pt.age / pt.maxAge;
      const tPos = i / (count - 1);
      const taper = Math.sin(tPos * Math.PI * 0.88) * lifeRatio;
      const halfW = pt.baseWidth * taper;
      const rx = pt.x - pt.nx * halfW;
      const ry = pt.y - pt.ny * halfW;
      ctx.lineTo(rx, ry);
    }
    ctx.closePath();

    const first = ordered[0];
    const last = ordered[count - 1];
    const grad = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    grad.addColorStop(0, rgba(pal.inkRgb, 0));
    grad.addColorStop(0.42, rgba(pal.inkRgb, 0.36));
    grad.addColorStop(0.84, rgba(pal.inkRgb, 0.82));
    grad.addColorStop(1, rgba(pal.crimsonRgb, 0.92));
    ctx.fillStyle = grad;
    ctx.fill();

    // Dry-brush (飞白) secondary ink filaments offsetting the main stroke
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const pt = ordered[i];
        const lifeRatio = 1 - pt.age / pt.maxAge;
        const offset = side * (pt.baseWidth * 1.15 + (1 - lifeRatio) * 5.5);
        const fx = pt.x + pt.nx * offset;
        const fy = pt.y + pt.ny * offset;
        if (i === 0) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      }
      const headLife = 1 - last.age / last.maxAge;
      ctx.strokeStyle = rgba(pal.inkRgb, 0.28 * headLife);
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }

    ctx.restore();
  }

  /** 4. Flying Ink Arrow with Crimson Arrowhead along the Bezier Arc */
  private drawFlyingArrow(ctx: CanvasRenderingContext2D): void {
    const ap = this.state.arrowProgress;
    if (!this.released || ap <= 0.001 || ap >= 0.992) return;

    this.sampleArrowArc(ap);
    const { x, y, angle } = this.arrowPos;
    const pal = this.palette;

    // Slight stretch along velocity for crisp anime/ink motion speed feel
    const arrowLen = 78;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Sleek tapered shaft
    ctx.beginPath();
    ctx.moveTo(-arrowLen, -0.7);
    ctx.lineTo(-10, -1.6);
    ctx.lineTo(-10, 1.6);
    ctx.lineTo(-arrowLen, 0.7);
    ctx.closePath();
    ctx.fillStyle = pal.inkPrimary;
    ctx.fill();

    // Fletching feathers at tail
    this.drawArrowFletching(ctx, -arrowLen + 4, 0, 0.95);

    // Crimson arrowhead at nose
    this.drawArrowhead(ctx, 2, 0, 1.18);

    // Subtle crimson velocity halo around tip
    const glow = ctx.createRadialGradient(2, 0, 1, 2, 0, 22);
    glow.addColorStop(0, rgba(pal.crimsonRgb, 0.5));
    glow.addColorStop(1, rgba(pal.crimsonRgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(2, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * 5. Dynamic Island Convergence Flash
   *    Tight ink ring + pill-silhouette handoff + crimson 4-point glint
   *    anchored cleanly at (viewportWidth / 2, 39px).
   */
  private drawImpactConvergence(ctx: CanvasRenderingContext2D): void {
    const ip = this.state.impactProgress;
    if (ip <= 0.002 || ip >= 0.998) return;

    const tx = this.width * 0.5;
    const ty = ISLAND_ANCHOR_Y;
    const pal = this.palette;
    const fade = Math.pow(1 - ip, 1.45);

    ctx.save();
    ctx.translate(tx, ty);

    // A) Expanding calligraphic ink shock-ring
    const ringRadius = 10 + Math.pow(ip, 0.65) * 62;
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(pal.inkRgb, fade * 0.72);
    ctx.lineWidth = Math.max(0.7, (1 - ip) * 3.4);
    ctx.stroke();

    // B) Inward-converging Dynamic Island capsule echo (hands off to top pill)
    const pillW = Math.min(this.width - 28, 320 - ip * 116);
    const pillH = 44 - ip * 4;
    const r = pillH * 0.5;
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, r);
    ctx.strokeStyle = rgba(pal.islandFlashRgb, fade * 0.85);
    ctx.lineWidth = Math.max(1, (1 - ip) * 2.6);
    ctx.stroke();

    // Brief solid ink flash inside the converging pill envelope
    if (ip < 0.36) {
      const flashAlpha = (1 - ip / 0.36) * 0.34;
      ctx.fillStyle = rgba(pal.islandFlashRgb, flashAlpha);
      ctx.fill();
    }

    // C) Razor-sharp horizontal ink slash + crimson star glint
    const slashHalf = (1 - ip * 0.55) * Math.min(this.width * 0.28, 175);
    ctx.beginPath();
    ctx.moveTo(-slashHalf, 0);
    ctx.lineTo(slashHalf, 0);
    ctx.strokeStyle = rgba(pal.crimsonRgb, fade * 0.8);
    ctx.lineWidth = Math.max(0.6, (1 - ip) * 2.2);
    ctx.stroke();

    this.drawCrimsonStar(ctx, 0, 0, 26 * (1 - ip * 0.65), fade);

    ctx.restore();
  }

  /** 6. Bounded Pools: Ink Droplets, Pegasus Feather Slivers & Crimson Sparks */
  private drawParticles(ctx: CanvasRenderingContext2D): void {
    const pal = this.palette;

    // Ink droplets (stretched subtly along velocity vector for fluid splatter energy)
    for (let i = 0; i < MAX_DROPLETS; i++) {
      const d = this.droplets[i];
      if (!d.active) continue;
      const lifeRatio = 1 - d.age / d.life;
      const alpha = d.alpha * lifeRatio * lifeRatio;
      if (alpha <= 0.01) continue;

      const speed = Math.hypot(d.vx, d.vy);
      const stretch = 1 + Math.min(speed / 160, 2.2);
      const angle = Math.atan2(d.vy, d.vx);

      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, d.radius * stretch, d.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgba(pal.inkRgb, alpha);
      ctx.fill();
      ctx.restore();
    }

    // Swirling black-winged pegasus feather slivers
    for (let i = 0; i < MAX_FEATHERS; i++) {
      const f = this.feathers[i];
      if (!f.active) continue;
      const lifeRatio = 1 - f.age / f.life;
      const alpha = f.alpha * Math.pow(lifeRatio, 0.85);
      if (alpha <= 0.01) continue;

      const halfL = f.length * 0.5;
      const halfW = f.width * 0.5;
      const curl = Math.sin(f.age * f.flutterFreq + f.flutterPhase) * 2.4;

      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      ctx.globalAlpha *= alpha;

      // Tapered curved feather silhouette with sharp barbed tip
      ctx.beginPath();
      ctx.moveTo(-halfL, 0);
      ctx.quadraticCurveTo(-halfL * 0.15, -halfW + curl, halfL, 0);
      ctx.quadraticCurveTo(0, halfW * 0.75 + curl * 0.5, -halfL, 0);
      ctx.closePath();
      ctx.fillStyle = pal.featherCore;
      ctx.fill();

      // Fine luminous quill spine (gives crisp definition in both Day & Night)
      ctx.beginPath();
      ctx.moveTo(-halfL * 1.15, 0);
      ctx.quadraticCurveTo(0, curl * 0.45, halfL * 0.92, 0);
      ctx.strokeStyle = pal.featherEdge;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.restore();
    }

    // Razor-sharp crimson diamond sparks
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      const lifeRatio = 1 - s.age / s.life;
      if (lifeRatio <= 0.01) continue;

      const angle = Math.atan2(s.vy, s.vx);
      const r = s.size * (0.4 + lifeRatio * 0.75);

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(r * 2.1, 0);
      ctx.lineTo(0, -r * 0.65);
      ctx.lineTo(-r * 1.6, 0);
      ctx.lineTo(0, r * 0.65);
      ctx.closePath();
      ctx.fillStyle = rgba(pal.crimsonRgb, lifeRatio * 0.95);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawArrowhead(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number
  ): void {
    const pal = this.palette;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-5, -5.2);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-5, 5.2);
    ctx.closePath();
    ctx.fillStyle = pal.crimson;
    ctx.fill();

    // Specular crimson edge highlight
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-3, -3.2);
    ctx.lineTo(1, 0);
    ctx.closePath();
    ctx.fillStyle = pal.crimsonBright;
    ctx.fill();

    ctx.restore();
  }

  private drawArrowFletching(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number
  ): void {
    const pal = this.palette;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-2, dir * 6.5);
      ctx.lineTo(-10, dir * 5.2);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fillStyle = pal.inkPrimary;
      ctx.fill();
    }

    ctx.restore();
  }

  private drawCrimsonStar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    alpha: number
  ): void {
    if (alpha <= 0.01 || radius <= 0.5) return;
    const pal = this.palette;

    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    // 4-point slender calligraphic glint star
    ctx.moveTo(0, -radius);
    ctx.quadraticCurveTo(0, 0, radius * 1.35, 0);
    ctx.quadraticCurveTo(0, 0, 0, radius);
    ctx.quadraticCurveTo(0, 0, -radius * 1.35, 0);
    ctx.quadraticCurveTo(0, 0, 0, -radius);
    ctx.closePath();
    ctx.fillStyle = rgba(pal.crimsonRgb, alpha);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.2, radius * 0.12), 0, Math.PI * 2);
    ctx.fillStyle = pal.crimsonBright;
    ctx.fill();
    ctx.restore();
  }

  private spawnDroplet(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    life: number,
    alpha: number
  ): void {
    for (let i = 0; i < MAX_DROPLETS; i++) {
      const d = this.droplets[i];
      if (!d.active) {
        d.active = true;
        d.x = x;
        d.y = y;
        d.vx = vx;
        d.vy = vy;
        d.radius = radius;
        d.age = 0;
        d.life = life;
        d.alpha = alpha;
        return;
      }
    }
  }

  private spawnFeather(
    x: number,
    y: number,
    vx: number,
    vy: number,
    angle: number,
    length: number,
    life: number
  ): void {
    for (let i = 0; i < MAX_FEATHERS; i++) {
      const f = this.feathers[i];
      if (!f.active) {
        f.active = true;
        f.x = x;
        f.y = y;
        f.vx = vx;
        f.vy = vy;
        f.angle = angle;
        f.vAngle = (Math.random() - 0.5) * 4.4;
        f.length = length;
        f.width = length * 0.28;
        f.flutterPhase = Math.random() * Math.PI * 2;
        f.flutterFreq = 6 + Math.random() * 6;
        f.age = 0;
        f.life = life;
        f.alpha = 0.72 + Math.random() * 0.25;
        return;
      }
    }
  }

  private spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    life: number
  ): void {
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) {
        s.active = true;
        s.x = x;
        s.y = y;
        s.vx = vx;
        s.vy = vy;
        s.size = size;
        s.age = 0;
        s.life = life;
        return;
      }
    }
  }
}
