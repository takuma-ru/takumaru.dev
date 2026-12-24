import { Parser } from 'htmlparser2';
import { LOCALE_BUNDLES, type Locale } from '../data/portfolio';
import type { DetailHeading } from './detail-outline';
import { extractExternalUrls, sanitizeRichHtml, stripHtmlToText } from './html';
import {
  computeSourceFingerprint,
  computeStringFingerprint,
  type ContentFormat,
  parseRenderedBodyMeta,
  renderContent,
} from './render-content';
import { getWorkOutlineLabels } from './work-outline';
import { DEFAULT_CANONICAL_ORIGIN } from './seo-routing';

export { extractExternalUrls, stripHtmlToText };

export type WorkKind = 'selected' | 'archive';

export interface WorkItem {
  readonly slug: string;
  readonly kind: WorkKind;
  readonly title: string;
  readonly discipline: string | null;
  readonly year: string;
  readonly thumbnailPath: string | null;
  readonly thumbnailAlt: string;
  readonly summary: string;
  readonly hasBody: boolean;
  readonly safeBodyHtml: string;
  readonly hasEn: boolean;
  readonly hasJa: boolean;
  readonly updatedAt: string | null;
  readonly externalUrls: readonly string[];
  readonly relatedText?: string;
  readonly relatedWorkSlugs?: readonly string[];
  readonly relatedNoteSlugs?: readonly string[];
}

export interface TopicLink {
  readonly slug: string;
  readonly label: string;
}

export function topicPath(slug: string, locale: Locale): string {
  return `${LOCALE_BUNDLES[locale].notesBasePath}/topics/${encodeURIComponent(slug)}`;
}

export interface NoteItem {
  readonly topics: readonly TopicLink[];
  readonly slug: string;
  readonly dateTime: string;
  readonly dateLabel: string;
  readonly title: string;
  readonly thumbnailPath: string | null;
  readonly thumbnailAlt: string;
  readonly summary: string;
  readonly hasBody: boolean;
  readonly safeBodyHtml: string;
  readonly hasEn: boolean;
  readonly hasJa: boolean;
  readonly updatedAt: string | null;
  readonly externalUrls: readonly string[];
  readonly relatedText?: string;
  readonly relatedWorkSlugs?: readonly string[];
  readonly relatedNoteSlugs?: readonly string[];
}

export interface PortfolioContent {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
  readonly notes: readonly NoteItem[];
}

export interface PublicRouteEntry {
  readonly path: string;
  readonly lastmod?: string;
}

export interface RenderedDetailResult<TItem> {
  readonly item: TItem;
  readonly sections: readonly DetailHeading[];
  readonly beforeIds: readonly string[];
  readonly afterIds: readonly string[];
}

interface WorkRow {
  slug: string;
  kind: WorkKind;
  title: string;
  discipline: string | null;
  year: string;
  thumbnail_path: string | null;
  thumbnail_alt?: string | null;
  summary?: string | null;
  body_html: string | null;
  body_source?: string | null;
  body_format?: string | null;
  body_rendered_html?: string | null;
  body_rendered_meta?: string | null;
  title_ja?: string | null;
  discipline_ja?: string | null;
  thumbnail_alt_ja?: string | null;
  summary_ja?: string | null;
  body_html_ja?: string | null;
  body_source_ja?: string | null;
  body_format_ja?: string | null;
  body_rendered_html_ja?: string | null;
  body_rendered_meta_ja?: string | null;
  published?: number | null;
  published_en?: number | null;
  published_ja?: number | null;
  publish_at?: string | null;
  publish_at_ja?: string | null;
  deleted_at?: string | null;
  updated_at?: string | null;
}

interface TopicLabels extends TopicLink {
  label_ja: string;
}

interface TopicRow extends TopicLabels {
  description: string;
  description_ja: string;
}

interface NoteRow {
  topics_json: string;
  slug: string;
  published_date: string;
  date_label: string | null;
  title: string;
  thumbnail_path?: string | null;
  thumbnail_alt?: string | null;
  summary?: string | null;
  body_html: string;
  body_source?: string | null;
  body_format?: string | null;
  body_rendered_html?: string | null;
  body_rendered_meta?: string | null;
  date_label_ja?: string | null;
  title_ja?: string | null;
  thumbnail_alt_ja?: string | null;
  summary_ja?: string | null;
  body_html_ja?: string | null;
  body_source_ja?: string | null;
  body_format_ja?: string | null;
  body_rendered_html_ja?: string | null;
  body_rendered_meta_ja?: string | null;
  published?: number | null;
  published_en?: number | null;
  published_ja?: number | null;
  publish_at?: string | null;
  publish_at_ja?: string | null;
  deleted_at?: string | null;
  updated_at?: string | null;
}

const NOTE_DATE_FORMATTERS: Record<Locale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }),
  ja: new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }),
};

const WORK_LEGACY_COLUMNS =
  'slug, kind, title, discipline, year, thumbnail_path, thumbnail_alt, summary, body_html, title_ja, discipline_ja, thumbnail_alt_ja, summary_ja, body_html_ja, published_ja, updated_at';

const WORK_0010_LIST_COLUMNS = `${WORK_LEGACY_COLUMNS}, body_source, body_format, body_rendered_meta, body_source_ja, body_format_ja, body_rendered_meta_ja`;

const WORK_0010_DETAIL_COLUMNS = `${WORK_0010_LIST_COLUMNS}, body_rendered_html, body_rendered_html_ja`;

const WORK_LIST_COLUMNS = `${WORK_0010_LIST_COLUMNS}, published, published_en, publish_at, publish_at_ja, deleted_at`;

const WORK_DETAIL_COLUMNS = `${WORK_0010_DETAIL_COLUMNS}, published, published_en, publish_at, publish_at_ja, deleted_at`;

const NOTE_TOPICS_COLUMN =
  `(SELECT json_group_array(json_object('slug', t.slug, 'label', t.label, 'label_ja', t.label_ja) ORDER BY t.slug)
    FROM note_topics nt JOIN topics t ON nt.topic_slug = t.slug
    WHERE nt.note_id = notes.id AND t.published = 1) AS topics_json`;

const NOTE_LEGACY_COLUMNS =
  `slug, published_date, date_label, title, summary, body_html, date_label_ja, title_ja, summary_ja, body_html_ja, published_ja, updated_at, ${NOTE_TOPICS_COLUMN}`;

const NOTE_0010_LIST_COLUMNS = `${NOTE_LEGACY_COLUMNS}, body_source, body_format, body_rendered_meta, body_source_ja, body_format_ja, body_rendered_meta_ja`;

