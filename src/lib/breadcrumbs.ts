import { LOCALE_BUNDLES, type Locale } from '../data/portfolio';

export interface BreadcrumbItem {
  readonly name: string;
  readonly path?: string | null;
  readonly lang?: Locale;
}

function normalizePathSegments(canonicalPath: string): {
  readonly normalizedPath: string;
  readonly segments: readonly string[];
} {
  const withoutQueryOrHash = canonicalPath.split(/[?#]/, 1)[0] ?? '';
  const withLeadingSlash = withoutQueryOrHash.startsWith('/')
    ? withoutQueryOrHash
    : `/${withoutQueryOrHash}`;
  const normalizedPath =
    withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, '') || '/' : '/';
  const segments = normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/');
  if (segments.some((segment) => segment.length === 0)) {
    throw new Error(`Invalid canonical breadcrumb path: ${canonicalPath}`);
  }
  return { normalizedPath, segments };
}

/**
 * Derives footer and JSON-LD breadcrumbs from a canonical route path so visual
 * hierarchy and schema stay aligned across locales and detail/topic routes.
 */
export function buildPathBreadcrumbs(
  canonicalPath: string,
  leafLabel: string
): readonly BreadcrumbItem[] {
  const { normalizedPath, segments } = normalizePathSegments(canonicalPath);
  const hasJaPrefix = segments[0] === 'ja';
  const locale: Locale = hasJaPrefix ? 'ja' : 'en';
  const enBundle = LOCALE_BUNDLES.en;
  const bundle = LOCALE_BUNDLES[locale];

  const items: BreadcrumbItem[] = [
    {
      name: enBundle.homeBreadcrumbLabel,
      path: enBundle.homePath,
      ...(hasJaPrefix ? { lang: 'en' as const } : {}),
    },
  ];

  if (hasJaPrefix) {
    items.push({
      name: bundle.currentLanguageName,
      path: bundle.homePath,
    });
  }

  const routeSegments = hasJaPrefix ? segments.slice(1) : segments;
  if (routeSegments.length === 0) {
    return items;
  }

  let prefix = '';
  for (let i = 0; i < routeSegments.length; i += 1) {
    const segment = routeSegments[i];
    const isLeaf = i === routeSegments.length - 1;

    if (isLeaf) {
      if (
        !(prefix === '' && (segment === 'works' || segment === 'notes' || segment === 'about' || segment === 'activity')) &&
        prefix !== 'works' &&
        prefix !== 'notes' &&
        prefix !== 'notes/topics'
      ) {
        throw new Error(`Unsupported breadcrumb leaf path: ${canonicalPath}`);
      }
      items.push({
        name: leafLabel,
        path: normalizedPath,
      });
      break;
    }

    prefix = prefix ? `${prefix}/${segment}` : segment;
    if (prefix === 'works') {
      items.push({
        name: bundle.workBreadcrumbLabel,
        path: bundle.worksBasePath,
      });
    } else if (prefix === 'notes') {
      items.push({
        name: bundle.notesBreadcrumbLabel,
        path: bundle.notesBasePath,
      });
    } else if (prefix === 'notes/topics') {
      items.push({
        name: bundle.topicsBreadcrumbLabel,
        path: null,
      });
    } else {
      throw new Error(`Unsupported breadcrumb intermediate segment "${prefix}" in ${canonicalPath}`);
    }
  }

  return items;
}
