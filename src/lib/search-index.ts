import { getCollection } from 'astro:content';
import { byDateDesc, formatDate, getPostPath } from './posts';
import type { SearchEntry } from './site-types';

/**
 * Collects all `blog` and `note` entries at build time, sorts them newest-first,
 * and maps them to lightweight SearchEntry records for the Dynamic Island drawer.
 */
export async function getSearchIndex(): Promise<SearchEntry[]> {
  const [blogEntries, noteEntries] = await Promise.all([
    getCollection('blog'),
    getCollection('note'),
  ]);

  return [...blogEntries, ...noteEntries]
    .sort(byDateDesc)
    .map((entry) => ({
      title: entry.data.title,
      description: entry.data.description,
      href: getPostPath(entry.id, entry.collection),
      collection: entry.collection,
      date: formatDate(entry.data.pubDate),
    }));
}