const NOTE_0010_DETAIL_COLUMNS = `${NOTE_0010_LIST_COLUMNS}, body_rendered_html, body_rendered_html_ja`;

const NOTE_LIST_COLUMNS = `${NOTE_0010_LIST_COLUMNS}, published, published_en, publish_at, publish_at_ja, deleted_at, thumbnail_path, thumbnail_alt, thumbnail_alt_ja`;

const NOTE_DETAIL_COLUMNS = `${NOTE_0010_DETAIL_COLUMNS}, published, published_en, publish_at, publish_at_ja, deleted_at, thumbnail_path, thumbnail_alt, thumbnail_alt_ja`;

type SchemaTier = '0011' | '0010' | 'legacy';

const schemaTierCache = new WeakMap<D1Database, SchemaTier>();
const MISSING_SCHEMA_COLUMN_RE =
  /no such column:\s*(?:body_|published_en|publish_at|deleted_at|thumbnail_)/i;

async function runWithSchemaTier<T>(
  db: D1Database,
  runTier: (tier: SchemaTier) => Promise<T>
): Promise<T> {
  const cached = schemaTierCache.get(db);
  if (cached) {
    return runTier(cached);
  }
  for (const tier of ['0011', '0010', 'legacy'] as const) {
    try {
      const result = await runTier(tier);
      schemaTierCache.set(db, tier);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (tier !== 'legacy' && MISSING_SCHEMA_COLUMN_RE.test(message)) {
        continue;
      }
      throw error;
    }
  }
  throw new Error('Unreachable schema fallback state.');
}

export function formatNoteDateLabel(
  publishedDate: string,
  dateLabel: string | null,
  locale: Locale = 'en'
): string {
  if (dateLabel && dateLabel.trim().length > 0) {
    return dateLabel.trim();
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(publishedDate.trim());
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const parsed = new Date(Date.UTC(year, month, day));
    if (!Number.isNaN(parsed.getTime())) {
      return NOTE_DATE_FORMATTERS[locale].format(parsed);
    }
  }
  return publishedDate;
}

export function normalizeThumbnailPath(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (
    trimmed.length === 0 ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[?#]/.test(trimmed) ||
    /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
  ) {
    return null;
  }
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (
    withSlash.split('/').some((seg) => {
      try {
        const decoded = decodeURIComponent(seg);
        return decoded === '.' || decoded === '..';
      } catch {
        return true;
      }
    })
  ) {
    return null;
  }
  if (withSlash.startsWith('/media/')) {
    return /^\/media\/[0-9a-f]{64}$/.test(withSlash) ? withSlash : null;
  }
  return withSlash;
}

function buildSummaryFromBodyText(
  explicitSummary: string | null | undefined,
  bodyText: string,
  fallbackText: string,
  maxLength = 160
): string {
  const source =
    explicitSummary && explicitSummary.trim().length > 0
      ? explicitSummary.trim()
      : bodyText || fallbackText.trim();
  if (source.length <= maxLength) {
    return source;
  }
  return `${source.slice(0, maxLength - 1).trimEnd()}…`;
}

export function buildSummaryText(
  explicitSummary: string | null | undefined,
  safeBodyHtml: string,
  fallbackText: string,
  maxLength = 160
): string {
  return buildSummaryFromBodyText(
    explicitSummary,
    stripHtmlToText(safeBodyHtml),
    fallbackText,
    maxLength
  );
}

export function formatTimestampIso(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const sqliteMatch = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z)?$/.exec(trimmed);
  if (sqliteMatch) {
    return `${sqliteMatch[1]}T${sqliteMatch[2]}Z`;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function extractIsoDate(raw: string | null | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match ? match[1] : undefined;
}

interface RawLocaleFields {
  readonly hasTitle: boolean;
  readonly bodyHtml: string | null;
  readonly bodySource: string | null | undefined;
  readonly bodyFormat: string | null | undefined;
  readonly renderedHtml?: string | null | undefined;
  readonly renderedMetaJson: string | null | undefined;
  readonly beforeLabels: readonly string[];
  readonly afterLabels: readonly string[];
}

interface ResolvedLocaleSummary {
  readonly hasBody: boolean;
  readonly summaryText: string;
  readonly externalUrls: readonly string[];
  readonly relatedText?: string;
  readonly relatedWorkSlugs?: readonly string[];
  readonly relatedNoteSlugs?: readonly string[];
}

interface ResolvedLocaleDetail extends ResolvedLocaleSummary {
  readonly html: string;
  readonly sections: readonly DetailHeading[];
  readonly beforeIds: readonly string[];
  readonly afterIds: readonly string[];
}

function selectCanonicalInput(fields: RawLocaleFields): {
  readonly source: string;
  readonly format: ContentFormat;
  readonly meta: ReturnType<typeof parseRenderedBodyMeta>;
  readonly isMetaFresh: boolean;
} {
  const meta = parseRenderedBodyMeta(fields.renderedMetaJson);
  const storedFormat: ContentFormat = fields.bodyFormat === 'markdown' ? 'markdown' : 'html';

  let source: string;
  let format: ContentFormat;

  if (fields.bodySource !== null && fields.bodySource !== undefined) {
    // Detect out-of-band SQL edits to body_html when the row is HTML-backed.
    const bodyHtmlChanged =
      storedFormat === 'html' &&
      fields.bodyHtml !== null &&
      meta !== null &&
      meta.bodyHtmlFp !== computeStringFingerprint(fields.bodyHtml) &&
      meta.sourceFp ===
        computeSourceFingerprint({
          source: fields.bodySource,
          format: 'html',
          beforeLabels: fields.beforeLabels,
          afterLabels: fields.afterLabels,
        });

    if (bodyHtmlChanged) {
      source = fields.bodyHtml ?? '';
      format = 'html';
    } else {
      source = fields.bodySource;
      format = storedFormat;
    }
  } else {
    source = fields.bodyHtml ?? '';
    format = 'html';
  }

  const expectedSourceFp = computeSourceFingerprint({
    source,
    format,
    beforeLabels: fields.beforeLabels,
    afterLabels: fields.afterLabels,
  });
  const expectedBodyHtmlFp = computeStringFingerprint(fields.bodyHtml ?? '');
  const isMetaFresh =
    meta !== null &&
    meta.sourceFp === expectedSourceFp &&
    meta.bodyHtmlFp === expectedBodyHtmlFp;

  return { source, format, meta, isMetaFresh };
}

async function resolveLocaleSummary(fields: RawLocaleFields, relatedPath?: string): Promise<ResolvedLocaleSummary> {
  if (!fields.hasTitle) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
    };
  }

  const { source, format, meta, isMetaFresh } = selectCanonicalInput(fields);
  if (isMetaFresh && meta && (!relatedPath || typeof fields.renderedHtml === 'string')) {
    return {
      hasBody: meta.hasBody,
      summaryText: meta.summaryText,
      externalUrls: meta.externalUrls,
      ...relatedBodySignals(fields.renderedHtml ?? '', relatedPath),
    };
  }

  if (!source) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
    };
  }

  if (format === 'markdown') {
    const rendered = await renderContent({
      source,
      format,
      beforeLabels: fields.beforeLabels,
      afterLabels: fields.afterLabels,
    });
    return {
      hasBody: rendered.safeHtml.length > 0,
      summaryText: stripHtmlToText(rendered.safeHtml),
      externalUrls: extractExternalUrls(rendered.safeHtml),
      ...relatedBodySignals(rendered.safeHtml, relatedPath),
    };
  }

  const safeHtml = sanitizeRichHtml(source);
  return {
    hasBody: safeHtml.length > 0,
    summaryText: stripHtmlToText(safeHtml),
    externalUrls: extractExternalUrls(safeHtml),
    ...relatedBodySignals(safeHtml, relatedPath),
  };
}

