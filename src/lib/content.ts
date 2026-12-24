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

const NOTE_LEGACY_COLUMNS =
  `slug, published_date, date_label, title, summary, body_html, date_label_ja, title_ja, summary_ja, body_html_ja, published_ja, updated_at,
   (SELECT json_group_array(json_object('slug', t.slug, 'label', t.label, 'label_ja', t.label_ja) ORDER BY t.slug)
    FROM note_topics nt JOIN topics t ON nt.topic_slug = t.slug
    WHERE nt.note_id = notes.id AND t.published = 1) AS topics_json`;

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
  readonly relatedText: string;
  readonly relatedWorkSlugs: readonly string[];
  readonly relatedNoteSlugs: readonly string[];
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

async function resolveLocaleSummary(fields: RawLocaleFields): Promise<ResolvedLocaleSummary> {
  if (!fields.hasTitle) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
      relatedText: '',
      relatedWorkSlugs: [],
      relatedNoteSlugs: [],
    };
  }

  const relatedLinks = extractInternalDetailLinks([fields.bodyHtml ?? '', fields.bodySource ?? '']);

  const { source, format, meta, isMetaFresh } = selectCanonicalInput(fields);
  if (isMetaFresh && meta) {
    return {
      hasBody: meta.hasBody,
      summaryText: meta.summaryText,
      externalUrls: meta.externalUrls,
      relatedText: meta.summaryText,
      ...relatedLinks,
    };
  }

  if (!source) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
      relatedText: '',
      ...relatedLinks,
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
      relatedText: stripHtmlToText(rendered.safeHtml),
      ...relatedLinks,
    };
  }

  const safeHtml = sanitizeRichHtml(source);
  return {
    hasBody: safeHtml.length > 0,
    summaryText: stripHtmlToText(safeHtml),
    externalUrls: extractExternalUrls(safeHtml),
    relatedText: stripHtmlToText(safeHtml),
    ...relatedLinks,
  };
}

function extractInternalDetailLinks(sources: readonly string[]) {
  const hrefs = new Set<string>();
  for (const source of sources) {
    for (const match of source.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
      hrefs.add(match[1]);
    }
    for (const match of source.matchAll(/\]\(\s*<?([^\s)>]+)>?\s*\)/g)) {
      hrefs.add(match[1]);
    }
  }

  const workSlugs = new Set<string>();
  const noteSlugs = new Set<string>();
  for (const href of hrefs) {
    let url: URL;
    try {
      url = new URL(href, 'https://takumaru.dev');
    } catch {
      continue;
    }
    if (url.origin !== 'https://takumaru.dev') continue;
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
  return { relatedWorkSlugs: [...workSlugs], relatedNoteSlugs: [...noteSlugs] };
}

