import { TopicLinks } from './NotesSection';
import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import type { DetailHeading } from '../lib/detail-outline';
import { DetailPageShell } from './DetailPageShell';

export interface NoteDetailPageProps {
  readonly sections: readonly DetailHeading[];
  readonly note: NoteItem;
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
}

export function NoteDetailPage({
  note,
  sections,
  locale = 'en',
  breadcrumbs,
  alternateHref,
}: NoteDetailPageProps) {
  const bundle = getLocaleBundle(locale);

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
      <div
        class="rich-html work-detail-body"
        dangerouslySetInnerHTML={{ __html: note.safeBodyHtml }}
      />
    </DetailPageShell>
  );
}
