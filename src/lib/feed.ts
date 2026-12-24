import type { Locale } from '../data/portfolio';
import { getNotesIndex } from './content';
import { SITE_ORIGIN } from './seo';
import { escapeXml } from './sitemap';

function xml(value: string): string {
  return escapeXml(value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ''));
}

function timestamp(value: string | null): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export async function createFeedResponse(db: D1Database, locale: Locale): Promise<Response> {
  const { notes } = await getNotesIndex(db, locale);
  const feedUrl = `${SITE_ORIGIN}${locale === 'ja' ? '/ja' : ''}/feed.xml`;
  const notesUrl = `${SITE_ORIGIN}${locale === 'ja' ? '/ja' : ''}/notes`;
  const entries = notes.map((note) => {
    const url = `${notesUrl}/${encodeURIComponent(note.slug)}`;
    const published = timestamp(note.dateTime) ?? '1970-01-01T00:00:00.000Z';
    const updated = timestamp(note.updatedAt) ?? published;
    return { url, published, updated, title: note.title, summary: note.summary };
  });
  const updated = entries.reduce((latest, entry) => entry.updated > latest ? entry.updated : latest, '1970-01-01T00:00:00.000Z');
  const body = [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${locale}">`,
    `  <id>${xml(feedUrl)}</id>`,
    `  <title>${locale === 'ja' ? 'takuma-ru のノート' : 'takuma-ru Notes'}</title>`,
    `  <link rel="self" href="${xml(feedUrl)}" />`,
    `  <link href="${xml(notesUrl)}" />`,
    `  <updated>${updated}</updated>`,
    '  <author><name>takuma-ru</name></author>',
    ...entries.map((entry) => `  <entry><id>${xml(entry.url)}</id><title>${xml(entry.title)}</title><link href="${xml(entry.url)}" /><published>${entry.published}</published><updated>${entry.updated}</updated><summary type="text">${xml(entry.summary)}</summary></entry>`),
    '</feed>', '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
}