async function resolveLocaleDetail(fields: RawLocaleFields): Promise<ResolvedLocaleDetail> {
  if (!fields.hasTitle) {
    return {
      hasBody: false,
      summaryText: '',
      externalUrls: [],
      relatedText: '',
      relatedWorkSlugs: [],
      relatedNoteSlugs: [],
      html: '',
      sections: [],
      beforeIds: [],
      afterIds: [],
    };
  }

  const { source, format, meta, isMetaFresh } = selectCanonicalInput(fields);
  const relatedLinks = extractInternalDetailLinks([fields.bodyHtml ?? '', fields.bodySource ?? '']);
  if (isMetaFresh && meta && typeof fields.renderedHtml === 'string') {
    return {
      hasBody: meta.hasBody,
      summaryText: meta.summaryText,
      externalUrls: meta.externalUrls,
      relatedText: meta.summaryText,
      ...relatedLinks,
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
      relatedText: '',
      ...relatedLinks,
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
    relatedText: stripHtmlToText(rendered.safeHtml),
    ...relatedLinks,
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

const RELATED_STOP_WORDS = new Set([
  'about', 'after', 'also', 'and', 'are', 'article', 'because', 'been', 'before', 'between',
  'build', 'building', 'from', 'have', 'into', 'just', 'more', 'most', 'note', 'notes', 'only',
  'other', 'project', 'projects', 'some', 'such', 'than', 'that', 'their', 'them', 'then',
  'there', 'these', 'they', 'this', 'through', 'using', 'very', 'was', 'were', 'what', 'when',
  'where', 'which', 'while', 'with', 'work', 'works', 'would', 'your',
]);

function relatedTerms(text: string): Set<string> {
  const terms = new Set<string>();
  for (const match of text.toLocaleLowerCase().matchAll(/[a-z][a-z0-9+#._-]{1,}/g)) {
    const term = match[0].replace(/[._-]+$/g, '');
    if (term.length >= 3 && !RELATED_STOP_WORDS.has(term)) terms.add(term);
  }
  for (const run of text.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,}/gu)) {
    const chars = [...run[0]];
    for (let index = 0; index < chars.length - 1; index += 1) {
      terms.add(chars.slice(index, index + 2).join(''));
    }
  }
  return terms;
}

function relatedDate(item: RelatedContentSignals): string {
  return item.dateTime ?? item.updatedAt ?? item.year ?? '';
}

function scoreRelatedItem(
  current: RelatedContentSignals,
  candidate: RelatedContentSignals,
  kind: 'notes' | 'works'
): number | null {
  const currentLinks = kind === 'notes' ? current.relatedNoteSlugs : current.relatedWorkSlugs;
  const candidateLinks = kind === 'notes' ? candidate.relatedNoteSlugs : candidate.relatedWorkSlugs;
  const explicitlyLinked = currentLinks?.includes(candidate.slug) || candidateLinks?.includes(current.slug);
  const currentTopics = new Set((current.topics ?? []).map((topic) => topic.slug));
  const sharedTopics = (candidate.topics ?? []).filter((topic) => currentTopics.has(topic.slug)).length;

  const sourceTerms = relatedTerms(`${current.title} ${current.summary} ${current.relatedText ?? ''}`);
  const titleTerms = relatedTerms(`${candidate.title} ${candidate.slug}`);
  const bodyTerms = relatedTerms(`${candidate.summary} ${candidate.relatedText ?? ''}`);
  let titleMatches = 0;
  for (const term of titleTerms) if (sourceTerms.has(term)) titleMatches += 1;
  let bodyMatches = 0;
  for (const term of bodyTerms) if (sourceTerms.has(term) && !titleTerms.has(term)) bodyMatches += 1;

  if (!explicitlyLinked && !sharedTopics && !titleMatches && bodyMatches < 2) return null;
  return (explicitlyLinked ? 1000 : 0) + sharedTopics * 100 + Math.min(titleMatches, 5) * 15 + Math.min(bodyMatches, 5) * 4;
}

export function rankRelatedItems<T extends RelatedContentSignals>(
  current: RelatedContentSignals,
  candidates: readonly T[],
  kind: 'notes' | 'works',
  limit = 3
): T[] {
  return candidates
    .filter((candidate) => candidate.slug !== current.slug)
    .map((candidate, index) => ({
      candidate,
      index,
      score: scoreRelatedItem(current, candidate, kind),
      date: relatedDate(candidate),
    }))
    .filter((entry): entry is typeof entry & { score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map(({ candidate }) => candidate);
}

export async function getRelatedContent(
  db: D1Database,
  current: WorkItem | NoteItem,
  locale: Locale = 'en'
): Promise<{ readonly notes: readonly NoteItem[]; readonly works: readonly WorkItem[] }> {
  const content = await getPortfolioContent(db, locale);
  const allWorks = [...content.selectedWorks, ...content.archiveWorks];
  return {
    notes: rankRelatedItems(current, content.notes, 'notes'),
    works: rankRelatedItems(current, allWorks, 'works'),
  };
}

export async function getRelatedWorksForNotes(
  db: D1Database,
  notes: readonly NoteItem[],
  locale: Locale = 'en',
  limit = 3
): Promise<WorkItem[]> {
  if (!notes.length) return [];
  const index = await getWorksIndex(db, locale);
  const candidates = [...index.selectedWorks, ...index.archiveWorks];
  const scores = new Map<string, { item: WorkItem; score: number; date: string; index: number }>();
  for (const note of notes) {
    candidates.forEach((candidate, index) => {
      const score = scoreRelatedItem(note, candidate, 'works');
      if (score === null) return;
      const previous = scores.get(candidate.slug);
      if (!previous || score > previous.score) {
        scores.set(candidate.slug, { item: candidate, score, date: relatedDate(candidate), index });
      }
    });
  }
  return [...scores.values()]
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map((entry) => entry.item);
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

async function resolveNoteListAvailability(row: NoteRow, nowMs = Date.now()) {
  const [en, ja] = await Promise.all([
    resolveLocaleSummary(noteLocaleFields(row, 'en', false, nowMs)),
    resolveLocaleSummary(noteLocaleFields(row, 'ja', false, nowMs)),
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
    resolveLocaleDetail(workLocaleFields(row, locale, true, nowMs)),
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
    resolveLocaleDetail(noteLocaleFields(row, locale, true, nowMs)),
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
    const { noteCols, whereClause } = columnsForTier(tier);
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
    rows.map(async (row) => ({ row, ...(await resolveNoteListAvailability(row, nowMs)) }))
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
    ...(hasEnWorks ? [{ path: '/works' }] : []),
    ...(hasJaWorks ? [{ path: '/ja/works' }] : []),
    ...workEntries,
    ...(hasEnNotes ? [{ path: '/notes' }] : []),
    ...(hasJaNotes ? [{ path: '/ja/notes' }] : []),
    ...noteEntries,
    ...Array.from(topicPaths, (path) => ({ path })),
  ];
}
