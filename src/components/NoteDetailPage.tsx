import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem } from '../lib/content';
import { type BreadcrumbItem, Breadcrumbs } from './Breadcrumbs';
import { SiteFooter } from './SiteFooter';

export interface NoteDetailPageProps {
  readonly note: NoteItem;
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
}

export function NoteDetailPage({
  note,
  locale = 'en',
  breadcrumbs,
  alternateHref,
}: NoteDetailPageProps) {
  const bundle = getLocaleBundle(locale);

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
      <main class="work-detail">
        <div class="detail-topbar">
          <nav class="work-detail-nav">
            <a href={bundle.homeNotesHref}>{bundle.notes.backToNotesLabel}</a>
          </nav>
          {alternateHref ? (
            <nav class="locale-nav" aria-label={bundle.languageNavLabel}>
              <a
                class="work-link"
                href={alternateHref}
                hreflang={bundle.alternateLocale}
                lang={bundle.alternateLocale}
              >
                {bundle.alternateLanguageName}
              </a>
            </nav>
          ) : null}
        </div>
        <Breadcrumbs items={breadcrumbs} ariaLabel={bundle.breadcrumbAriaLabel} />
        <article>
          <div class="work-detail-header">
            <h1 tabindex={-1}>{note.title}</h1>
            <p class="work-detail-meta">
              {bundle.notes.publishedLabel} <time datetime={note.dateTime}>{note.dateLabel}</time>
            </p>
          </div>
          <div
            class="rich-html work-detail-body"
            dangerouslySetInnerHTML={{ __html: note.safeBodyHtml }}
          />
        </article>
      </main>
      <SiteFooter locale={locale} alternateHref={alternateHref} />
    </>
  );
}