function relatedBodySignals(html: string, path?: string) {
  if (!path) return {};

  const hrefs = new Set<string>();
  const parser = new Parser({
    onopentag(tag, attributes) {
      if (tag === 'a' && attributes.href) hrefs.add(attributes.href);
    },
  });
  parser.end(html);

  const workSlugs = new Set<string>();
  const noteSlugs = new Set<string>();
  const base = new URL(path, DEFAULT_CANONICAL_ORIGIN);
  for (const href of hrefs) {
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.origin !== base.origin) continue;
    const match = /^\/(?:ja\/)?(works|notes)\/([^/]+)\/?$/.exec(url.pathname);
    if (!match) continue;
    let slug: string;
    try {
      slug = decodeURIComponent(match[2]);
    } catch {
      continue;
    }
    if (!slug || slug === '.' || slug === '..') continue;
    (match[1] === 'works' ? workSlugs : noteSlugs).add(slug);
  }
  return {
    relatedText: stripHtmlToText(html),
    relatedWorkSlugs: [...workSlugs],
    relatedNoteSlugs: [...noteSlugs],
  };
}

async function resolveLocaleDetail(fields: RawLocaleFields, path: string): Promise<ResolvedLocaleDetail> {
  if (!fields.hasTitle) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
      html: '',
      sections: [],
      beforeIds: [],
      afterIds: [],
    };
  }

  const { source, format, meta, isMetaFresh } = selectCanonicalInput(fields);
  if (isMetaFresh && meta && typeof fields.renderedHtml === 'string') {
    return {
      hasBody: meta.hasBody,
      summaryText: meta.summaryText,
      externalUrls: meta.externalUrls,
      ...relatedBodySignals(fields.renderedHtml, path),
      html: fields.renderedHtml,
      sections: meta.sections,
      beforeIds: meta.beforeIds,
      afterIds: meta.afterIds,
    };
  }

  if (!source) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
      html: '',
      sections: [],
      beforeIds: [],
      afterIds: [],
    };
  }

  const rendered = await renderContent({
    source,
    format,
    beforeLabels: fields.beforeLabels,
    afterLabels: fields.afterLabels,
  });

  return {
    hasBody: rendered.safeHtml.length > 0,
    summaryText: stripHtmlToText(rendered.safeHtml),
    externalUrls: extractExternalUrls(rendered.safeHtml),
    ...relatedBodySignals(rendered.safeHtml, path),
    html: rendered.html,
    sections: rendered.sections,
    beforeIds: rendered.beforeIds,
    afterIds: rendered.afterIds,
  };
}

function isPublishTimestampLive(raw: string | null | undefined, nowMs: number): boolean {
  if (!raw || raw.trim().length === 0) {
    return true;
  }
  const iso = formatTimestampIso(raw);
  if (!iso) {
    return false;
  }
  const parsed = Date.parse(iso);
  return !Number.isNaN(parsed) && parsed <= nowMs;
}

function isRowLocaleLive(
  row: {
    published?: number | null;
    published_en?: number | null;
    published_ja?: number | null;
    publish_at?: string | null;
    publish_at_ja?: string | null;
    deleted_at?: string | null;
  },
  locale: Locale,
  nowMs: number
): boolean {
  if (row.deleted_at !== null && row.deleted_at !== undefined && row.deleted_at.trim().length > 0) {
    return false;
  }
  if (row.published !== undefined && row.published !== null && row.published !== 1) {
    return false;
  }
  if (locale === 'ja') {
    if (row.published_ja !== 1) {
      return false;
    }
    return isPublishTimestampLive(row.publish_at_ja, nowMs);
  }
  if (row.published_en !== undefined && row.published_en !== null && row.published_en !== 1) {
    return false;
  }
  return isPublishTimestampLive(row.publish_at, nowMs);
}

function workLocaleFields(
  row: WorkRow,
  locale: Locale,
  includeRenderedHtml = false,
  nowMs = Date.now()
): RawLocaleFields {
  const { beforeLabels, afterLabels } = getWorkOutlineLabels(row.slug, locale);
  const isLive = isRowLocaleLive(row, locale, nowMs);
  if (locale === 'ja') {
    return {
      hasTitle: isLive && Boolean(row.title_ja && row.title_ja.trim().length > 0),
      bodyHtml: row.body_html_ja ?? null,
      bodySource: row.body_source_ja,
      bodyFormat: row.body_format_ja,
      renderedHtml: includeRenderedHtml ? row.body_rendered_html_ja : undefined,
      renderedMetaJson: row.body_rendered_meta_ja,
      beforeLabels,
      afterLabels,
    };
  }
  return {
    hasTitle: isLive && row.title.trim().length > 0,
    bodyHtml: row.body_html,
    bodySource: row.body_source,
    bodyFormat: row.body_format,
    renderedHtml: includeRenderedHtml ? row.body_rendered_html : undefined,
    renderedMetaJson: row.body_rendered_meta,
    beforeLabels,
    afterLabels,
  };
}

