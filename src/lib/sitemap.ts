import {
  normalizeGenuineLastmod,
  resolvePublicRouteEntries,
  type PublicRouteDiscovery,
  type PublicRouteEntry,
} from './public-urls';
import { DEFAULT_CANONICAL_ORIGIN, normalizePublicHtmlPath } from './seo-routing';

export interface SitemapOptions {
  readonly canonicalOrigin?: string;
  readonly discoverRoutes?: PublicRouteDiscovery;
  readonly cacheControl?: string;
}

const DEFAULT_SITEMAP_CACHE_CONTROL = 'public, max-age=300';

/** Escapes XML text content safely. */
export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Renders an XML sitemap containing only <loc> and optional genuine <lastmod> entries. */
export function renderSitemapXml(
  entries: readonly PublicRouteEntry[],
  canonicalOrigin: string = DEFAULT_CANONICAL_ORIGIN
): string {
  const origin = canonicalOrigin.replace(/\/+$/, '');
  const urlBlocks = entries.map((entry) => {
    const path = normalizePublicHtmlPath(entry.path);
    const loc = escapeXml(`${origin}${path}`);
    const lastmod = normalizeGenuineLastmod(entry.lastmod);
    if (lastmod) {
      return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n  </url>`;
    }
    return `  <url>\n    <loc>${loc}</loc>\n  </url>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlBlocks,
    '</urlset>',
    '',
  ].join('\n');
}

/** Queries D1 / content contract and builds the HTTP response for /sitemap.xml. */
export async function createSitemapResponse(
  db: D1Database,
  options: SitemapOptions = {}
): Promise<Response> {
  const entries = await resolvePublicRouteEntries(db, options.discoverRoutes);
  const xml = renderSitemapXml(entries, options.canonicalOrigin ?? DEFAULT_CANONICAL_ORIGIN);
  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': options.cacheControl ?? DEFAULT_SITEMAP_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
