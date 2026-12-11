import * as contentModule from './content';
import { sanitizeRichHtml } from './html';
import { isExcludedFromPageNormalization, normalizePublicHtmlPath } from './seo-routing';

export interface PublicRouteEntry {
  readonly path: string;
  readonly lastmod?: string;
}

export type PublicRouteDiscovery = (db: D1Database) => Promise<readonly PublicRouteEntry[]>;

interface ContentCrawlContract {
  readonly getPublicRouteEntries?: PublicRouteDiscovery;
}

interface WorkSitemapRow {
  slug: string;
  body_html: string | null;
  updated_at: string | null;
}

interface NoteSitemapRow {
  slug: string;
  body_html: string | null;
  updated_at: string | null;
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SQLITE_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validates and normalizes a genuine D1/content modification timestamp into W3C Datetime format.
 * Returns undefined when no valid timestamp exists; never fabricates a current timestamp.
 */
export function normalizeGenuineLastmod(raw: string | null | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  const dateOnlyMatch = DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    return isValidCalendarDate(year, month, day) ? trimmed : undefined;
  }

  const sqliteMatch = SQLITE_TIMESTAMP_RE.exec(trimmed);
  if (sqliteMatch) {
    const [, y, m, d, hh, mm, ss] = sqliteMatch;
    if (!isValidCalendarDate(Number(y), Number(m), Number(d))) {
      return undefined;
    }
    const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}Z`;
    return Number.isNaN(Date.parse(iso)) ? undefined : iso;
  }

  const isoMatch = ISO_DATETIME_RE.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return undefined;
    }
    const parsed = Date.parse(trimmed);
    if (Number.isNaN(parsed)) {
      return undefined;
    }
    return new Date(parsed).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  return undefined;
}

/**
 * Fallback D1 discovery used only when src/lib/content.ts has not yet exported getPublicRouteEntries.
 * Discovers published works and notes with non-empty sanitized bodies plus '/'.
 */
export async function discoverFallbackRouteEntries(db: D1Database): Promise<PublicRouteEntry[]> {
  const entries: PublicRouteEntry[] = [{ path: '/' }];

  const [worksResult, notesResult] = await db.batch([
    db.prepare(
      'SELECT slug, body_html, updated_at FROM works WHERE published = 1 ORDER BY sort_order ASC, id ASC'
    ),
    db.prepare(
      'SELECT slug, body_html, updated_at FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC'
    ),
  ]);

  for (const row of (worksResult.results ?? []) as WorkSitemapRow[]) {
    if (!row.slug || sanitizeRichHtml(row.body_html).length === 0) {
      continue;
    }
    const lastmod = normalizeGenuineLastmod(row.updated_at);
    entries.push({
      path: `/works/${encodeURIComponent(row.slug)}`,
      ...(lastmod ? { lastmod } : {}),
    });
  }

  for (const row of (notesResult.results ?? []) as NoteSitemapRow[]) {
    if (!row.slug || sanitizeRichHtml(row.body_html).length === 0) {
      continue;
    }
    const lastmod = normalizeGenuineLastmod(row.updated_at);
    entries.push({
      path: `/notes/${encodeURIComponent(row.slug)}`,
      ...(lastmod ? { lastmod } : {}),
    });
  }

  return entries;
}

/** Normalizes, filters, and deduplicates discovered public route entries. */
export function sanitizePublicRouteEntries(entries: readonly PublicRouteEntry[]): PublicRouteEntry[] {
  const seen = new Set<string>();
  const sanitized: PublicRouteEntry[] = [];

  for (const entry of entries) {
    if (!entry.path || typeof entry.path !== 'string') {
      continue;
    }
    const trimmed = entry.path.trim();
    if (!trimmed.startsWith('/')) {
      continue;
    }
    const normalizedPath = normalizePublicHtmlPath(trimmed);
    if (isExcludedFromPageNormalization(normalizedPath) || seen.has(normalizedPath)) {
      continue;
    }
    seen.add(normalizedPath);
    const lastmod = normalizeGenuineLastmod(entry.lastmod);
    sanitized.push({
      path: normalizedPath,
      ...(lastmod ? { lastmod } : {}),
    });
  }

  return sanitized;
}

/**
 * Resolves public route entries via the injected override, the content-lane contract
 * (src/lib/content.ts#getPublicRouteEntries), or the baseline D1 fallback.
 */
export async function resolvePublicRouteEntries(
  db: D1Database,
  customDiscover?: PublicRouteDiscovery
): Promise<PublicRouteEntry[]> {
  const contract = contentModule as ContentCrawlContract;
  const discover =
    customDiscover ??
    (typeof contract.getPublicRouteEntries === 'function'
      ? contract.getPublicRouteEntries
      : discoverFallbackRouteEntries);

  const rawEntries = await discover(db);
  return sanitizePublicRouteEntries(rawEntries);
}