function noteLocaleFields(
  row: NoteRow,
  locale: Locale,
  includeRenderedHtml = false,
  nowMs = Date.now()
): RawLocaleFields {
  const isLive = isRowLocaleLive(row, locale, nowMs);
  if (locale === 'ja') {
    return {
      hasTitle: isLive && Boolean(row.title_ja && row.title_ja.trim().length > 0),
      bodyHtml: row.body_html_ja ?? null,
      bodySource: row.body_source_ja,
      bodyFormat: row.body_format_ja,
      renderedHtml: includeRenderedHtml ? row.body_rendered_html_ja : undefined,
      renderedMetaJson: row.body_rendered_meta_ja,
      beforeLabels: [],
      afterLabels: [],
    };
  }
  return {
    hasTitle: isLive && row.title.trim().length > 0,
    bodyHtml: row.body_html,
    bodySource: row.body_source,
    bodyFormat: row.body_format,
    renderedHtml: includeRenderedHtml ? row.body_rendered_html : undefined,
    renderedMetaJson: row.body_rendered_meta,
    beforeLabels: [],
    afterLabels: [],
  };
}

function buildWorkItem(
  row: WorkRow,
  locale: Locale,
  hasEn: boolean,
  hasJa: boolean,
  body: ResolvedLocaleSummary & { readonly renderedBodyHtml?: string }
): WorkItem {
  const useJa = locale === 'ja' && hasJa;
  const title = useJa && row.title_ja ? row.title_ja.trim() : row.title.trim();
  const rawDiscipline = useJa ? row.discipline_ja ?? row.discipline : row.discipline;
  const discipline = rawDiscipline && rawDiscipline.trim().length > 0 ? rawDiscipline.trim() : null;
  const rawAlt = useJa ? row.thumbnail_alt_ja : row.thumbnail_alt;
  const fallbackAlt = `${title} ${LOCALE_BUNDLES[locale].work.fallbackAltSuffix}`;
  const thumbnailAlt = rawAlt && rawAlt.trim().length > 0 ? rawAlt.trim() : fallbackAlt;
  const rawSummary = useJa ? row.summary_ja : row.summary;
  const summary = buildSummaryFromBodyText(
    rawSummary,
    body.summaryText,
    discipline ? `${title} (${discipline}, ${row.year})` : `${title} (${row.year})`
  );

  return {
    slug: row.slug,
    kind: row.kind,
    title,
    discipline,
    year: row.year,
    thumbnailPath: normalizeThumbnailPath(row.thumbnail_path),
    thumbnailAlt,
    summary,
    hasBody: body.hasBody,
    safeBodyHtml: body.renderedBodyHtml ?? '',
    hasEn,
    hasJa,
    updatedAt: formatTimestampIso(row.updated_at),
    externalUrls: body.externalUrls,
    relatedText: body.relatedText,
    relatedWorkSlugs: body.relatedWorkSlugs,
    relatedNoteSlugs: body.relatedNoteSlugs,
  };
}

function localizeTopics(row: NoteRow, locale: Locale): TopicLink[] {
  const topics: TopicLabels[] = JSON.parse(row.topics_json);
  return topics.map((topic) => ({ slug: topic.slug, label: locale === 'ja' ? topic.label_ja : topic.label }));
}

export interface RelatedContentSignals {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly relatedText?: string;
  readonly relatedWorkSlugs?: readonly string[];
  readonly relatedNoteSlugs?: readonly string[];
  readonly topics?: readonly TopicLink[];
  readonly dateTime?: string;
  readonly year?: string;
  readonly updatedAt?: string | null;
}

type DetailKind = 'notes' | 'works';

function detailPath(kind: DetailKind, slug: string, locale: Locale) {
  const bundle = LOCALE_BUNDLES[locale];
  const base = kind === 'notes' ? bundle.notesBasePath : bundle.worksBasePath;
  return `${base}/${encodeURIComponent(slug)}`;
}

function linksTo(item: RelatedContentSignals, kind: DetailKind) {
  return (kind === 'notes' ? item.relatedNoteSlugs : item.relatedWorkSlugs) ?? [];
}

const RELATED_STOP_WORDS = new Set([
  'about', 'after', 'another', 'article', 'before', 'build', 'building', 'code',
  'design', 'example', 'from', 'guide', 'have', 'implementation', 'into', 'more', 'note', 'other',
  'project', 'recent', 'release', 'report', 'review', 'simple', 'software', 'system', 'test',
  'their', 'these', 'this', 'through', 'tool', 'update', 'using', 'what', 'when', 'where', 'which',
  'with', 'work', 'your',
]);

