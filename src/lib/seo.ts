import { FOOTER_COPY, LOCALE_BUNDLES, SKILLS_COPY } from '../data/portfolio';
import type { BreadcrumbItem } from './breadcrumbs';

export type { BreadcrumbItem };

export type Locale = 'en' | 'ja';
export type PageType = 'home' | 'about' | 'activity' | 'work' | 'works' | 'note' | 'notes' | 'topic' | 'not_found';

export interface AlternatePaths {
  readonly en?: string;
  readonly ja?: string;
  readonly xDefault?: string;
}

export interface SeoRenderProps {
  readonly lang?: Locale;
  readonly documentTitle?: string;
  readonly title?: string;
  readonly description?: string;
  readonly preloadImage?: string | null;
  readonly canonicalPath?: string | null;
  readonly alternates?: AlternatePaths | null;
  readonly robots?: string | null;
  readonly pageType?: PageType;
  readonly breadcrumbs?: readonly BreadcrumbItem[] | null;
  readonly imagePath?: string | null;
  readonly imageAlt?: string | null;
  readonly imageWidth?: number | null;
  readonly imageHeight?: number | null;
  readonly publishedTime?: string | null;
  readonly modifiedTime?: string | null;
  readonly sameAs?: readonly string[] | null;
  readonly headline?: string | null;
  readonly discipline?: string | null;
  readonly articleSection?: string | null;
  readonly keywords?: readonly string[] | null;
  readonly authorName?: string | null;
  readonly jobTitle?: string | null;
  readonly knowsAbout?: readonly string[] | null;
  readonly extraStyles?: readonly string[];
  readonly extraScripts?: readonly string[];
}

export interface ResolvedAlternateLink {
  readonly hreflang: 'en' | 'ja' | 'x-default';
  readonly href: string;
}

export interface ResolvedBreadcrumbItem {
  readonly name: string;
  readonly url: string;
}

export interface ResolvedSeoMetadata {
  readonly lang: Locale;
  readonly pageType: PageType;
  readonly title: string;
  readonly description: string;
  readonly robots: string | null;
  readonly canonicalPath: string | null;
  readonly canonicalUrl: string | null;
  readonly alternates: readonly ResolvedAlternateLink[];
  readonly ogType: 'website' | 'article' | null;
  readonly ogLocale: 'en_US' | 'ja_JP';
  readonly ogLocaleAlternate: 'en_US' | 'ja_JP' | null;
  readonly imageUrl: string | null;
  readonly imageAlt: string | null;
  readonly imageWidth: number | null;
  readonly imageHeight: number | null;
  readonly publishedTime: string | null;
  readonly modifiedTime: string | null;
  readonly authorUrl: string | null;
  readonly jsonLdScript: string | null;
}

export const SITE_ORIGIN = 'https://takumaru.dev';
export const SITE_NAME = 'takuma-ru';
export const PERSON_ID = `${SITE_ORIGIN}/#person`;
export const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
export const PERSON_ALTERNATE_NAMES = ['takumaru', 'たくまる'] as const;
export const SITE_ALTERNATE_NAMES = ['takumaru', 'takumaru.dev'] as const;
export const DEFAULT_IMAGE_PATH = '/thumbnails/takumaru-dev.webp';
export const DEFAULT_IMAGE_WIDTH = 960;
export const DEFAULT_IMAGE_HEIGHT = 480;
export const X_HANDLE = '@takumaru_2222';

export const MAX_TITLE_LENGTH = 70;
export const MAX_DESCRIPTION_LENGTH = 160;
export const MAX_IMAGE_ALT_LENGTH = 420;
export const MAX_HEADLINE_LENGTH = 110;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const SCHEME_PREFIX_RE = /^[a-zA-Z][a-zA-Z\d+.-]*:/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const YEAR_OR_ISO_DATE_RE = /^\d{4}(?:-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?)?$/;

const DEFAULT_SAME_AS: readonly string[] = FOOTER_COPY.profiles.map((profile) => profile.href);
const DEFAULT_KNOWS_ABOUT: readonly string[] = SKILLS_COPY.groups.flatMap((group) =>
  group.items.map((item) => item.name)
);

