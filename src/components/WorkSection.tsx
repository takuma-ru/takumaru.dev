import type { WorkItem } from '../lib/content';

export interface WorkSectionProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
}

function WorkCardItem({ card }: { readonly card: WorkItem }) {
  const meta = card.discipline ? `${card.discipline} · ${card.year}` : card.year;
  return (
    <li>
      <div class="preview-box" aria-hidden="true">
        <i />
      </div>
      <h3>
        {card.hasBody ? (
          <a class="work-link" href={`/works/${encodeURIComponent(card.slug)}`}>
            {card.title}
          </a>
        ) : (
          card.title
        )}
      </h3>
      <p>{meta}</p>
    </li>
  );
}

export function WorkSection({ selectedWorks, archiveWorks }: WorkSectionProps) {
  return (
    <section id="work" aria-labelledby="work-title">
      <h2 id="work-title">Selected work</h2>
      <ul class="work-list">
        {selectedWorks.map((card) => (
          <WorkCardItem key={card.slug} card={card} />
        ))}
      </ul>
      <details class="archive">
        <summary>Archive</summary>
        <ul>
          {archiveWorks.map((entry) => (
            <li key={entry.slug}>
              <time datetime={entry.year}>{entry.year}</time>
              {entry.hasBody ? (
                <a class="work-link" href={`/works/${encodeURIComponent(entry.slug)}`}>
                  {entry.title}
                </a>
              ) : (
                entry.title
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