function normalizeRelatedText(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function relatedTerms(text: string) {
  return new Set(
    normalizeRelatedText(text).split(' ')
      .filter((word) => /^[a-z][a-z0-9]{2,}$/.test(word))
      .map((word) => word.replace(/ies$/, 'y').replace(/(?<=[a-z]{3})s$/, ''))
      .filter((word) => !RELATED_STOP_WORDS.has(word))
  );
}

function projectNames(work: RelatedContentSignals) {
  return [...new Set([work.title, work.slug].map(normalizeRelatedText))].filter((name) =>
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{4,}/u.test(name) ||
    [...relatedTerms(name)].some((term) => term.length >= 5)
  );
}

function mentionsProject(text: string, work: RelatedContentSignals) {
  const normalized = normalizeRelatedText(text);
  return projectNames(work).some((name) => {
    const start = /^[a-z0-9]/.test(name) ? '(?<![a-z0-9])' : '';
    const end = /[a-z0-9]$/.test(name) ? '(?![a-z0-9])' : '';
    return new RegExp(`${start}${name}${end}`, 'u').test(normalized);
  });
}

function scoreRelatedItem(
  current: RelatedContentSignals,
  currentKind: DetailKind,
  candidate: RelatedContentSignals,
  candidateKind: DetailKind
): number {
  if (currentKind === candidateKind && current.slug === candidate.slug) return 0;
  if (linksTo(current, candidateKind).includes(candidate.slug) ||
      linksTo(candidate, currentKind).includes(current.slug)) return 1000;

  if (currentKind === candidateKind) {
    const topics = new Set(current.topics?.map((topic) => topic.slug));
    const sharedTopics = candidate.topics?.filter((topic) => topics.has(topic.slug)).length ?? 0;
    if (sharedTopics) return 100 * sharedTopics;
    const currentTerms = relatedTerms(current.title);
    const titleMatches = [...relatedTerms(candidate.title)].filter((term) => currentTerms.has(term)).length;
    return titleMatches >= 2 ? 1 : 0;
  }

  const [note, work] = currentKind === 'notes' ? [current, candidate] : [candidate, current];
  if (mentionsProject(`${note.title} ${note.summary} ${note.relatedText ?? ''}`, work)) return 50;
  // A shared tool name alone is too weak to suggest a project.
  const workTerms = relatedTerms(`${work.title} ${work.summary} ${work.relatedText ?? ''}`);
  const titleTerms = relatedTerms(note.title);
  return titleTerms.size >= 3 && [...titleTerms].every((term) => workTerms.has(term)) ? 1 : 0;
}

export function rankRelatedItems<T extends RelatedContentSignals>(
  current: RelatedContentSignals,
  candidates: readonly T[],
  currentKind: DetailKind,
  candidateKind: DetailKind
): T[] {
  return rankRelatedCandidates([current], candidates, currentKind, candidateKind);
}

function rankRelatedCandidates<T extends RelatedContentSignals>(
  sources: readonly RelatedContentSignals[],
  candidates: readonly T[],
  sourceKind: DetailKind,
  candidateKind: DetailKind
): T[] {
  return candidates
    .map((candidate) => ({
      candidate,
      score: sources.reduce((best, source) =>
        Math.max(best, scoreRelatedItem(source, sourceKind, candidate, candidateKind)), 0),
      date: candidate.dateTime ?? candidate.updatedAt ?? candidate.year ?? '',
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
    .slice(0, 3)
    .map(({ candidate }) => candidate);
}

export type RelatedNote = Pick<NoteItem, 'slug' | 'title' | 'summary' | 'dateTime' | 'dateLabel'>;
export type RelatedWork = Pick<WorkItem, 'slug' | 'title' | 'summary'>;

async function queryRelatedRows<T extends NoteRow | WorkRow>(
  db: D1Database,
  sources: readonly RelatedContentSignals[],
  sourceKind: DetailKind,
  kind: DetailKind,
  locale: Locale
): Promise<T[]> {
  return runWithSchemaTier(db, async (tier) => {
    const { noteCols, workCols, whereClause } = columnsForTier(tier, true);
    const suffix = locale === 'ja' ? '_ja' : '';
    const publication = locale === 'ja' ? 'AND published_ja = 1'
      : tier === '0011' ? 'AND COALESCE(published_en, 1) = 1' : '';
    const where = `${whereClause} ${publication} AND trim(title${suffix}) != ''`;
    const topicCol = kind === 'notes' ? `, ${NOTE_TOPICS_COLUMN}` : '';
    const headers = await db.prepare(
      `SELECT slug, title${suffix} AS title, summary${suffix} AS summary${topicCol}
       FROM ${kind} WHERE ${where}`
    ).all<{ slug: string; title: string; summary: string | null; topics_json?: string }>();

    const slugs = headers.results.filter((header) => sources.some((source) =>
      scoreRelatedItem(source, sourceKind, {
        slug: header.slug,
        title: header.title,
        summary: header.summary ?? '',
        topics: header.topics_json ? JSON.parse(header.topics_json) as TopicLink[] : [],
      }, kind) > 0
    )).map(({ slug }) => slug);

    // Look for possible backlinks and project-name mentions in D1. Fetch row
    // bodies only for matches, then verify them against the canonical render.
    const needles = new Set(sources.flatMap(({ slug }) => [slug, encodeURIComponent(slug)]));
    if (sourceKind === 'works' && kind === 'notes') {
      for (const source of sources) {
        for (const name of projectNames(source)) {
          const anchor = name.split(' ').find((word) => word.length >= 3);
          if (anchor) needles.add(anchor);
        }
      }
    }
    const bodyCols = tier === 'legacy'
      ? [`body_html${suffix}`]
      : [`body_html${suffix}`, `body_source${suffix}`, `body_rendered_html${suffix}`];
    const activeCols = (kind === 'notes' ? noteCols : workCols).replace(
      locale === 'en' ? /, body_\w+_ja\b/g : /, body_\w+\b(?<!_ja)/g, ''
    );
    const order = kind === 'notes' ? 'published_date DESC, sort_order ASC, id DESC' : 'sort_order ASC, id ASC';
    const { results } = await db.prepare(
      `SELECT ${activeCols} FROM ${kind} WHERE ${where} AND (
        slug IN (SELECT value FROM json_each(?))
        OR EXISTS (SELECT 1 FROM json_each(?) AS needle
                   WHERE ${bodyCols.map((col) => `instr(lower(${col}), needle.value) > 0`).join(' OR ')})
      ) ORDER BY ${order}`
    ).bind(JSON.stringify(slugs), JSON.stringify([...needles].map((needle) => needle.toLowerCase()))).all<T>();
    return results;
  });
}

export async function getRelatedNotes(
  db: D1Database,
  current: NoteItem | WorkItem,
  locale: Locale
): Promise<RelatedNote[]> {
  const currentKind = 'kind' in current ? 'works' : 'notes';
  const nowMs = Date.now();
  const rows = await queryRelatedRows<NoteRow>(db, [current], currentKind, 'notes', locale);
  const candidates = await Promise.all(rows.map(async (row) => {
    const body = await resolveLocaleSummary(noteLocaleFields(row, locale, true, nowMs), detailPath('notes', row.slug, locale));
    return buildNoteItem(row, locale, locale === 'en', locale === 'ja', body);
  }));
  return rankRelatedItems(current, candidates.filter(({ hasBody }) => hasBody), currentKind, 'notes');
}

export async function getRelatedWorksForNotes(
  db: D1Database,
  notes: readonly NoteItem[],
  locale: Locale
): Promise<RelatedWork[]> {
  if (!notes.length) return [];
  const nowMs = Date.now();
  const rows = await queryRelatedRows<WorkRow>(db, notes, 'notes', 'works', locale);
  const candidates = await Promise.all(rows.map(async (row) => {
    const body = await resolveLocaleSummary(workLocaleFields(row, locale, true, nowMs), detailPath('works', row.slug, locale));
    return buildWorkItem(row, locale, locale === 'en', locale === 'ja', body);
  }));
  return rankRelatedCandidates(notes, candidates.filter(({ hasBody }) => hasBody), 'notes', 'works');
}

function buildNoteItem(
  row: NoteRow,
  locale: Locale,
  hasEn: boolean,
  hasJa: boolean,
  body: ResolvedLocaleSummary & { readonly renderedBodyHtml?: string }
): NoteItem {
  const useJa = locale === 'ja' && hasJa;
  const title = useJa && row.title_ja ? row.title_ja.trim() : row.title.trim();
  const rawDateLabel = useJa ? row.date_label_ja ?? null : row.date_label;
  const rawAlt = useJa ? row.thumbnail_alt_ja : row.thumbnail_alt;
  const fallbackAlt = `${title} ${LOCALE_BUNDLES[locale].work.fallbackAltSuffix}`;
  const thumbnailAlt = rawAlt && rawAlt.trim().length > 0 ? rawAlt.trim() : fallbackAlt;
  const rawSummary = useJa ? row.summary_ja : row.summary;
  const summary = buildSummaryFromBodyText(rawSummary, body.summaryText, title);

  return {
    slug: row.slug,
    topics: localizeTopics(row, locale),
    dateTime: row.published_date,
    dateLabel: formatNoteDateLabel(row.published_date, rawDateLabel, locale),
    title,
    thumbnailPath: normalizeThumbnailPath(row.thumbnail_path),
    thumbnailAlt,
    summary,
    hasBody: body.hasBody,
    safeBodyHtml: body.renderedBodyHtml ?? '',
    hasEn,
    hasJa,
    updatedAt: formatTimestampIso(row.updated_at),
    externalUrls: body.externalUrls,
    relatedText: body.relatedText,
    relatedWorkSlugs: body.relatedWorkSlugs,
    relatedNoteSlugs: body.relatedNoteSlugs,
  };
}

async function resolveWorkListAvailability(row: WorkRow, nowMs = Date.now()) {
  const [en, ja] = await Promise.all([
    resolveLocaleSummary(workLocaleFields(row, 'en', false, nowMs)),
    resolveLocaleSummary(workLocaleFields(row, 'ja', false, nowMs)),
  ]);
  const hasEnBodylessCard =
    isRowLocaleLive(row, 'en', nowMs) &&
    row.title.trim().length > 0 &&
    row.body_html === null &&
    (row.body_source ?? null) === null;
  return { en, ja, hasEnVisible: en.hasBody || hasEnBodylessCard, hasJaVisible: ja.hasBody };
}

async function resolveNoteListAvailability(row: NoteRow, nowMs = Date.now(), relatedLocale?: Locale) {
  const [en, ja] = await Promise.all([
    resolveLocaleSummary(
      noteLocaleFields(row, 'en', relatedLocale === 'en', nowMs),
      relatedLocale === 'en' ? detailPath('notes', row.slug, 'en') : undefined
    ),
    resolveLocaleSummary(
      noteLocaleFields(row, 'ja', relatedLocale === 'ja', nowMs),
      relatedLocale === 'ja' ? detailPath('notes', row.slug, 'ja') : undefined
    ),
  ]);
  return { en, ja };
}

function columnsForTier(tier: SchemaTier, includeDetail = false) {
  if (tier === '0011') {
    return {
      workCols: includeDetail ? WORK_DETAIL_COLUMNS : WORK_LIST_COLUMNS,
      noteCols: includeDetail ? NOTE_DETAIL_COLUMNS : NOTE_LIST_COLUMNS,
      whereClause: 'deleted_at IS NULL AND published = 1',
    };
  }
  if (tier === '0010') {
    return {
      workCols: includeDetail ? WORK_0010_DETAIL_COLUMNS : WORK_0010_LIST_COLUMNS,
      noteCols: includeDetail ? NOTE_0010_DETAIL_COLUMNS : NOTE_0010_LIST_COLUMNS,
      whereClause: 'published = 1',
    };
  }
  return {
    workCols: WORK_LEGACY_COLUMNS,
    noteCols: NOTE_LEGACY_COLUMNS,
    whereClause: 'published = 1',
  };
}

export async function getPortfolioContent(
  db: D1Database,
  locale: Locale = 'en'
): Promise<PortfolioContent> {
  const nowMs = Date.now();
  const [selectedResult, archiveResult, notesResult] = await runWithSchemaTier(db, (tier) => {
    const { workCols, noteCols, whereClause } = columnsForTier(tier);
    return db.batch([
      db.prepare(
        `SELECT ${workCols} FROM works WHERE ${whereClause} AND kind = 'selected' ORDER BY sort_order ASC, id ASC`
      ),
      db.prepare(
        `SELECT ${workCols} FROM works WHERE ${whereClause} AND kind = 'archive' ORDER BY sort_order ASC, id ASC`
      ),
      db.prepare(
        `SELECT ${noteCols} FROM notes WHERE ${whereClause} ORDER BY published_date DESC, sort_order ASC, id DESC`
      ),
    ]);
  });

  const mapWorkList = async (rows: WorkRow[]) => {
    const resolved = await Promise.all(
      rows.map(async (row) => ({ row, ...(await resolveWorkListAvailability(row, nowMs)) }))
    );
    return resolved
      .filter((entry) => (locale === 'ja' ? entry.hasJaVisible : entry.hasEnVisible))
      .map((entry) =>
        buildWorkItem(
          entry.row,
          locale,
          entry.en.hasBody,
          entry.ja.hasBody,
          locale === 'ja' ? entry.ja : entry.en
        )
      );
  };

  const mapNoteList = async (rows: NoteRow[]) => {
    const resolved = await Promise.all(
      rows.map(async (row) => ({ row, ...(await resolveNoteListAvailability(row, nowMs)) }))
    );
    return resolved
      .filter((entry) => (locale === 'ja' ? entry.ja.hasBody : entry.en.hasBody))
      .map((entry) =>
        buildNoteItem(
          entry.row,
          locale,
          entry.en.hasBody,
          entry.ja.hasBody,
          locale === 'ja' ? entry.ja : entry.en
        )
      );
  };

  const [selectedWorks, archiveWorks, notes] = await Promise.all([
    mapWorkList((selectedResult.results ?? []) as WorkRow[]),
    mapWorkList((archiveResult.results ?? []) as WorkRow[]),
    mapNoteList((notesResult.results ?? []) as NoteRow[]),
  ]);

  return {
    selectedWorks,
    archiveWorks,
    notes,
  };
}

export async function getNextWork(db: D1Database, slug: string, locale: Locale) {
  const nowMs = Date.now();
  // Rank only IDs, then load one candidate body for the publication check.
  for (let offset = 0; ; offset++) {
    const row = await runWithSchemaTier(db, (tier) => {
      const { workCols, whereClause } = columnsForTier(tier);
      return db
        .prepare(
          `WITH ordered AS (
            SELECT id, slug, row_number() OVER (
              ORDER BY CASE kind WHEN 'selected' THEN 0 ELSE 1 END, sort_order, id
            ) AS position FROM works WHERE ${whereClause}
          )
          SELECT ${workCols} FROM works WHERE id = (
            SELECT candidate.id FROM ordered candidate JOIN ordered current ON current.slug = ?1
            WHERE candidate.id != current.id
            ORDER BY (candidate.position <= current.position), candidate.position LIMIT 1 OFFSET ?2
          )`
        )
        .bind(slug, offset)
        .first<WorkRow>();
    });
    if (!row) return null;
    const availability = await resolveWorkListAvailability(row, nowMs);
    const active = locale === 'ja' ? availability.ja : availability.en;
    if (active.hasBody) {
      return buildWorkItem(row, locale, availability.en.hasBody, availability.ja.hasBody, active);
    }
  }
}

async function queryPublishedWorkRow(
  db: D1Database,
  slug: string,
  includeRenderedHtml: boolean
): Promise<WorkRow | null> {
  return runWithSchemaTier(db, async (tier) => {
    const { workCols, whereClause } = columnsForTier(tier, includeRenderedHtml);
    return (
      (await db
        .prepare(`SELECT ${workCols} FROM works WHERE slug = ?1 AND ${whereClause} LIMIT 1`)
        .bind(slug)
        .first<WorkRow>()) ?? null
    );
  });
}

async function queryPublishedNoteRow(
  db: D1Database,
  slug: string,
  includeRenderedHtml: boolean
): Promise<NoteRow | null> {
  return runWithSchemaTier(db, async (tier) => {
    const { noteCols, whereClause } = columnsForTier(tier, includeRenderedHtml);
    return (
      (await db
        .prepare(`SELECT ${noteCols} FROM notes WHERE slug = ?1 AND ${whereClause} LIMIT 1`)
        .bind(slug)
        .first<NoteRow>()) ?? null
    );
  });
}

export async function getWorkDetail(
  db: D1Database,
  slug: string,
  locale: Locale = 'en'
): Promise<RenderedDetailResult<WorkItem> | null> {
  const row = await queryPublishedWorkRow(db, slug, true);
  if (!row) {
    return null;
  }

  const nowMs = Date.now();
  const otherLocale: Locale = locale === 'ja' ? 'en' : 'ja';
  const [active, other] = await Promise.all([
    resolveLocaleDetail(workLocaleFields(row, locale, true, nowMs), detailPath('works', row.slug, locale)),
    resolveLocaleSummary(workLocaleFields(row, otherLocale, false, nowMs)),
  ]);

  if (!active.hasBody) {
    return null;
  }

  const hasEn = locale === 'en' ? active.hasBody : other.hasBody;
  const hasJa = locale === 'ja' ? active.hasBody : other.hasBody;
  const item = buildWorkItem(row, locale, hasEn, hasJa, {
    ...active,
    renderedBodyHtml: active.html,
  });

  return {
    item,
    sections: active.sections,
    beforeIds: active.beforeIds,
    afterIds: active.afterIds,
  };
}

export async function getNoteDetail(
  db: D1Database,
  slug: string,
  locale: Locale = 'en'
): Promise<RenderedDetailResult<NoteItem> | null> {
  const row = await queryPublishedNoteRow(db, slug, true);
  if (!row) {
    return null;
  }

  const nowMs = Date.now();
  const otherLocale: Locale = locale === 'ja' ? 'en' : 'ja';
  const [active, other] = await Promise.all([
    resolveLocaleDetail(noteLocaleFields(row, locale, true, nowMs), detailPath('notes', row.slug, locale)),
    resolveLocaleSummary(noteLocaleFields(row, otherLocale, false, nowMs)),
  ]);

  if (!active.hasBody) {
    return null;
  }

  const hasEn = locale === 'en' ? active.hasBody : other.hasBody;
  const hasJa = locale === 'ja' ? active.hasBody : other.hasBody;
  const item = buildNoteItem(row, locale, hasEn, hasJa, {
    ...active,
    renderedBodyHtml: active.html,
  });

  return {
    item,
    sections: active.sections,
    beforeIds: active.beforeIds,
    afterIds: active.afterIds,
  };
}

export async function getWorkBySlug(
  db: D1Database,
  slug: string,
  locale: Locale = 'en'
): Promise<WorkItem | null> {
  const detail = await getWorkDetail(db, slug, locale);
  return detail?.item ?? null;
}

export async function getNoteBySlug(
  db: D1Database,
  slug: string,
  locale: Locale = 'en'
): Promise<NoteItem | null> {
  const detail = await getNoteDetail(db, slug, locale);
  return detail?.item ?? null;
}

export interface WorksIndexContent {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
  readonly hasEn: boolean;
  readonly hasJa: boolean;
}

export async function getWorksIndex(
  db: D1Database,
  locale: Locale = 'en'
): Promise<WorksIndexContent> {
  const nowMs = Date.now();
  const result = await runWithSchemaTier(db, (tier) => {
    const { workCols, whereClause } = columnsForTier(tier);
    return db
      .prepare(
        `SELECT ${workCols} FROM works WHERE ${whereClause} ORDER BY CASE kind WHEN 'selected' THEN 0 ELSE 1 END, sort_order ASC, id ASC`
      )
      .all<WorkRow>();
  });

  const rows = (result.results ?? []) as WorkRow[];
  const resolved = await Promise.all(
    rows.map(async (row) => ({ row, ...(await resolveWorkListAvailability(row, nowMs)) }))
  );

  const hasEn = resolved.some((entry) => entry.hasEnVisible);
  const hasJa = resolved.some((entry) => entry.hasJaVisible);

  const visibleWorks = resolved
    .filter((entry) => (locale === 'ja' ? entry.hasJaVisible : entry.hasEnVisible))
    .map((entry) =>
      buildWorkItem(
        entry.row,
        locale,
        entry.en.hasBody,
        entry.ja.hasBody,
        locale === 'ja' ? entry.ja : entry.en
      )
    );

  return {
    selectedWorks: visibleWorks.filter((work) => work.kind === 'selected'),
    archiveWorks: visibleWorks.filter((work) => work.kind === 'archive'),
    hasEn,
    hasJa,
  };
}

export interface NotesIndexContent {
  readonly notes: readonly NoteItem[];
  readonly topics: readonly TopicLink[];
  readonly hasEn: boolean;
  readonly hasJa: boolean;
}

export async function getNotesIndex(
  db: D1Database,
  locale: Locale = 'en'
): Promise<NotesIndexContent> {
  const nowMs = Date.now();
  const result = await runWithSchemaTier(db, (tier) => {
    const { noteCols, whereClause } = columnsForTier(tier);
    return db
      .prepare(
        `SELECT ${noteCols} FROM notes WHERE ${whereClause} ORDER BY published_date DESC, sort_order ASC, id DESC`
      )
      .all<NoteRow>();
  });

  const rows = (result.results ?? []) as NoteRow[];
  const resolved = await Promise.all(
    rows.map(async (row) => ({ row, ...(await resolveNoteListAvailability(row, nowMs)) }))
  );

  const hasEn = resolved.some((entry) => entry.en.hasBody);
  const hasJa = resolved.some((entry) => entry.ja.hasBody);
  const notes = resolved
    .filter((entry) => (locale === 'ja' ? entry.ja.hasBody : entry.en.hasBody))
    .map((entry) =>
      buildNoteItem(
        entry.row,
        locale,
        entry.en.hasBody,
        entry.ja.hasBody,
        locale === 'ja' ? entry.ja : entry.en
      )
    );

  const topicsMap = new Map<string, TopicLink>();
  for (const note of notes) {
    for (const topic of note.topics) {
      if (!topicsMap.has(topic.slug)) {
        topicsMap.set(topic.slug, topic);
      }
    }
  }
  const topics = [...topicsMap.values()].sort((a, b) => a.slug.localeCompare(b.slug));

  return {
    notes,
    topics,
    hasEn,
    hasJa,
  };
}

export async function getTopicPage(db: D1Database, slug: string, locale: Locale) {
  const nowMs = Date.now();
  const [topicResult, notesResult] = await runWithSchemaTier(db, (tier) => {
    const { noteCols, whereClause } = columnsForTier(tier, true);
    return db.batch([
      db
        .prepare('SELECT slug, label, label_ja, description, description_ja FROM topics WHERE slug = ? AND published = 1')
        .bind(slug),
      db
        .prepare(
          `SELECT ${noteCols} FROM notes
           WHERE ${whereClause} AND id IN (SELECT note_id FROM note_topics WHERE topic_slug = ?)
           ORDER BY published_date DESC, sort_order ASC, id DESC`
        )
        .bind(slug),
    ]);
  });

  const topic = topicResult.results[0] as unknown as TopicRow | undefined;
  if (!topic) return null;
  const rows = notesResult.results as unknown as NoteRow[];
  const resolved = await Promise.all(
    rows.map(async (row) => ({ row, ...(await resolveNoteListAvailability(row, nowMs, locale)) }))
  );

  const notes = resolved
    .filter((entry) => (locale === 'ja' ? entry.ja.hasBody : entry.en.hasBody))
    .map((entry) =>
      buildNoteItem(
        entry.row,
        locale,
        entry.en.hasBody,
        entry.ja.hasBody,
        locale === 'ja' ? entry.ja : entry.en
      )
    );

  if (!notes.length) return null;
  return {
    label: locale === 'ja' ? topic.label_ja : topic.label,
    description: locale === 'ja' ? topic.description_ja : topic.description,
    hasEn: resolved.some((entry) => entry.en.hasBody),
    hasJa: resolved.some((entry) => entry.ja.hasBody),
    notes,
    relatedWorks: await getRelatedWorksForNotes(db, notes, locale),
  };
}

function maxIsoDate(dates: readonly (string | undefined)[]): string | undefined {
  let latest: string | undefined;
  for (const d of dates) {
    if (d && (!latest || d > latest)) {
      latest = d;
    }
  }
  return latest;
}

export async function getPublicRouteEntries(db: D1Database): Promise<PublicRouteEntry[]> {
  const nowMs = Date.now();
  const [worksResult, notesResult] = await runWithSchemaTier(db, (tier) => {
    const { workCols, noteCols, whereClause } = columnsForTier(tier);
    return db.batch([
      db.prepare(`SELECT ${workCols} FROM works WHERE ${whereClause} ORDER BY sort_order ASC, id ASC`),
      db.prepare(
        `SELECT ${noteCols} FROM notes WHERE ${whereClause} ORDER BY published_date DESC, sort_order ASC, id DESC`
      ),
    ]);
  });

  const workRows = (worksResult.results ?? []) as WorkRow[];
  const noteRows = (notesResult.results ?? []) as NoteRow[];

  const [resolvedWorks, resolvedNotes] = await Promise.all([
    Promise.all(workRows.map(async (row) => ({ row, ...(await resolveWorkListAvailability(row, nowMs)) }))),
    Promise.all(noteRows.map(async (row) => ({ row, ...(await resolveNoteListAvailability(row, nowMs)) }))),
  ]);

  const workEntries: PublicRouteEntry[] = [];
  const noteEntries: PublicRouteEntry[] = [];

  let hasEnWorks = false;
  let hasJaWorks = false;
  for (const { row, en, ja, hasEnVisible } of resolvedWorks) {
    const encodedSlug = encodeURIComponent(row.slug);
    const updatedDate = extractIsoDate(row.updated_at);
    if (en.hasBody) {
      hasEnWorks = true;
      workEntries.push({
        path: `/works/${encodedSlug}`,
        ...(updatedDate ? { lastmod: updatedDate } : {}),
      });
    } else if (hasEnVisible) {
      hasEnWorks = true;
    }
    if (ja.hasBody) {
      hasJaWorks = true;
      workEntries.push({
        path: `/ja/works/${encodedSlug}`,
        ...(updatedDate ? { lastmod: updatedDate } : {}),
      });
    }
  }

  let hasEnNotes = false;
  let hasJaNotes = false;
  const topicPaths = new Set<string>();
  for (const { row, en, ja } of resolvedNotes) {
    const encodedSlug = encodeURIComponent(row.slug);
    const noteDate = extractIsoDate(row.published_date);
    const updatedDate = extractIsoDate(row.updated_at);
    const lastmod = maxIsoDate([noteDate, updatedDate]);
    if (en.hasBody) {
      hasEnNotes = true;
      for (const topic of localizeTopics(row, 'en')) topicPaths.add(topicPath(topic.slug, 'en'));
      noteEntries.push({
        path: `/notes/${encodedSlug}`,
        ...(lastmod ? { lastmod } : {}),
      });
    }
    if (ja.hasBody) {
      hasJaNotes = true;
      for (const topic of localizeTopics(row, 'ja')) topicPaths.add(topicPath(topic.slug, 'ja'));
      noteEntries.push({
        path: `/ja/notes/${encodedSlug}`,
        ...(lastmod ? { lastmod } : {}),
      });
    }
  }

  return [
    { path: '/' },
    { path: '/ja' },
    { path: '/about' },
    { path: '/ja/about' },
    { path: '/activity' },
    { path: '/ja/activity' },
    ...(hasEnWorks ? [{ path: '/works' }] : []),
    ...(hasJaWorks ? [{ path: '/ja/works' }] : []),
    ...workEntries,
    ...(hasEnNotes ? [{ path: '/notes' }] : []),
    ...(hasJaNotes ? [{ path: '/ja/notes' }] : []),
    ...noteEntries,
    ...Array.from(topicPaths, (path) => ({ path })),
  ];
}
