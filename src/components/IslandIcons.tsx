import type { ReactElement } from 'react';

interface IconProps {
  className?: string;
}

/**
 * Custom Bow + Pegasus-Wing emblem for "弓马录" (Gongma-lu).
 * Uses `currentColor` for the taut recurve bow and swept black-wing feathers so
 * the mark automatically inverts between Xuan-paper Day and Obsidian Night,
 * accented by a single vermilion glint (`--ink-crimson`) at the arrow nock.
 */
export function BowPegasusEmblem({ className = 'w-5 h-5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Curved reflex bow limb */}
      <path
        d="M11.5 3.5C6.2 6.8 4.4 10.6 4.4 14C4.4 17.4 6.2 21.2 11.5 24.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Taut bowstring */}
      <path
        d="M11.5 4.2L11.5 23.8"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.45"
      />
      {/* Swept three-feather Pegasus wing crest */}
      <path
        d="M12.5 14C15.8 11.2 19.6 8.2 24.2 6.4C22.2 10.1 19.6 12.1 16.4 13.4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13.6 15.2C17.2 13.8 20.6 12.2 24.6 11.4C22.1 14.3 19.4 15.7 16.2 16.5"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.88"
      />
      <path
        d="M14.2 17.5C17.1 17 19.8 16.4 22.6 16.4C20.5 18.4 18.1 19.4 15.4 19.8"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.68"
      />
      {/* Sharp crimson glint dot at the arrow nock / pegasus eye */}
      <circle cx="11.5" cy="14" r="2.1" fill="var(--ink-crimson)" />
    </svg>
  );
}

/** Sun (Day / 宣纸白昼) and Crescent Moon (Night / 玄墨黑夜) indicator. */
export function ThemeToggleIcon({
  isNight,
  className = 'w-4 h-4',
}: IconProps & { isNight: boolean }): ReactElement {
  if (isNight) {
    return (
      <svg
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M10 2.5V4.4M10 15.6V17.5M2.5 10H4.4M15.6 10H17.5M4.7 4.7L6.05 6.05M13.95 13.95L15.3 15.3M15.3 4.7L13.95 6.05M6.05 13.95L4.7 15.3"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M15.8 11.9A6.4 6.4 0 0 1 8.1 4.2a6.4 6.4 0 1 0 7.7 7.7Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SearchIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M13.2 13.2L17 17"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ArrowLeftIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16 10H4.5M4.5 10L9.2 5.3M4.5 10L9.2 14.7"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArrowUpIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M10 16V4.5M10 4.5L5.3 9.2M10 4.5L14.7 9.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Razor-sharp vermilion arrowhead leading the article reading progress line. */
export function ArrowheadTip({ className = 'w-2.5 h-2.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 12 10"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M1 1.2L11 5L1 8.8L3.2 5L1 1.2Z" fill="var(--ink-crimson)" />
    </svg>
  );
}

export function ReplayIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4.5 9.5A5.5 5.5 0 1 1 6.2 13.8"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <path
        d="M4.5 5.2V9.6H8.9"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MenuIcon({ className = 'w-4 h-4' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M3.5 6.5H16.5M3.5 10H13.5M3.5 13.5H16.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CloseIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M5 5L15 15M15 5L5 15"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ContrastIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 3.5A6.5 6.5 0 0 1 10 16.5V3.5Z" fill="currentColor" />
    </svg>
  );
}

export function TocListIcon({ className = 'w-3.5 h-3.5' }: IconProps): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 5.5H16M4 10H13M7 14.5H16"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
