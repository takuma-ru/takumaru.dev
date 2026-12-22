import { getEnglishHeadingLang, getLocaleBundle, type Locale } from '../data/portfolio';
import { topicPath, type NoteItem, type TopicLink } from '../lib/content';

export function TopicLinks({ topics, locale }: { topics: readonly TopicLink[]; locale: Locale }) {
  if (!topics.length) return null;
  return (
    <div class="note-topics" role="group" aria-label={locale === 'ja' ? 'トピック' : 'Topics'}>
      {topics.map((topic) => <a rel="tag" href={topicPath(topic.slug, locale)}>#{topic.label}</a>)}
    </div>
  );
}

export interface NotesSectionProps {
  readonly notes: readonly NoteItem[];
  readonly locale?: Locale;
}

export function NotesSection({ notes, locale = 'en' }: NotesSectionProps) {
  const bundle = getLocaleBundle(locale);
  const headingLang = getEnglishHeadingLang(locale);

  return (
    <section class="editorial" id="notes" aria-labelledby="notes-heading">
      <h2 id="notes-heading" lang={headingLang}>{bundle.notes.heading}</h2>
      <ul class="note-index">
        {notes.map((note) => {
          const noteHref = `${bundle.notesBasePath}/${encodeURIComponent(note.slug)}`;
          return (
            <li key={note.slug}>
              <time datetime={note.dateTime} data-note-date={note.dateLabel ? note.slug : undefined}>
                {note.dateLabel}
              </time>
              <h3 data-note-title={note.slug}>
                <a class="work-link" href={noteHref}>
                  {note.title}
                </a>
              </h3>
              <p class="note-summary">{note.summary}</p>
              <TopicLinks topics={note.topics} locale={locale} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