const LOCALE_DEFAULTS: Record<
  Locale,
  {
    readonly homePath: string;
    readonly homeLabel: string;
    readonly homeTitle: string;
    readonly homeDescription: string;
    readonly defaultImageAlt: string;
    readonly workPreviewAltSuffix: string;
    readonly notFoundTitle: string;
    readonly notFoundDescription: string;
    readonly jobTitle: string;
    readonly ogLocale: 'en_US' | 'ja_JP';
    readonly alternateOgLocale: 'en_US' | 'ja_JP';
  }
> = {
  en: {
    homePath: LOCALE_BUNDLES.en.homePath,
    homeLabel: LOCALE_BUNDLES.en.homeBreadcrumbLabel,
    homeTitle: LOCALE_BUNDLES.en.homeTitle,
    homeDescription: LOCALE_BUNDLES.en.homeMetaDescription,
    defaultImageAlt: 'Preview of takuma-ru portfolio website',
    workPreviewAltSuffix: 'preview',
    notFoundTitle: 'Not found — takuma-ru',
    notFoundDescription: 'The requested page could not be found on takumaru.dev.',
    jobTitle: LOCALE_BUNDLES.en.jobTitle,
    ogLocale: 'en_US',
    alternateOgLocale: 'ja_JP',
  },
  ja: {
    homePath: LOCALE_BUNDLES.ja.homePath,
    homeLabel: LOCALE_BUNDLES.ja.homeBreadcrumbLabel,
    homeTitle: LOCALE_BUNDLES.ja.homeTitle,
    homeDescription: LOCALE_BUNDLES.ja.homeMetaDescription,
    defaultImageAlt: 'takuma-ru ポートフォリオサイトのプレビュー',
    workPreviewAltSuffix: 'のプレビュー',
    notFoundTitle: 'ページが見つかりません — takuma-ru',
    notFoundDescription: 'お探しのページは takumaru.dev 上で見つかりませんでした。',
    jobTitle: LOCALE_BUNDLES.ja.jobTitle,
    ogLocale: 'ja_JP',
    alternateOgLocale: 'en_US',
  },
};

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function normalizeLocale(raw: unknown): Locale {
  return raw === 'ja' ? 'ja' : 'en';
}

export function normalizeText(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }
  return raw.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
}

export function truncateText(raw: string, maxLength: number): string {
  const normalized = normalizeText(raw);
  if (!normalized || maxLength <= 0) {
    return '';
  }
  const chars = Array.from(normalized);
  if (chars.length <= maxLength) {
    return normalized;
  }
  if (maxLength === 1) {
    return '…';
  }
  const budget = maxLength - 1;
  let slice = chars.slice(0, budget);
  const lastSpace = slice.lastIndexOf(' ');
  if (lastSpace >= Math.floor(budget * 0.75)) {
    slice = slice.slice(0, lastSpace);
  }
  const trimmed = slice.join('').replace(/[\s,.;:!?-]+$/u, '');
  return `${trimmed || slice.join('').trim()}…`;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[\da-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const codePoint = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : full;
    }
    if (entity.startsWith('#')) {
      const codePoint = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : full;
    }
    return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

export function extractPlainText(html: string | null | undefined): string {
  if (!html) {
    return '';
  }
  const withoutBlocks = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return normalizeText(decodeHtmlEntities(withoutBlocks));
}

export function buildMetaDescription(
  rawTextOrHtml: string | null | undefined,
  fallback = ''
): string {
  const plain = extractPlainText(rawTextOrHtml);
  if (plain) {
    return truncateText(plain, MAX_DESCRIPTION_LENGTH);
  }
  return truncateText(fallback, MAX_DESCRIPTION_LENGTH);
}

function parseRelativeOrTrustedPath(
  raw: string | null | undefined,
  stripTrailingSlash: boolean
): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.replace(CONTROL_CHARS_RE, '').trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }

  let pathnameInput: string;
  if (SCHEME_PREFIX_RE.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.origin !== SITE_ORIGIN || parsed.username || parsed.password) {
        return null;
      }
      pathnameInput = parsed.pathname;
    } catch {
      return null;
    }
  } else {
    const queryOrHashIndex = trimmed.search(/[?#]/);
    pathnameInput = queryOrHashIndex >= 0 ? trimmed.slice(0, queryOrHashIndex) : trimmed;
    if (SCHEME_PREFIX_RE.test(pathnameInput)) {
      return null;
    }
  }

  const withLeadingSlash = pathnameInput.startsWith('/') ? pathnameInput : `/${pathnameInput}`;
  if (
    withLeadingSlash.split('/').some((segment) => {
      try {
        const decoded = decodeURIComponent(segment);
        return decoded === '..' || decoded === '.';
      } catch {
        return true;
      }
    })
  ) {
    return null;
  }

  try {
    const resolved = new URL(withLeadingSlash, SITE_ORIGIN);
    if (resolved.origin !== SITE_ORIGIN) {
      return null;
    }
    let pathname = resolved.pathname;
    if (stripTrailingSlash && pathname.length > 1) {
      pathname = pathname.replace(/\/+$/, '') || '/';
    }
    return pathname;
  } catch {
    return null;
  }
}

export function normalizeSitePath(rawPath: string | null | undefined): string | null {
  return parseRelativeOrTrustedPath(rawPath, true);
}

export function normalizeAssetPath(rawPath: string | null | undefined): string | null {
  return parseRelativeOrTrustedPath(rawPath, false);
}

export function resolveTrustedUrl(rawPath: string | null | undefined): string | null {
  const path = normalizeSitePath(rawPath);
  return path ? `${SITE_ORIGIN}${path}` : null;
}

export function resolveTrustedAssetUrl(rawPath: string | null | undefined): string | null {
  const path = normalizeAssetPath(rawPath);
  return path ? `${SITE_ORIGIN}${path}` : null;
}

function normalizeHttpsUrlList(urls: readonly string[] | null | undefined): string[] {
  const source = urls && urls.length > 0 ? urls : DEFAULT_SAME_AS;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of source) {
    const trimmed = normalizeText(raw);
    if (!trimmed) {
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        continue;
      }
      const normalized = parsed.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        result.push(normalized);
      }
    } catch {
      // Ignore malformed external URLs.
    }
  }
  return result;
}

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

