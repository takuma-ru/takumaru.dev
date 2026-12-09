import type { NoteItem } from '../lib/content';

export interface NotesSectionProps {
  readonly notes: readonly NoteItem[];
}

export function NotesSection({ notes }: NotesSectionProps) {
  return (
    <section class="editorial" id="notes">
      <h2>Notes</h2>
      <ul class="note-index">
        {notes.map((note) => (
          <li key={note.slug}>
            <time datetime={note.dateTime}>{note.dateLabel}</time>
            <details>
              <summary>{note.title}</summary>
              <div
                class="rich-html note-body"
                dangerouslySetInnerHTML={{ __html: note.safeBodyHtml }}
              />
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
