export type ThemeMode = 'day' | 'night';

export interface SearchEntry {
  title: string;
  description: string;
  href: string;
  collection: 'blog' | 'note';
  date: string;
}

export interface HeadingItem {
  depth: number;
  slug: string;
  text: string;
}

export interface PageContextPayload {
  pathname: string;
  isArticle: boolean;
  articleTitle?: string;
  backHref?: string;
  backLabel?: string;
  headings: HeadingItem[];
}

export const STORAGE_KEYS = {
  THEME: 'gongma-theme',
  ENTRANCE_SEEN: 'gongma-entrance-seen',
} as const;

export const GONGMA_EVENTS = {
  REPLAY_ENTRANCE: 'gongma:replay-entrance',
  ENTRANCE_COMPLETE: 'gongma:entrance-complete',
  THEME_CHANGE: 'gongma:theme-change',
} as const;
