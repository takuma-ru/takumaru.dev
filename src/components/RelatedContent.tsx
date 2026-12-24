import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { RelatedNote, RelatedWork } from '../lib/content';

export function RelatedNotesSection({ notes, locale }: { readonly notes: readonly RelatedNote[]; readonly locale: Locale }) {
  if (!notes.length) return null;
  const bundle = getLocaleBundle(locale);
  return (
    <section class="related-content" aria-labelledby="related-notes-heading">
      <h2 id="related-notes-heading">{locale === 'ja' ? '関連するノート' : 'Related notes'}</h2>
      <ul class="related-content-list">
        {notes.map((note) => (
          <li key={note.slug}>
            <time datetime={note.dateTime}>{note.dateLabel}</time>
            <h3><a class="work-link" href={`${bundle.notesBasePath}/${encodeURIComponent(note.slug)}`}>{note.title}</a></h3>
            <p>{note.summary}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RelatedWorksSection({ works, locale }: { readonly works: readonly RelatedWork[]; readonly locale: Locale }) {
  if (!works.length) return null;
  const bundle = getLocaleBundle(locale);
  return (
    <section class="related-content" aria-labelledby="related-works-heading">
      <h2 id="related-works-heading">{locale === 'ja' ? '関連する制作実績' : 'Related work'}</h2>
      <ul class="related-content-list">
        {works.map((work) => (
          <li key={work.slug}>
            <h3><a class="work-link" href={`${bundle.worksBasePath}/${encodeURIComponent(work.slug)}`}>{work.title}</a></h3>
            <p>{work.summary}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
