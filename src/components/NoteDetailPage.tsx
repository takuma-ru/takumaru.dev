import { TopicLinks } from './NotesSection';
import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem, RelatedNote, RelatedWork } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import type { DetailHeading } from '../lib/detail-outline';
import { DetailPageShell } from './DetailPageShell';
import { ShareActions } from './ShareActions';
import { RelatedNotesSection, RelatedWorksSection } from './RelatedContent';

export interface NoteDetailPageProps {
  readonly sections: readonly DetailHeading[];
  readonly note: NoteItem;
  readonly relatedNotes?: readonly RelatedNote[];
  readonly relatedWorks?: readonly RelatedWork[];
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
}

export function NoteDetailPage({
  note,
  relatedNotes = [],
  relatedWorks = [],
  sections,
  locale = 'en',
  breadcrumbs,
  alternateHref,
}: NoteDetailPageProps) {
  const bundle = getLocaleBundle(locale);
  const authorHref = locale === 'ja' ? '/ja/about' : '/about';

  return (
    <DetailPageShell
      locale={locale}
      backHref={bundle.notesBasePath}
      backLabel={bundle.notes.backToNotesLabel}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      sections={sections}
      header={
        <div class="work-detail-header">
          <h1 tabindex={-1} data-note-title={note.slug}>{note.title}</h1>
          <p class="work-detail-meta">
            {bundle.notes.publishedLabel}{' '}
            <time datetime={note.dateTime} data-note-date={note.dateLabel ? note.slug : undefined}>
              {note.dateLabel}
            </time>
          </p>
          <TopicLinks topics={note.topics} locale={locale} />
        </div>
      }
    >
      {note.thumbnailPath && (
        <div class="preview-box has-thumb" style={{ marginTop: '24px' }}>
          <img
            src={note.thumbnailPath}
            alt={note.thumbnailAlt}
            decoding="sync"
            fetchpriority="high"
          />
          <i aria-hidden="true" />
        </div>
      )}
      <div
        class="rich-html work-detail-body"
        dangerouslySetInnerHTML={{ __html: note.safeBodyHtml }}
      />
      <div class="note-meta-actions">
        <p class="note-author-byline">
          {locale === 'ja' ? '著者 ' : 'Written by '}
          <a rel="author" href={authorHref}>
            {bundle.authorName}
          </a>
        </p>
        <ShareActions
          url={`${bundle.notesBasePath}/${encodeURIComponent(note.slug)}`}
          title={note.title}
          locale={locale}
        />
      </div>
      <RelatedNotesSection notes={relatedNotes} locale={locale} />
      <RelatedWorksSection works={relatedWorks} locale={locale} />
    </DetailPageShell>
  );
}
