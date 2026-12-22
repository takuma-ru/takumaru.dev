import { Button, ButtonIcon } from './Button';
import {
  formatViewAllWorksLabel,
  getEnglishHeadingLang,
  getLocaleBundle,
  type Locale,
} from '../data/portfolio';
import type { WorkItem } from '../lib/content';

export interface WorkSectionProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly totalCount?: number;
  readonly locale?: Locale;
}

function WorkThumbnail({
  item,
  className,
  loading,
  worksBasePath,
}: {
  readonly item: WorkItem;
  readonly className: string;
  readonly loading: 'eager' | 'lazy';
  readonly worksBasePath: string;
}) {
  const thumbClass = item.thumbnailPath ? `${className} has-thumb` : className;
  const thumbAttr = item.hasBody && item.thumbnailPath ? item.slug : undefined;
  const content = (
    <>
      <i aria-hidden="true" />
      {item.thumbnailPath ? (
        <img src={item.thumbnailPath} alt={item.thumbnailAlt} loading={loading} decoding="async" />
      ) : null}
    </>
  );

  if (item.hasBody) {
    return (
      <a
        class={thumbClass}
        href={`${worksBasePath}/${encodeURIComponent(item.slug)}`}
        aria-label={item.thumbnailPath ? undefined : item.title}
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

function WorkTitle({ item, worksBasePath }: { readonly item: WorkItem; readonly worksBasePath: string }) {
  if (item.hasBody) {
    return (
      <a class="work-link" href={`${worksBasePath}/${encodeURIComponent(item.slug)}`}>
        {item.title}
      </a>
    );
  }
  return <>{item.title}</>;
}

export function WorkCardItem({
  card,
  worksBasePath,
  loading = 'eager',
}: {
  readonly card: WorkItem;
  readonly worksBasePath: string;
  readonly loading?: 'eager' | 'lazy';
}) {
  const meta = card.discipline ? `${card.discipline} · ${card.year}` : card.year;
  const slugAttr = card.hasBody ? card.slug : undefined;
  return (
    <li id={`work-${card.slug}`}>
      <h3 data-work-title={slugAttr}>
        <WorkTitle item={card} worksBasePath={worksBasePath} />
      </h3>
      <WorkThumbnail item={card} className="preview-box" loading={loading} worksBasePath={worksBasePath} />
      <p data-work-meta={slugAttr}>{meta}</p>
    </li>
  );
}

export function WorkSection({ selectedWorks, totalCount, locale = 'en' }: WorkSectionProps) {
  const bundle = getLocaleBundle(locale);
  const headingLang = getEnglishHeadingLang(locale);
  const showAllLink = typeof totalCount === 'number' && totalCount > 0;

  return (
    <section id="work" aria-labelledby="work-title">
      <div class="work-header">
        <h2 id="work-title" tabindex={-1} lang={headingLang}>{bundle.work.heading}</h2>
        <div class="work-actions">
          <div class="carousel-controls" role="group" aria-label={bundle.work.controlsAriaLabel}>
            <Button
              variant="icon"
              data-carousel-prev
              aria-controls="selected-work-track"
              aria-label={bundle.work.prevLabel}
              disabled
            >
              <ButtonIcon name="previous" />
            </Button>
            <Button
              variant="icon"
              data-carousel-next
              aria-controls="selected-work-track"
              aria-label={bundle.work.nextLabel}
              disabled={selectedWorks.length <= 1}
            >
              <ButtonIcon name="next" />
            </Button>
          </div>
        </div>
      </div>
      <div
        id="selected-work-track"
        class="work-carousel"
        role="region"
        aria-roledescription="carousel"
        aria-label={bundle.work.carouselAriaLabel}
        tabindex={0}
      >
        <ul class="work-list">
          {selectedWorks.map((card) => (
            <WorkCardItem key={card.slug} card={card} worksBasePath={bundle.worksBasePath} />
          ))}
        </ul>
      </div>
      {showAllLink ? (
        <p class="works-more">
          <a class="work-link" href={bundle.worksBasePath}>
            {formatViewAllWorksLabel(totalCount, locale)}
          </a>
        </p>
      ) : null}
    </section>
  );
}