function normalizeIsoDate(raw: string | null | undefined, allowYearOnly = false): string | null {
  const normalized = normalizeText(raw);
  if (!normalized) {
    return null;
  }
  const pattern = allowYearOnly ? YEAR_OR_ISO_DATE_RE : ISO_DATE_RE;
  if (!pattern.test(normalized)) {
    return null;
  }
  if (/^\d{4}$/.test(normalized)) {
    return normalized;
  }
  const datePrefix = /^(\d{4})-(\d{2})-(\d{2})/.exec(normalized);
  if (!datePrefix) {
    return null;
  }
  const [, y, m, d] = datePrefix.map(Number);
  if (!isValidCalendarDate(y, m, d)) {
    return null;
  }
  if (normalized.includes('T') && Number.isNaN(Date.parse(normalized))) {
    return null;
  }
  return normalized;
}

function normalizeKeywordList(raw: readonly string[] | null | undefined): string[] {
  if (!raw || raw.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const normalized = normalizeText(item);
    if (!normalized) {
      continue;
    }
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(normalized);
    }
  }
  return result;
}

function formatPageTitle(rawTitle: string, maxLength = MAX_TITLE_LENGTH): string {
  const normalized = normalizeText(rawTitle);
  if (!normalized || Array.from(normalized).length <= maxLength) {
    return normalized;
  }
  const suffixMatch = /^(.*?)(\s+—\s+(?:(?:Works|Notes|制作実績|ノート)\s+—\s+)?takuma-ru)$/u.exec(
    normalized
  );
  if (suffixMatch) {
    const [, prefix, suffix] = suffixMatch;
    const remaining = maxLength - Array.from(suffix).length;
    if (remaining >= 16) {
      return `${truncateText(prefix, remaining)}${suffix}`;
    }
  }
  return truncateText(normalized, maxLength);
}

