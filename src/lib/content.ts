import { sanitizeRichHtml } from './html';

export type WorkKind = 'selected' | 'archive';

export interface WorkItem {
  readonly slug: string;
  readonly kind: WorkKind;
  readonly title: string;
  readonly discipline: string | null;
  readonly year: string;
  readonly thumbnailPath: string | null;
  readonly hasBody: boolean;
  readonly safeBodyHtml: string;
}

export interface NoteItem {
  readonly slug: string;
  readonly dateTime: string;
  readonly dateLabel: string;
  readonly title: string;
  readonly safeBodyHtml: string;
}

export interface PortfolioContent {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
  readonly notes: readonly NoteItem[];
}

interface WorkRow {
  slug: string;
  kind: WorkKind;
  title: string;
  discipline: string | null;
  year: string;
  thumbnail_path: string | null;
  body_html: string | null;
}

interface NoteRow {
  slug: string;
  published_date: string;
  date_label: string | null;
  title: string;
  body_html: string;
}

const NOTE_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatNoteDateLabel(publishedDate: string, dateLabel: string | null): string {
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
      return NOTE_DATE_FORMATTER.format(parsed);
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

function mapWorkRow(row: WorkRow): WorkItem {
  const safeBodyHtml = sanitizeRichHtml(row.body_html);
  return {
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    discipline: row.discipline && row.discipline.trim().length > 0 ? row.discipline.trim() : null,
    year: row.year,
    thumbnailPath: normalizeThumbnailPath(row.thumbnail_path),
    hasBody: safeBodyHtml.length > 0,
    safeBodyHtml,
  };
}

function mapNoteRow(row: NoteRow): NoteItem {
  return {
    slug: row.slug,
    dateTime: row.published_date,
    dateLabel: formatNoteDateLabel(row.published_date, row.date_label),
    title: row.title,
    safeBodyHtml: sanitizeRichHtml(row.body_html),
  };
}

export async function getPortfolioContent(db: D1Database): Promise<PortfolioContent> {
  const [selectedResult, archiveResult, notesResult] = await db.batch([
    db.prepare(
      "SELECT slug, kind, title, discipline, year, thumbnail_path, body_html FROM works WHERE published = 1 AND kind = 'selected' ORDER BY sort_order ASC, id ASC"
    ),
    db.prepare(
      "SELECT slug, kind, title, discipline, year, thumbnail_path, body_html FROM works WHERE published = 1 AND kind = 'archive' ORDER BY sort_order ASC, id ASC"
    ),
    db.prepare(
      'SELECT slug, published_date, date_label, title, body_html FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC'
    ),
  ]);

  const selectedWorks = ((selectedResult.results ?? []) as WorkRow[]).map(mapWorkRow);
  const archiveWorks = ((archiveResult.results ?? []) as WorkRow[]).map(mapWorkRow);
  const notes = ((notesResult.results ?? []) as NoteRow[]).map(mapNoteRow);

  return {
    selectedWorks,
    archiveWorks,
    notes,
  };
}

export async function getWorkBySlug(db: D1Database, slug: string): Promise<WorkItem | null> {
  const row = await db
    .prepare(
      'SELECT slug, kind, title, discipline, year, thumbnail_path, body_html FROM works WHERE slug = ?1 AND published = 1 LIMIT 1'
    )
    .bind(slug)
    .first<WorkRow>();

  if (!row) {
    return null;
  }

  return mapWorkRow(row);
}
