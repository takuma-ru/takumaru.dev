import { LOCALE_BUNDLES, type Locale } from '../data/portfolio';
import { sanitizeRichHtml } from './html';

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
  readonly summary: string;
  readonly hasBody: boolean;
  readonly safeBodyHtml: string;
  readonly hasEn: boolean;
  readonly hasJa: boolean;
  readonly updatedAt: string | null;
  readonly externalUrls: readonly string[];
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
  title_ja?: string | null;
  discipline_ja?: string | null;
  thumbnail_alt_ja?: string | null;
  summary_ja?: string | null;
  body_html_ja?: string | null;
  published_ja?: number | null;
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
  summary?: string | null;
  body_html: string;
  date_label_ja?: string | null;
  title_ja?: string | null;
  summary_ja?: string | null;
  body_html_ja?: string | null;
  published_ja?: number | null;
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

const WORK_SELECT_COLUMNS =
  'slug, kind, title, discipline, year, thumbnail_path, thumbnail_alt, summary, body_html, title_ja, discipline_ja, thumbnail_alt_ja, summary_ja, body_html_ja, published_ja, updated_at';

const NOTE_SELECT_COLUMNS =
  `slug, published_date, date_label, title, summary, body_html, date_label_ja, title_ja, summary_ja, body_html_ja, published_ja, updated_at,
   (SELECT json_group_array(json_object('slug', t.slug, 'label', t.label, 'label_ja', t.label_ja) ORDER BY t.slug)
    FROM note_topics nt JOIN topics t ON nt.topic_slug = t.slug
    WHERE nt.note_id = notes.id AND t.published = 1) AS topics_json`;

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
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.startsWith('//') || /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)) {
    return null;
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function stripHtmlToText(rawHtml: string | null | undefined): string {
  if (!rawHtml) {
    return '';
  }
  return rawHtml
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSummaryText(
  explicitSummary: string | null | undefined,
  safeBodyHtml: string,
  fallbackText: string,
  maxLength = 160
): string {
  const source =
    explicitSummary && explicitSummary.trim().length > 0
      ? explicitSummary.trim()
      : stripHtmlToText(safeBodyHtml) || fallbackText.trim();
  if (source.length <= maxLength) {
    return source;
  }
  return `${source.slice(0, maxLength - 1).trimEnd()}…`;
}

export function extractExternalUrls(safeBodyHtml: string): readonly string[] {
  const urls = new Set<string>();
  const hrefRegex = /href="(https:\/\/[^"]+)"/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(safeBodyHtml)) !== null) {
    urls.add(match[1]);
  }
  return [...urls];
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

function hasPublishedJapaneseWork(row: WorkRow): boolean {
  return (
    row.published_ja === 1 &&
    Boolean(row.title_ja && row.title_ja.trim().length > 0) &&
    sanitizeRichHtml(row.body_html_ja).length > 0
  );
}

function hasPublishedEnglishWork(row: WorkRow): boolean {
  return row.title.trim().length > 0 && sanitizeRichHtml(row.body_html).length > 0;
}

function hasPublishedJapaneseNote(row: NoteRow): boolean {
  return (
    row.published_ja === 1 &&
    Boolean(row.title_ja && row.title_ja.trim().length > 0) &&
    sanitizeRichHtml(row.body_html_ja).length > 0
  );
}

function hasPublishedEnglishNote(row: NoteRow): boolean {
  return row.title.trim().length > 0 && sanitizeRichHtml(row.body_html).length > 0;
}

function mapWorkRow(row: WorkRow, locale: Locale): WorkItem {
  const hasEn = hasPublishedEnglishWork(row);
  const hasJa = hasPublishedJapaneseWork(row);
  const useJa = locale === 'ja' && hasJa;

  const title = useJa && row.title_ja ? row.title_ja.trim() : row.title.trim();
  const rawDiscipline = useJa ? row.discipline_ja ?? row.discipline : row.discipline;
  const discipline = rawDiscipline && rawDiscipline.trim().length > 0 ? rawDiscipline.trim() : null;
  const safeBodyHtml = sanitizeRichHtml(locale === 'ja' ? (hasJa ? row.body_html_ja : null) : row.body_html);
  const rawAlt = locale === 'ja' ? row.thumbnail_alt_ja : row.thumbnail_alt;
  const fallbackAlt = `${title} ${LOCALE_BUNDLES[locale].work.fallbackAltSuffix}`;
  const thumbnailAlt = rawAlt && rawAlt.trim().length > 0 ? rawAlt.trim() : fallbackAlt;
  const rawSummary = locale === 'ja' ? row.summary_ja : row.summary;
  const summary = buildSummaryText(
    rawSummary,
    safeBodyHtml,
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
    hasBody: safeBodyHtml.length > 0,
    safeBodyHtml,
    hasEn,
    hasJa,
    updatedAt: formatTimestampIso(row.updated_at),
    externalUrls: extractExternalUrls(safeBodyHtml),
  };
}

