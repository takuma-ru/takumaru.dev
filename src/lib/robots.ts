import { DEFAULT_CANONICAL_ORIGIN } from './seo-routing';

export interface RobotsOptions {
  readonly canonicalOrigin?: string;
  readonly cacheControl?: string;
}

const DEFAULT_ROBOTS_CACHE_CONTROL = 'public, max-age=300';

/**
 * Generates origin robots.txt directives without Disallow or conflicting Content-Signal lines,
 * allowing Cloudflare Managed robots.txt / edge signals to prepend cleanly.
 */
export function renderRobotsTxt(canonicalOrigin: string = DEFAULT_CANONICAL_ORIGIN): string {
  const origin = canonicalOrigin.replace(/\/+$/, '');
  return ['User-agent: *', 'Allow: /', '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

/** Builds the HTTP response for /robots.txt. */
export function createRobotsResponse(options: RobotsOptions = {}): Response {
  const body = renderRobotsTxt(options.canonicalOrigin ?? DEFAULT_CANONICAL_ORIGIN);
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': options.cacheControl ?? DEFAULT_ROBOTS_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
