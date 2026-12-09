import type { WorkItem } from '../lib/content';

export interface WorkSectionProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
}

function WorkThumbnail({
  thumbnailPath,
  className,
  loading,
}: {
  readonly thumbnailPath: string | null;
  readonly className: string;
  readonly loading: 'eager' | 'lazy';
}) {
  return (
    <div class={thumbnailPath ? `${className} has-thumb` : className} aria-hidden="true">
      <i />
      {thumbnailPath ? (
        <img src={thumbnailPath} alt="" loading={loading} decoding="async" />
      ) : null}
    </div>
  );
}

function WorkTitle({ item }: { readonly item: WorkItem }) {
  if (item.hasBody) {
    return (
      <a class="work-link" href={`/works/${encodeURIComponent(item.slug)}`}>
        {item.title}
      </a>
    );
  }
  return <>{item.title}</>;
}

function WorkCardItem({ card }: { readonly card: WorkItem }) {
  const meta = card.discipline ? `${card.discipline} · ${card.year}` : card.year;
  return (
    <li>
      <WorkThumbnail thumbnailPath={card.thumbnailPath} className="preview-box" loading="eager" />
      <h3>
        <WorkTitle item={card} />
      </h3>
      <p>{meta}</p>
    </li>
  );
}

export function WorkSection({ selectedWorks, archiveWorks }: WorkSectionProps) {
  return (
    <section id="work" aria-labelledby="work-title">
      <div class="work-header">
        <h2 id="work-title">Selected work</h2>
        <div class="carousel-controls" role="group" aria-label="Selected work navigation">
          <button
            type="button"
            class="carousel-btn"
            data-carousel-prev
            aria-controls="selected-work-track"
            aria-label="Previous work"
            disabled
          >
            <span aria-hidden="true">←</span>
          </button>
          <button
            type="button"
            class="carousel-btn"
            data-carousel-next
            aria-controls="selected-work-track"
            aria-label="Next work"
            disabled={selectedWorks.length <= 1}
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
      <div
        id="selected-work-track"
        class="work-carousel"
        role="region"
        aria-roledescription="carousel"
        aria-label="Selected work"
        tabindex={0}
      >
        <ul class="work-list">
          {selectedWorks.map((card) => (
            <WorkCardItem key={card.slug} card={card} />
          ))}
        </ul>
      </div>
      <details class="archive">
        <summary>Archive</summary>
        <ul>
          {archiveWorks.map((entry) => (
            <li key={entry.slug}>
              <WorkThumbnail
                thumbnailPath={entry.thumbnailPath}
                className="archive-thumb"
                loading="lazy"
              />
              <div class="archive-meta">
                <time datetime={entry.year}>{entry.year}</time>
                <span class="archive-title">
                  <WorkTitle item={entry} />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
