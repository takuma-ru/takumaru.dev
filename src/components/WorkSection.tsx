import type { WorkItem } from '../lib/content';

export interface WorkSectionProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
}

function WorkThumbnail({
  item,
  className,
  loading,
}: {
  readonly item: WorkItem;
  readonly className: string;
  readonly loading: 'eager' | 'lazy';
}) {
  const thumbClass = item.thumbnailPath ? `${className} has-thumb` : className;
  const thumbAttr = item.hasBody && item.thumbnailPath ? item.slug : undefined;
  const content = (
    <>
      <i />
      {item.thumbnailPath ? (
        <img src={item.thumbnailPath} alt="" loading={loading} decoding="async" />
      ) : null}
    </>
  );

  if (item.hasBody) {
    return (
      <a
        class={thumbClass}
        href={`/works/${encodeURIComponent(item.slug)}`}
        aria-label={item.title}
        data-work-thumb={thumbAttr}
      >
        {content}
      </a>
    );
  }

  return (
    <div class={thumbClass} aria-hidden="true">
      {content}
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
  const slugAttr = card.hasBody ? card.slug : undefined;
  return (
    <li>
      <h3 data-work-title={slugAttr}>
        <WorkTitle item={card} />
      </h3>
      <WorkThumbnail item={card} className="preview-box" loading="eager" />
      <p data-work-meta={slugAttr}>{meta}</p>
    </li>
  );
}

export function WorkSection({ selectedWorks, archiveWorks }: WorkSectionProps) {
  return (
    <section id="work" aria-labelledby="work-title">
      <div class="work-header">
        <h2 id="work-title" tabindex={-1}>Selected work</h2>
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
                item={entry}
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
