import { NOTES } from '../data/portfolio';

export function NotesSection() {
  return (
    <section class="editorial" id="notes">
      <h2>Notes</h2>
      <ul class="note-index">
        {NOTES.map((note) => (
          <li key={note.dateTime}>
            <time datetime={note.dateTime}>{note.dateLabel}</time>
            <details>
              <summary>{note.title}</summary>
              <p>{note.body}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
