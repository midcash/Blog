import type React from 'react';
import {
  MotionConfig,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react';

/**
 * First-principles note on pointer parallax performance:
 * Storing pointer coordinates in `MotionValue` instances (instead of React `useState`)
 * lets `motion` push spring-interpolated `transform: translate3d(...)` updates directly
 * to the GPU compositor layer on each animation frame—completely bypassing React's
 * render and reconciliation cycle for fluid 120fps responsiveness.
 */
const SPRING_CONFIG = {
  stiffness: 140,
  damping: 24,
  mass: 0.65,
} as const;

export default function PegasusHeroArt(): React.ReactElement {
  // Normalized pointer coordinates in [-1, 1] relative to the artwork frame
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  // Critically damped springs prevent jitter and produce tactile ink-brush inertia
  const smoothX = useSpring(pointerX, SPRING_CONFIG);
  const smoothY = useSpring(pointerY, SPRING_CONFIG);

  // Layer 1 (deep backdrop): subtle opposing chessboard & compass drift
  const backX = useTransform(smoothX, [-1, 1], [6, -6]);
  const backY = useTransform(smoothY, [-1, 1], [5, -5]);

  // Layer 2 (midground): curved black-winged pegasus crest & reflex bow
  const midX = useTransform(smoothX, [-1, 1], [-10, 10]);
  const midY = useTransform(smoothY, [-1, 1], [-7, 7]);

  // Layer 3 (foreground): tapered ink arrows, drifting feathers & crimson glint
  const frontX = useTransform(smoothX, [-1, 1], [-17, 17]);
  const frontY = useTransform(smoothY, [-1, 1], [-12, 12]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;

    pointerX.set(Math.max(-1, Math.min(1, nx)));
    pointerY.set(Math.max(-1, Math.min(1, ny)));
  };

  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative mx-auto aspect-[4/3] w-full max-w-[420px] select-none overflow-hidden text-[var(--ink-text)]"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 420 320"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full overflow-visible"
        >
          <defs>
            {/* Soft radial vignette mask so the angled chessboard dissolves into paper/ink */}
            <radialGradient id="pegasus-chess-fade" cx="54%" cy="48%" r="48%">
              <stop offset="0%" stopColor="white" stopOpacity="1" />
              <stop offset="68%" stopColor="white" stopOpacity="0.5" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <mask id="pegasus-chess-mask">
              <rect width="420" height="320" fill="url(#pegasus-chess-fade)" />
            </mask>

            {/* Tapered ink-wash gradient using currentColor for automatic day/night inversion */}
            <linearGradient
              id="pegasus-ink-sweep"
              x1="74"
              y1="258"
              x2="348"
              y2="52"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.12" />
              <stop offset="45%" stopColor="currentColor" stopOpacity="0.82" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.96" />
            </linearGradient>

            <linearGradient
              id="pegasus-ribbon"
              x1="60"
              y1="210"
              x2="335"
              y2="92"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
              <stop offset="32%" stopColor="currentColor" stopOpacity="0.34" />
              <stop offset="72%" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* LAYER 1: Angled monochrome chessboard plane & knight-compass arc */}
          <motion.g style={{ x: backX, y: backY }}>
            <g mask="url(#pegasus-chess-mask)">
              <g transform="translate(215 156) rotate(-26)">
                {/* Monochrome diagonal diamond checkerboard */}
                {[-3, -2, -1, 0, 1, 2, 3].map((row) =>
                  [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((col) =>
                    (row + col) % 2 === 0 ? (
                      <rect
                        key={`${row}-${col}`}
                        x={col * 28}
                        y={row * 28}
                        width={28}
                        height={28}
                        style={{ fill: 'var(--chess-dark)' }}
                      />
                    ) : null
                  )
                )}
                {/* Crisp architectural hairlines across the board */}
                <path
                  d="M-120 0 H120 M0 -96 V96"
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeWidth="0.75"
                  strokeDasharray="3 5"
                />
              </g>
            </g>

            {/* Minimalist ink-wash zenith arc & calibration ticks */}
            <circle
              cx="216"
              cy="158"
              r="116"
              stroke="currentColor"
              strokeOpacity="0.11"
              strokeWidth="0.9"
              strokeDasharray="240 42 54 36"
            />
            <circle
              cx="216"
              cy="158"
              r="92"
              stroke="currentColor"
              strokeOpacity="0.07"
              strokeWidth="0.75"
            />
            <path
              d="M326 116 L336 112 M100 198 L109 194 M254 44 L257 35"
              stroke="currentColor"
              strokeOpacity="0.24"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </motion.g>

          {/* LAYER 2: Pegasus black-wing crest, calligraphic ink ribbon & taut reflex bow */}
          <motion.g style={{ x: midX, y: midY }}>
            {/* Swirling calligraphic ink-wash ribbon (飞白墨带) */}
            <path
              d="M52 222 C112 244, 178 214, 214 156 C248 102, 294 82, 362 88"
              stroke="url(#pegasus-ribbon)"
              strokeWidth="18"
              strokeLinecap="round"
            />
            <path
              d="M66 232 C136 248, 188 212, 224 156 C256 108, 302 90, 354 96"
              stroke="currentColor"
              strokeOpacity="0.22"
              strokeWidth="1.2"
              strokeLinecap="round"
            />

            {/* Swept-back Pegasus Wing Crest — razor-cut ink feathers with negative-space slits */}
            <g>
              {/* Primary outer wing pinion */}
              <path
                d="M174 168 C154 128, 120 96, 62 78 C98 104, 120 132, 134 166 C144 166, 158 168, 174 168 Z"
                fill="currentColor"
                fillOpacity="0.92"
              />
              {/* Second swept pinion */}
              <path
                d="M192 152 C176 112, 148 76, 94 52 C128 84, 150 116, 162 150 C172 150, 182 151, 192 152 Z"
                fill="currentColor"
                fillOpacity="0.8"
              />
              {/* Upper crest feather */}
              <path
                d="M210 136 C200 100, 180 68, 136 42 C164 72, 180 102, 188 134 Z"
                fill="currentColor"
                fillOpacity="0.58"
              />
              {/* Lower wing coverts */}
              <path
                d="M156 184 C128 166, 94 154, 48 152 C86 168, 114 182, 134 198 C142 193, 149 188, 156 184 Z"
                fill="currentColor"
                fillOpacity="0.68"
              />
              <path
                d="M144 202 C118 194, 92 192, 64 198 C94 205, 114 212, 130 220 Z"
                fill="currentColor"
                fillOpacity="0.4"
              />
              {/* Paper-colored razor cutout slits separating wing plumes */}
              <path
                d="M164 154 L98 92 M182 140 L124 68 M148 178 L80 158"
                style={{ stroke: 'var(--ink-bg)' }}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </g>

            {/* Taut Reflex Bow (反曲角弓) — double-curved Kazimierz silhouette */}
            <g>
              {/* Bowstring pulled back to draw vertex (160, 192) */}
              <path
                d="M206 54 L158 192 L292 252"
                stroke="currentColor"
                strokeOpacity="0.52"
                strokeWidth="1.25"
                strokeLinejoin="miter"
              />
              {/* Subtle secondary tension echo line */}
              <path
                d="M206 54 L164 188 L292 252"
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeWidth="0.75"
              />

              {/* Upper & lower recurved bow limbs rendered as tapered ink blade */}
              <path
                d="M204 52 C232 62, 248 88, 250 120 C252 146, 260 166, 278 184 C296 202, 304 226, 294 254 C290 226, 280 206, 262 188 C242 168, 232 146, 232 118 C232 92, 222 70, 204 52 Z"
                fill="url(#pegasus-ink-sweep)"
              />
              {/* Crisp inner limb highlight rib */}
              <path
                d="M210 62 C234 74, 242 98, 242 124 C242 148, 252 170, 270 188 C286 204, 294 222, 292 246"
                stroke="currentColor"
                strokeOpacity="0.9"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              {/* Bow grip wrapping near center */}
              <path
                d="M244 144 L256 156 M248 152 L260 164"
                style={{ stroke: 'var(--ink-bg)' }}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
          </motion.g>

          {/* LAYER 3: Diagonal tapered ink arrows, floating feathers & surgical crimson glint */}
          <motion.g style={{ x: frontX, y: frontY }}>
            {/* Ghost trajectory ink-arrows echoing arrow volley */}
            <path
              d="M112 248 L298 118"
              stroke="currentColor"
              strokeOpacity="0.18"
              strokeWidth="1"
              strokeDasharray="6 6"
            />
            <path
              d="M196 244 L344 140"
              stroke="currentColor"
              strokeOpacity="0.28"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <polygon
              points="350,136 338,139 343,146"
              fill="currentColor"
              fillOpacity="0.45"
            />

            {/* Primary nocked arrow shaft — tapered from draw vertex through bow grip */}
            <path
              d="M148 198 L346 72"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            {/* Arrow fletching (black pegasus feather vanes at tail) */}
            <path
              d="M158 192 L134 190 L146 200 L142 214 L162 196 Z"
              fill="currentColor"
              fillOpacity="0.92"
            />
            <path
              d="M172 183 L152 181 L162 189 L159 200 L176 186 Z"
              fill="currentColor"
              fillOpacity="0.56"
            />

            {/* ONE razor-sharp crimson arrowhead glint (Arknights Platinum focal accent) */}
            <polygon
              points="364,60 338,67 346,72 347,81"
              style={{ fill: 'var(--ink-crimson)' }}
            />
            {/* Minimalist four-point crimson spark at the arrowhead tip */}
            <path
              d="M366 58 L374 53 M363 54 L365 47 M369 62 L376 64"
              style={{ stroke: 'var(--ink-crimson)' }}
              strokeWidth="1.35"
              strokeLinecap="round"
            />

            {/* Drifting black ink feathers & droplets */}
            <path
              d="M108 118 C118 112, 128 111, 136 115 C126 118, 118 122, 108 118 Z"
              fill="currentColor"
              fillOpacity="0.6"
            />
            <path
              d="M286 226 C298 220, 310 220, 318 225 C307 228, 297 232, 286 226 Z"
              fill="currentColor"
              fillOpacity="0.45"
            />
            <path
              d="M312 108 C320 103, 329 102, 336 105 C327 108, 320 111, 312 108 Z"
              fill="currentColor"
              fillOpacity="0.5"
            />
            <circle cx="326" cy="90" r="1.8" fill="currentColor" fillOpacity="0.45" />
            <circle cx="122" cy="218" r="2.2" fill="currentColor" fillOpacity="0.32" />
            <circle cx="192" cy="84" r="1.5" fill="currentColor" fillOpacity="0.36" />
          </motion.g>
        </svg>

        {/* Discreet corner registration mark */}
        <div
          className="pointer-events-none absolute right-2 bottom-1 flex items-center gap-1.5 font-mono text-[10px] tracking-[0.22em] text-[var(--ink-muted)] opacity-60"
        >
          <span
            className="inline-block h-1.5 w-1.5 rotate-45"
            style={{ backgroundColor: 'var(--ink-crimson)' }}
          />
          <span>天马破矢 · FIG.01</span>
        </div>
      </div>
    </MotionConfig>
  );
}