function localizeTopics(row: NoteRow, locale: Locale): TopicLink[] {
  const topics: TopicLabels[] = JSON.parse(row.topics_json);
  return topics.map((topic) => ({ slug: topic.slug, label: locale === 'ja' ? topic.label_ja : topic.label }));
}

function mapNoteRow(row: NoteRow, locale: Locale): NoteItem {
  const hasEn = hasPublishedEnglishNote(row);
  const hasJa = hasPublishedJapaneseNote(row);
  const useJa = locale === 'ja' && hasJa;

  const title = useJa && row.title_ja ? row.title_ja.trim() : row.title.trim();
  const rawDateLabel = useJa ? row.date_label_ja ?? null : row.date_label;
  const safeBodyHtml = sanitizeRichHtml(locale === 'ja' ? (hasJa ? row.body_html_ja : null) : row.body_html);
  const rawSummary = locale === 'ja' ? row.summary_ja : row.summary;
  const summary = buildSummaryText(rawSummary, safeBodyHtml, title);

  return {
    slug: row.slug,
    topics: localizeTopics(row, locale),
    dateTime: row.published_date,
    dateLabel: formatNoteDateLabel(row.published_date, rawDateLabel, locale),
    title,
    summary,
    hasBody: safeBodyHtml.length > 0,
    safeBodyHtml,
    hasEn,
    hasJa,
    updatedAt: formatTimestampIso(row.updated_at),
    externalUrls: extractExternalUrls(safeBodyHtml),
  };
}

export async function getPortfolioContent(
  db: D1Database,
  locale: Locale = 'en'
): Promise<PortfolioContent> {
  const [selectedResult, archiveResult, notesResult] = await db.batch([
    db.prepare(
      `SELECT ${WORK_SELECT_COLUMNS} FROM works WHERE published = 1 AND kind = 'selected' ORDER BY sort_order ASC, id ASC`
    ),
    db.prepare(
      `SELECT ${WORK_SELECT_COLUMNS} FROM works WHERE published = 1 AND kind = 'archive' ORDER BY sort_order ASC, id ASC`
    ),
    db.prepare(
      `SELECT ${NOTE_SELECT_COLUMNS} FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC`
    ),
  ]);

  const filterWorkForLocale = (row: WorkRow) =>
    locale === 'ja' ? hasPublishedJapaneseWork(row) : hasPublishedEnglishWork(row) || row.body_html === null;

  const selectedWorks = ((selectedResult.results ?? []) as WorkRow[])
    .filter(filterWorkForLocale)
    .map((row) => mapWorkRow(row, locale));

  const archiveWorks = ((archiveResult.results ?? []) as WorkRow[])
    .filter(filterWorkForLocale)
    .map((row) => mapWorkRow(row, locale));

  const notes = ((notesResult.results ?? []) as NoteRow[])
    .filter((row) => (locale === 'ja' ? hasPublishedJapaneseNote(row) : hasPublishedEnglishNote(row)))
    .map((row) => mapNoteRow(row, locale));

  return {
    selectedWorks,
    archiveWorks,
    notes,
  };
}

export async function getNextWork(db: D1Database, slug: string, locale: Locale) {
  // Rank only IDs, then load one candidate body for the publication check.
  const ranked = db.prepare(`
    WITH ordered AS (
      SELECT id, slug, row_number() OVER (
        ORDER BY CASE kind WHEN 'selected' THEN 0 ELSE 1 END, sort_order, id
      ) AS position FROM works WHERE published = 1
    )
    SELECT ${WORK_SELECT_COLUMNS} FROM works WHERE id = (
      SELECT candidate.id FROM ordered candidate JOIN ordered current ON current.slug = ?1
      WHERE candidate.id != current.id
      ORDER BY (candidate.position <= current.position), candidate.position LIMIT 1 OFFSET ?2
    )`);
  for (let offset = 0; ; offset++) {
    const row = await ranked.bind(slug, offset).first<WorkRow>();
    if (!row) return null;
    if (locale === 'ja' ? hasPublishedJapaneseWork(row) : hasPublishedEnglishWork(row)) {
      return mapWorkRow(row, locale);
    }
  }
}

export async function getWorkBySlug(
  db: D1Database,
  slug: string,
  locale: Locale = 'en'
): Promise<WorkItem | null> {
  const row = await db
    .prepare(`SELECT ${WORK_SELECT_COLUMNS} FROM works WHERE slug = ?1 AND published = 1 LIMIT 1`)
    .bind(slug)
    .first<WorkRow>();

  if (!row) {
    return null;
  }

  if (locale === 'ja' && !hasPublishedJapaneseWork(row)) {
    return null;
  }
  if (locale === 'en' && !hasPublishedEnglishWork(row)) {
    return null;
  }

  return mapWorkRow(row, locale);
}

