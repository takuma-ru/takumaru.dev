import { NoteList, TopicLinks } from './NotesSection';
import {
  formatNotesCountLabel,
  getEnglishHeadingLang,
  getLocaleBundle,
  type Locale,
} from '../data/portfolio';
import type { NoteItem, TopicLink } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import { DetailPageShell } from './DetailPageShell';

export interface NotesIndexPageProps {
  readonly notes: readonly NoteItem[];
  readonly topics: readonly TopicLink[];
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
}

export function NotesIndexPage({
  notes,
  topics,
  locale = 'en',
  breadcrumbs,
  alternateHref,
}: NotesIndexPageProps) {
  const bundle = getLocaleBundle(locale);
  const headingLang = getEnglishHeadingLang(locale);

  return (
    <DetailPageShell
      locale={locale}
      backHref={bundle.homeNotesHref}
      backLabel={bundle.notFound.backToPortfolioLabel}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      sections={[]}
      header={
        <div class="work-detail-header">
          <h1 tabindex={-1} lang={headingLang}>{bundle.notes.heading}</h1>
          <p class="work-detail-meta">{formatNotesCountLabel(notes.length, locale)}</p>
          <p class="work-detail-meta"><a href={locale === 'ja' ? '/ja/feed.xml' : '/feed.xml'}>{locale === 'ja' ? 'Atom フィード' : 'Atom feed'}</a></p>
          <TopicLinks topics={topics} locale={locale} />
        </div>
      }
    >
      <div id="notes" class="work-detail-body">
        <NoteList notes={notes} locale={locale} headingTag="h2" />
      </div>
    </DetailPageShell>
  );
}
