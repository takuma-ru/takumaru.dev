import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem } from '../lib/content';

export interface NotesSectionProps {
  readonly notes: readonly NoteItem[];
  readonly locale?: Locale;
}

export function NotesSection({ notes, locale = 'en' }: NotesSectionProps) {
  const bundle = getLocaleBundle(locale);

  return (
    <section class="editorial" id="notes" aria-labelledby="notes-heading">
      <h2 id="notes-heading">{bundle.notes.heading}</h2>
      <ul class="note-index">
        {notes.map((note) => {
          const noteHref = `${bundle.notesBasePath}/${encodeURIComponent(note.slug)}`;
          return (
            <li key={note.slug}>
              <time datetime={note.dateTime}>{note.dateLabel}</time>
              <h3>
                <a class="work-link" href={noteHref}>
                  {note.title}
                </a>
              </h3>
              <p class="note-summary">{note.summary}</p>
              <details>
                <summary>{bundle.notes.expandLabel}</summary>
                <div
                  class="rich-html note-body"
                  dangerouslySetInnerHTML={{ __html: note.safeBodyHtml }}
                />
                <p class="note-permalink-row">
                  <a class="work-link" href={noteHref}>
                    {bundle.notes.openNoteLabel}
                  </a>
                </p>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