function stripKnownTitleSuffix(title: string): string {
  return title
    .replace(
      /\s+[—-]\s+(?:(?:Works|Notes|制作実績|ノート)\s+[—-]\s+)?takuma-ru(?:\s+[—-]\s+(?:Portfolio|ポートフォリオ))?$/i,
      ''
    )
    .trim();
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function resolveAlternateLinks(
  canonicalUrl: string | null,
  alternatesInput: AlternatePaths | null | undefined
): ResolvedAlternateLink[] {
  if (!canonicalUrl || !alternatesInput) {
    return [];
  }
  const enUrl = resolveTrustedUrl(alternatesInput.en);
  const jaUrl = resolveTrustedUrl(alternatesInput.ja);
  if (!enUrl || !jaUrl || enUrl === jaUrl) {
    return [];
  }
  if (canonicalUrl !== enUrl && canonicalUrl !== jaUrl) {
    return [];
  }
  const xDefaultUrl = resolveTrustedUrl(alternatesInput.xDefault) ?? enUrl;
  return [
    { hreflang: 'en', href: enUrl },
    { hreflang: 'ja', href: jaUrl },
    { hreflang: 'x-default', href: xDefaultUrl },
  ];
}

function resolveBreadcrumbs(
  pageType: PageType,
  lang: Locale,
  canonicalPath: string | null,
  canonicalUrl: string | null,
  itemHeadline: string,
  inputBreadcrumbs: readonly BreadcrumbItem[] | null | undefined
): ResolvedBreadcrumbItem[] {
  if (pageType === 'not_found' || !canonicalUrl || !canonicalPath) {
    return [];
  }

  if (inputBreadcrumbs && inputBreadcrumbs.length > 0) {
    const resolved: ResolvedBreadcrumbItem[] = [];
    for (const item of inputBreadcrumbs) {
      const name = normalizeText(item.name);
      const url = resolveTrustedUrl(item.path);
      if (name && url) {
        resolved.push({ name, url });
      }
    }
    return resolved.length >= 2 ? resolved : [];
  }

  if (pageType === 'work' || pageType === 'note') {
    const copy = LOCALE_DEFAULTS[lang];
    const homeUrl = `${SITE_ORIGIN}${copy.homePath}`;
    if (canonicalUrl !== homeUrl && itemHeadline) {
      return [
        { name: copy.homeLabel, url: homeUrl },
        { name: itemHeadline, url: canonicalUrl },
      ];
    }
  }

  return [];
}

function buildAuthorPerson(params: {
  readonly authorName: string;
  readonly url: string;
  readonly sameAs: readonly string[];
}): Record<string, unknown> {
  const person: Record<string, unknown> = {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: params.authorName,
    alternateName: [...PERSON_ALTERNATE_NAMES],
    url: params.url,
  };
  if (params.sameAs.length > 0) {
    person.sameAs = [...params.sameAs];
  }
  return person;
}

function buildJsonLdGraph(params: {
  readonly pageType: PageType;
  readonly lang: Locale;
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl: string | null;
  readonly itemHeadline: string;
  readonly explicitImageUrl: string | null;
  readonly publishedTime: string | null;
  readonly workDatePublished: string | null;
  readonly modifiedTime: string | null;
  readonly discipline: string | null;
  readonly articleSection: string | null;
  readonly keywords: readonly string[];
  readonly authorName: string;
  readonly jobTitle: string;
  readonly knowsAbout: readonly string[];
  readonly sameAs: readonly string[];
  readonly breadcrumbs: readonly ResolvedBreadcrumbItem[];
}): string | null {
  const {
    pageType,
    lang,
    title,
    description,
    canonicalUrl,
    itemHeadline,
    explicitImageUrl,
    publishedTime,
    workDatePublished,
    modifiedTime,
    discipline,
    articleSection,
    keywords,
    authorName,
    jobTitle,
    knowsAbout,
    sameAs,
    breadcrumbs,
  } = params;

  if (pageType === 'not_found' || !canonicalUrl) {
    return null;
  }

  const copy = LOCALE_DEFAULTS[lang];
  const profileUrl = `${SITE_ORIGIN}${lang === 'ja' ? '/ja/about' : '/about'}`;
  const graph: Record<string, unknown>[] = [];

  if (pageType === 'home' || pageType === 'about') {
    graph.push({
      '@type': 'WebSite',
      '@id': WEBSITE_ID,
      url: `${SITE_ORIGIN}/`,
      name: SITE_NAME,
      alternateName: [...SITE_ALTERNATE_NAMES],
      inLanguage: lang,
      publisher: { '@id': PERSON_ID },
    });

    const person: Record<string, unknown> = {
      ...buildAuthorPerson({ authorName, url: canonicalUrl, sameAs }),
      jobTitle,
      knowsAbout: [...knowsAbout],
    };

    const profilePage: Record<string, unknown> = {
      '@type': 'ProfilePage',
      '@id': `${canonicalUrl}#profilepage`,
      url: canonicalUrl,
      name: title,
      description,
      inLanguage: lang,
      isPartOf: { '@id': WEBSITE_ID },
      mainEntity: person,
    };
    if (publishedTime) {
      profilePage.dateCreated = publishedTime;
    }
    if (modifiedTime) {
      profilePage.dateModified = modifiedTime;
    }
    graph.push(profilePage);
  } else if (pageType === 'work') {
    const workNode: Record<string, unknown> = {
      '@type': 'CreativeWork',
      '@id': `${canonicalUrl}#work`,
      url: canonicalUrl,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonicalUrl,
      },
      name: itemHeadline,
      headline: truncateText(itemHeadline, MAX_HEADLINE_LENGTH),
      description,
      inLanguage: lang,
      isPartOf: { '@id': WEBSITE_ID },
      author: buildAuthorPerson({ authorName, url: profileUrl, sameAs }),
    };
    if (workDatePublished) {
      workNode.datePublished = workDatePublished;
    }
    if (modifiedTime) {
      workNode.dateModified = modifiedTime;
    }
    if (discipline) {
      workNode.genre = discipline;
    }
    if (explicitImageUrl) {
      workNode.image = [explicitImageUrl];
    }
    graph.push(workNode);
  } else if (pageType === 'topic' || pageType === 'notes' || pageType === 'works' || pageType === 'activity') {
    graph.push({
      '@type': 'CollectionPage',
      '@id': canonicalUrl,
      url: canonicalUrl,
      name: itemHeadline,
      description,
      inLanguage: lang,
      isPartOf: { '@id': WEBSITE_ID },
    });
  } else if (pageType === 'note') {
    const blogPosting: Record<string, unknown> = {
      '@type': 'BlogPosting',
      '@id': `${canonicalUrl}#article`,
      url: canonicalUrl,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonicalUrl,
      },
      headline: truncateText(itemHeadline, MAX_HEADLINE_LENGTH),
      description,
      inLanguage: lang,
      isPartOf: { '@id': WEBSITE_ID },
      author: buildAuthorPerson({ authorName, url: profileUrl, sameAs }),
      publisher: {
        '@type': 'Person',
        '@id': PERSON_ID,
        name: authorName,
        url: profileUrl,
      },
    };
    if (publishedTime) {
      blogPosting.datePublished = publishedTime;
    }
    if (modifiedTime) {
      blogPosting.dateModified = modifiedTime;
    }
    if (articleSection) {
      blogPosting.articleSection = articleSection;
    }
    if (keywords.length > 0) {
      blogPosting.keywords = [...keywords];
    }
    if (explicitImageUrl) {
      blogPosting.image = [explicitImageUrl];
    }
    graph.push(blogPosting);
  }

  if (breadcrumbs.length >= 2) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: crumb.url,
      })),
    });
  }

  if (graph.length === 0) {
    return null;
  }

  return serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': graph,
  });
}

