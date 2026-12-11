import type { Hono, MiddlewareHandler } from 'hono';
import {
  discoverFallbackRouteEntries,
  normalizeGenuineLastmod,
  resolvePublicRouteEntries,
  sanitizePublicRouteEntries,
  type PublicRouteDiscovery,
  type PublicRouteEntry,
} from './public-urls';
import { createRobotsResponse, renderRobotsTxt, type RobotsOptions } from './robots';
import {
  buildCanonicalAndAlternateLinks,
  DEFAULT_CANONICAL_ORIGIN,
  DEFAULT_PRODUCTION_HOSTS,
  isExcludedFromPageNormalization,
  isLocalDevHostname,
  normalizePublicHtmlPath,
  resolveCanonicalRedirectUrl,
  type AlternateLink,
  type CanonicalLinks,
  type CanonicalRedirectOptions,
  type Locale,
} from './seo-routing';
import { createSitemapResponse, renderSitemapXml, type SitemapOptions } from './sitemap';

export interface CrawlRoutesOptions
  extends CanonicalRedirectOptions,
    SitemapOptions,
    RobotsOptions {}

/**
 * Hono middleware that enforces single-hop 308 canonical redirects (production apex HTTPS
 * and trailing-slash/duplicate-slash normalization for public HTML routes) and marks
 * genuine 404 responses with Cache-Control: no-store.
 */
export function createCanonicalRedirectMiddleware(
  options: CanonicalRedirectOptions = {}
): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const redirectTarget = resolveCanonicalRedirectUrl(c.req.raw, options);
    if (redirectTarget) {
      return c.redirect(redirectTarget, 308);
    }

    await next();

    if (c.res.status === 404 && !c.res.headers.has('Cache-Control')) {
      try {
        c.res.headers.set('Cache-Control', 'no-store');
      } catch {
        const headers = new Headers(c.res.headers);
        headers.set('Cache-Control', 'no-store');
        c.res = new Response(c.res.body, {
          status: c.res.status,
          statusText: c.res.statusText,
          headers,
        });
      }
    }
  };
}

/**
 * Installs canonical redirect middleware plus dynamic /robots.txt and /sitemap.xml routes.
 * Call after the JSX renderer middleware and before public content routes.
 */
export function registerCrawlRoutes(
  app: Hono<{ Bindings: Env }>,
  options: CrawlRoutesOptions = {}
): void {
  app.use('*', createCanonicalRedirectMiddleware(options));
  app.get('/robots.txt', () => createRobotsResponse(options));
  app.get('/sitemap.xml', (c) => createSitemapResponse(c.env.DB, options));
}

export {
  buildCanonicalAndAlternateLinks,
  createRobotsResponse,
  createSitemapResponse,
  DEFAULT_CANONICAL_ORIGIN,
  DEFAULT_PRODUCTION_HOSTS,
  discoverFallbackRouteEntries,
  isExcludedFromPageNormalization,
  isLocalDevHostname,
  normalizeGenuineLastmod,
  normalizePublicHtmlPath,
  renderRobotsTxt,
  renderSitemapXml,
  resolveCanonicalRedirectUrl,
  resolvePublicRouteEntries,
  sanitizePublicRouteEntries,
};

export type {
  AlternateLink,
  CanonicalLinks,
  CanonicalRedirectOptions,
  Locale,
  PublicRouteDiscovery,
  PublicRouteEntry,
  RobotsOptions,
  SitemapOptions,
};
