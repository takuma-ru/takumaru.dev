export type Locale = 'en' | 'ja';

export interface CanonicalRedirectOptions {
  /** Canonical HTTPS origin for production (default: https://takumaru.dev). */
  readonly canonicalOrigin?: string;
  /** Production hostnames that canonicalize to canonicalOrigin (default: takumaru.dev, www.takumaru.dev). */
  readonly productionHosts?: readonly string[];
}

export interface AlternateLink {
  readonly hreflang: 'en' | 'ja' | 'x-default';
  readonly href: string;
}

export interface CanonicalLinks {
  readonly canonical: string;
  readonly alternates: readonly AlternateLink[];
}

export const DEFAULT_CANONICAL_ORIGIN = 'https://takumaru.dev';
export const DEFAULT_PRODUCTION_HOSTS: readonly string[] = ['takumaru.dev', 'www.takumaru.dev'];

const EXCLUDED_EXACT_PATHS = new Set([
  '/vt-gate.css',
  '/robots.txt',
  '/sitemap.xml',
  '/.well-known/atproto-did',
]);
const STATIC_ASSET_PREFIXES = ['/thumbnails/', '/fonts/', '/og/', '/media/'] as const;
const STATIC_ASSET_EXT_RE =
  /\.(?:css|js|mjs|map|webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|txt|xml|json|webmanifest)$/i;

/** Returns true when hostname refers to a local development host. */
export function isLocalDevHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local')
  );
}

/**
 * Returns true for static assets, /vt-gate.css, /robots.txt, /sitemap.xml, and /.well-known/atproto-did
 * so page path normalization never rewrites non-HTML, crawl-control, or verification resources.
 */
export function isExcludedFromPageNormalization(pathname: string): boolean {
  const collapsed = pathname.replace(/\/{2,}/g, '/');
  const trimmedTrailing = collapsed === '/' ? '/' : collapsed.replace(/\/+$/, '') || '/';

  if (EXCLUDED_EXACT_PATHS.has(collapsed) || EXCLUDED_EXACT_PATHS.has(trimmedTrailing)) {
    return true;
  }

  for (const prefix of STATIC_ASSET_PREFIXES) {
    if (collapsed.startsWith(prefix)) {
      return true;
    }
  }

  // Only treat extension-bearing paths outside content item routes (/works/:slug, /notes/:slug) as static files,
  // unless they match the exact root-level asset/control filenames checked above.
  const isContentDetailRoute = /^\/(?:ja\/)?(?:works|notes)\/[^/]+\/?$/.test(collapsed);
  if (!isContentDetailRoute && STATIC_ASSET_EXT_RE.test(trimmedTrailing)) {
    return true;
  }

  return false;
}

/** Normalizes a public HTML pathname by collapsing repeated slashes and removing trailing slashes (except '/'). */
export function normalizePublicHtmlPath(pathname: string): string {
  const withLeadingSlash = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const collapsed = withLeadingSlash.replace(/\/{2,}/g, '/');
  if (collapsed === '/') {
    return '/';
  }
  return collapsed.replace(/\/+$/, '') || '/';
}

/** Infers the client-facing scheme, honoring Cloudflare proxy headers to avoid Flexible SSL redirect loops. */
export function getEffectiveScheme(requestUrl: URL, headers: Headers): string {
  const cfVisitor = headers.get('cf-visitor');
  if (cfVisitor) {
    try {
      const parsed = JSON.parse(cfVisitor) as { scheme?: unknown };
      if (parsed.scheme === 'https' || parsed.scheme === 'http') {
        return parsed.scheme;
      }
    } catch {
      // Ignore malformed CF-Visitor header and fall back to request URL / X-Forwarded-Proto.
    }
  }

  const forwardedProto = headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https' || forwardedProto === 'http') {
    return forwardedProto;
  }

  return requestUrl.protocol.replace(/:$/, '').toLowerCase();
}

/**
 * Resolves a single-hop canonical 308 redirect target URL when host, scheme,
 * or public HTML path normalization is required; returns null if already canonical.
 */
export function resolveCanonicalRedirectUrl(
  request: Request,
  options: CanonicalRedirectOptions = {}
): string | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return null;
  }

  const requestUrl = new URL(request.url);
  const canonicalOrigin = (options.canonicalOrigin ?? DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const canonicalUrl = new URL(canonicalOrigin);
  const productionHosts = new Set(
    (options.productionHosts ?? DEFAULT_PRODUCTION_HOSTS).map((host) => host.toLowerCase())
  );

  const requestHost = requestUrl.hostname.toLowerCase();
  const isLocal = isLocalDevHostname(requestHost);
  const isRecognizedProdHost = !isLocal && productionHosts.has(requestHost);

  const effectiveScheme = getEffectiveScheme(requestUrl, request.headers);
  const needsProdOriginRedirect =
    isRecognizedProdHost &&
    (requestHost !== canonicalUrl.hostname.toLowerCase() ||
      effectiveScheme !== canonicalUrl.protocol.replace(/:$/, '').toLowerCase());

  const originalPath = requestUrl.pathname;
  const normalizedPath = isExcludedFromPageNormalization(originalPath)
    ? originalPath
    : normalizePublicHtmlPath(originalPath);
  const needsPathRedirect = normalizedPath !== originalPath;

  if (!needsProdOriginRedirect && !needsPathRedirect) {
    return null;
  }

  const targetOrigin = isRecognizedProdHost ? canonicalUrl.origin : requestUrl.origin;
  return `${targetOrigin}${normalizedPath}${requestUrl.search}`;
}

/** Builds self-canonical and reciprocal en/ja/x-default link descriptors for a route. */
export function buildCanonicalAndAlternateLinks(params: {
  readonly currentPath: string;
  readonly locale: Locale;
  readonly equivalentPaths?: Readonly<Partial<Record<Locale, string>>>;
  readonly canonicalOrigin?: string;
}): CanonicalLinks {
  const origin = (params.canonicalOrigin ?? DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const normalizedCurrent = normalizePublicHtmlPath(params.currentPath);
  const canonical = `${origin}${normalizedCurrent}`;

  const enPath = params.equivalentPaths?.en ? normalizePublicHtmlPath(params.equivalentPaths.en) : undefined;
  const jaPath = params.equivalentPaths?.ja ? normalizePublicHtmlPath(params.equivalentPaths.ja) : undefined;

  if (enPath && jaPath) {
    const enHref = `${origin}${enPath}`;
    const jaHref = `${origin}${jaPath}`;
    return {
      canonical,
      alternates: [
        { hreflang: 'en', href: enHref },
        { hreflang: 'ja', href: jaHref },
        { hreflang: 'x-default', href: enHref },
      ],
    };
  }

  return {
    canonical,
    alternates: [],
  };
}
