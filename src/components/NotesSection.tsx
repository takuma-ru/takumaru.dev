import { formatViewAllNotesLabel, getEnglishHeadingLang, getLocaleBundle, type Locale } from '../data/portfolio';
import { topicPath, type NoteItem, type TopicLink } from '../lib/content';

export function TopicLinks({ topics, locale }: { topics: readonly TopicLink[]; locale: Locale }) {
  if (!topics.length) return null;
  return (
    <div class="note-topics" role="group" aria-label={locale === 'ja' ? 'トピック' : 'Topics'}>
      {topics.map((topic) => <a rel="tag" href={topicPath(topic.slug, locale)}>#{topic.label}</a>)}
    </div>
  );
}

export interface NoteListProps {
  readonly notes: readonly NoteItem[];
  readonly locale?: Locale;
  readonly headingTag?: 'h2' | 'h3';
}

export function NoteList({ notes, locale = 'en', headingTag = 'h3' }: NoteListProps) {
  const bundle = getLocaleBundle(locale);
  const HeadingTag = headingTag;

  return (
    <ul class="note-index">
      {notes.map((note) => {
        const noteHref = `${bundle.notesBasePath}/${encodeURIComponent(note.slug)}`;
        return (
          <li key={note.slug}>
            <time datetime={note.dateTime} data-note-date={note.dateLabel ? note.slug : undefined}>
              {note.dateLabel}
            </time>
            <HeadingTag data-note-title={note.slug}>
              <a class="work-link" href={noteHref}>
                {note.title}
              </a>
            </HeadingTag>
            <p class="note-summary">{note.summary}</p>
            <TopicLinks topics={note.topics} locale={locale} />
          </li>
        );
      })}
    </ul>
  );
}

export interface NotesSectionProps {
  readonly notes: readonly NoteItem[];
  readonly locale?: Locale;
  readonly totalCount?: number;
}

export function NotesSection({ notes, locale = 'en', totalCount }: NotesSectionProps) {
  const bundle = getLocaleBundle(locale);
  const headingLang = getEnglishHeadingLang(locale);
  const showAllLink = typeof totalCount === 'number' && totalCount > 0;

  return (
    <section class="editorial" id="notes" aria-labelledby="notes-heading">
      <h2 id="notes-heading" lang={headingLang}>{bundle.notes.heading}</h2>
      <div class="notes-content">
        <NoteList notes={notes} locale={locale} />
        {showAllLink ? (
          <p class="notes-more">
            <a class="work-link" href={bundle.notesBasePath}>
              {formatViewAllNotesLabel(totalCount, locale)}
            </a>
          </p>
        ) : null}
      </div>
    </section>
  );
}
