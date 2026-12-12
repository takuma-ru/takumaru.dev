import { SearchEntry } from './SearchEntry';
import { TopicLinks } from './NotesSection';
import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import { SiteFooter } from './SiteFooter';

export interface NoteDetailPageProps {
  readonly sections: readonly { id: string; label: string }[];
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

  const outlineLabel = locale === 'ja' ? '目次' : 'On this page';
  return (
    <>
      <div class="surface" aria-hidden="true" />
      <div class="detail-refresh-slot">
        <span class="detail-refresh">
          <svg
            class="detail-refresh-arrow"
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 16 16"
            width="16"
            height="16"
          >
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M8 3v10m-4-4 4 4 4-4"
            />
          </svg>
          <span role="status" />
        </span>
      </div>
      <main class={sections.length ? "page-content work-detail note-with-outline" : "page-content work-detail"}>
        <nav class="work-detail-nav">
          <a href={bundle.homeNotesHref}>{bundle.notes.backToNotesLabel}</a>
          <SearchEntry locale={locale} />
        </nav>
        <article>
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
          {sections.length > 0 && (
            <nav class="note-outline" aria-labelledby="note-outline-label">
              <p id="note-outline-label"><strong>{outlineLabel}</strong></p>
              <ol role="list">
                {sections.map(({ id, label }) => <li key={id}><a href={'#' + id}>{label}</a></li>)}
              </ol>
            </nav>
          )}
          <div
            class="rich-html work-detail-body"
            dangerouslySetInnerHTML={{ __html: note.safeBodyHtml }}
          />
        </article>
      </main>
      <SiteFooter breadcrumbs={breadcrumbs} locale={locale} alternateHref={alternateHref} />
    </>
  );
}