export function resolveSeoMetadata(props: SeoRenderProps = {}): ResolvedSeoMetadata {
  const lang = normalizeLocale(props.lang);
  const copy = LOCALE_DEFAULTS[lang];

  const isExplicitNotFound = props.pageType === 'not_found' || props.canonicalPath === null;
  const pageType: PageType = isExplicitNotFound ? 'not_found' : (props.pageType ?? 'home');

  const canonicalPath = isExplicitNotFound ? null : normalizeSitePath(props.canonicalPath);
  const canonicalUrl = canonicalPath ? `${SITE_ORIGIN}${canonicalPath}` : null;

  const fallbackTitle =
    pageType === 'not_found' ? copy.notFoundTitle : copy.homeTitle;
  const rawTitle = normalizeText(props.title) || fallbackTitle;
  const title = formatPageTitle(rawTitle, MAX_TITLE_LENGTH);

  const rawHeadline =
    normalizeText(props.headline) || stripKnownTitleSuffix(rawTitle) || rawTitle;

  const fallbackDescription =
    pageType === 'not_found'
      ? copy.notFoundDescription
      : pageType === 'home'
        ? copy.homeDescription
        : `${rawHeadline} — ${SITE_NAME}`;
  const description = truncateText(
    normalizeText(props.description) || fallbackDescription,
    MAX_DESCRIPTION_LENGTH
  );

  const explicitRobots = normalizeText(props.robots);
  const robots = isExplicitNotFound ? explicitRobots || 'noindex' : explicitRobots || null;

  const alternates = resolveAlternateLinks(canonicalUrl, props.alternates);
  const ogLocaleAlternate = alternates.length > 0 ? copy.alternateOgLocale : null;

  const normalizedExplicitImagePath = normalizeAssetPath(props.imagePath);
  const explicitImageUrl = normalizedExplicitImagePath
    ? `${SITE_ORIGIN}${normalizedExplicitImagePath}`
    : null;

  const effectiveImagePath = isExplicitNotFound
    ? null
    : normalizedExplicitImagePath ?? DEFAULT_IMAGE_PATH;
  const imageUrl = effectiveImagePath ? `${SITE_ORIGIN}${effectiveImagePath}` : null;

  let imageAlt: string | null = null;
  if (!isExplicitNotFound && imageUrl) {
    const explicitAlt = normalizeText(props.imageAlt);
    if (explicitAlt) {
      imageAlt = truncateText(explicitAlt, MAX_IMAGE_ALT_LENGTH);
    } else if (effectiveImagePath !== DEFAULT_IMAGE_PATH && rawHeadline) {
      imageAlt = truncateText(
        `${rawHeadline} ${copy.workPreviewAltSuffix}`,
        MAX_IMAGE_ALT_LENGTH
      );
    } else {
      imageAlt = copy.defaultImageAlt;
    }
  }

  const isDefaultImage = effectiveImagePath === DEFAULT_IMAGE_PATH;
  const hasExplicitDimensions =
    Boolean(normalizedExplicitImagePath) &&
    typeof props.imageWidth === 'number' &&
    Number.isInteger(props.imageWidth) &&
    props.imageWidth > 0 &&
    typeof props.imageHeight === 'number' &&
    Number.isInteger(props.imageHeight) &&
    props.imageHeight > 0;
  const imageWidth =
    !isExplicitNotFound && imageUrl
      ? hasExplicitDimensions
        ? props.imageWidth!
        : isDefaultImage
          ? DEFAULT_IMAGE_WIDTH
          : null
      : null;
  const imageHeight =
    !isExplicitNotFound && imageUrl
      ? hasExplicitDimensions
        ? props.imageHeight!
        : isDefaultImage
          ? DEFAULT_IMAGE_HEIGHT
          : null
      : null;

  const publishedTime = normalizeIsoDate(props.publishedTime, false);
  const workDatePublished = normalizeIsoDate(props.publishedTime, true);
  const modifiedTime = normalizeIsoDate(props.modifiedTime, false);

  const ogType = isExplicitNotFound
    ? null
    : pageType === 'work' || pageType === 'note'
      ? 'article'
      : 'website';

  const authorUrl = ogType === 'article' ? `${SITE_ORIGIN}${lang === 'ja' ? '/ja/about' : '/about'}` : null;

  const authorName = normalizeText(props.authorName) || SITE_NAME;
  const jobTitle = normalizeText(props.jobTitle) || copy.jobTitle;
  const discipline = normalizeText(props.discipline) || null;
  const keywords = normalizeKeywordList(props.keywords);
  const articleSection = normalizeText(props.articleSection) || keywords[0] || null;
  const knowsAbout =
    props.knowsAbout && props.knowsAbout.length > 0
      ? props.knowsAbout.map((item) => normalizeText(item)).filter(Boolean)
      : DEFAULT_KNOWS_ABOUT;
  const sameAs = normalizeHttpsUrlList(props.sameAs);

  const breadcrumbs = resolveBreadcrumbs(
    pageType,
    lang,
    canonicalPath,
    canonicalUrl,
    rawHeadline,
    props.breadcrumbs
  );

  const jsonLdScript = buildJsonLdGraph({
    pageType,
    lang,
    title,
    description,
    canonicalUrl,
    itemHeadline: rawHeadline,
    explicitImageUrl,
    publishedTime,
    workDatePublished,
    modifiedTime,
    discipline,
    articleSection,
    keywords,
    authorName,
    jobTitle,
    knowsAbout,
    sameAs,
    breadcrumbs,
  });

  return {
    lang,
    pageType,
    title,
    description,
    robots,
    canonicalPath,
    canonicalUrl,
    alternates,
    ogType,
    ogLocale: copy.ogLocale,
    ogLocaleAlternate,
    imageUrl,
    imageAlt,
    imageWidth,
    imageHeight,
    publishedTime,
    modifiedTime,
    authorUrl,
    jsonLdScript,
  };
}
