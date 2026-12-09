import { ARCHIVE_ENTRIES, WORK_CARDS, type WorkCard } from '../data/portfolio';

function WorkCardItem({ card }: { readonly card: WorkCard }) {
  return (
    <li>
      <div class="preview-box" aria-hidden="true">
        <i />
      </div>
      <h3>{card.title}</h3>
      <p>
        {card.discipline} · {card.year}
      </p>
    </li>
  );
}

export function WorkSection() {
  return (
    <section id="work" aria-labelledby="work-title">
      <h2 id="work-title">Selected work</h2>
      <ul class="work-list">
        {WORK_CARDS.map((card) => (
          <WorkCardItem key={card.id} card={card} />
        ))}
      </ul>
      <details class="archive">
        <summary>Archive</summary>
        <ul>
          {ARCHIVE_ENTRIES.map((entry) => (
            <li key={`${entry.year}-${entry.title}`}>
              <time datetime={entry.year}>{entry.year}</time>
              {entry.title}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