export async function getNoteBySlug(
  db: D1Database,
  slug: string,
  locale: Locale = 'en'
): Promise<NoteItem | null> {
  const row = await db
    .prepare(`SELECT ${NOTE_SELECT_COLUMNS} FROM notes WHERE slug = ?1 AND published = 1 LIMIT 1`)
    .bind(slug)
    .first<NoteRow>();

  if (!row) {
    return null;
  }

  if (locale === 'ja' && !hasPublishedJapaneseNote(row)) {
    return null;
  }
  if (locale === 'en' && !hasPublishedEnglishNote(row)) {
    return null;
  }

  return mapNoteRow(row, locale);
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
  const result = await db
    .prepare(
      `SELECT ${WORK_SELECT_COLUMNS} FROM works WHERE published = 1 ORDER BY CASE kind WHEN 'selected' THEN 0 ELSE 1 END, sort_order ASC, id ASC`
    )
    .all<WorkRow>();

  const rows = (result.results ?? []) as WorkRow[];
  const filterEn = (row: WorkRow) => hasPublishedEnglishWork(row) || row.body_html === null;
  const filterJa = (row: WorkRow) => hasPublishedJapaneseWork(row);
  const hasEn = rows.some(filterEn);
  const hasJa = rows.some(filterJa);

  const visibleWorks = rows
    .filter((row) => (locale === 'ja' ? filterJa(row) : filterEn(row)))
    .map((row) => mapWorkRow(row, locale));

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
  const result = await db
    .prepare(
      `SELECT ${NOTE_SELECT_COLUMNS} FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC`
    )
    .all<NoteRow>();

  const rows = (result.results ?? []) as NoteRow[];
  const hasEn = rows.some(hasPublishedEnglishNote);
  const hasJa = rows.some(hasPublishedJapaneseNote);
  const notes = rows
    .filter((row) => (locale === 'ja' ? hasPublishedJapaneseNote(row) : hasPublishedEnglishNote(row)))
    .map((row) => mapNoteRow(row, locale));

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
  const [topicResult, notesResult] = await db.batch([
    db.prepare('SELECT slug, label, label_ja, description, description_ja FROM topics WHERE slug = ? AND published = 1').bind(slug),
    db.prepare(`SELECT ${NOTE_SELECT_COLUMNS} FROM notes
      WHERE published = 1 AND id IN (SELECT note_id FROM note_topics WHERE topic_slug = ?)
      ORDER BY published_date DESC, sort_order ASC, id DESC`).bind(slug),
  ]);
  const topic = topicResult.results[0] as unknown as TopicRow | undefined;
  if (!topic) return null;
  const rows = notesResult.results as unknown as NoteRow[];
  const notes = rows.filter(locale === 'ja' ? hasPublishedJapaneseNote : hasPublishedEnglishNote)
    .map((row) => mapNoteRow(row, locale));
  if (!notes.length) return null;
  return {
    label: locale === 'ja' ? topic.label_ja : topic.label,
    description: locale === 'ja' ? topic.description_ja : topic.description,
    hasEn: rows.some(hasPublishedEnglishNote),
    hasJa: rows.some(hasPublishedJapaneseNote),
    notes,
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
  const [worksResult, notesResult] = await db.batch([
    db.prepare(
      `SELECT ${WORK_SELECT_COLUMNS} FROM works WHERE published = 1 ORDER BY sort_order ASC, id ASC`
    ),
    db.prepare(
      `SELECT ${NOTE_SELECT_COLUMNS} FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC`
    ),
  ]);

  const workRows = (worksResult.results ?? []) as WorkRow[];
  const noteRows = (notesResult.results ?? []) as NoteRow[];

  const workEntries: PublicRouteEntry[] = [];
  const noteEntries: PublicRouteEntry[] = [];

  let hasEnWorks = false;
  let hasJaWorks = false;
  for (const row of workRows) {
    const encodedSlug = encodeURIComponent(row.slug);
    const updatedDate = extractIsoDate(row.updated_at);
    if (hasPublishedEnglishWork(row)) {
      hasEnWorks = true;
      workEntries.push({
        path: `/works/${encodedSlug}`,
        ...(updatedDate ? { lastmod: updatedDate } : {}),
      });
    } else if (row.body_html === null) {
      hasEnWorks = true;
    }
    if (hasPublishedJapaneseWork(row)) {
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
  for (const row of noteRows) {
    const encodedSlug = encodeURIComponent(row.slug);
    const noteDate = extractIsoDate(row.published_date);
    const updatedDate = extractIsoDate(row.updated_at);
    const lastmod = maxIsoDate([noteDate, updatedDate]);
    if (hasPublishedEnglishNote(row)) {
      hasEnNotes = true;
      for (const topic of localizeTopics(row, 'en')) topicPaths.add(topicPath(topic.slug, 'en'));
      noteEntries.push({
        path: `/notes/${encodedSlug}`,
        ...(lastmod ? { lastmod } : {}),
      });
    }
    if (hasPublishedJapaneseNote(row)) {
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
