import { SearchEntry } from './SearchEntry';
import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { WorkItem } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import { SiteFooter } from './SiteFooter';
import { SwipeModalDemoSection } from './SwipeModalDemoSection';
import { WorkExamples } from './WorkExamples';

export interface WorkDetailPageProps {
  readonly work: WorkItem;
  readonly nextWork?: WorkItem | null;
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
  readonly highlightedDemoHtml?: string;
}

export function WorkDetailPage({
  work,
  nextWork,
  locale = 'en',
  breadcrumbs,
  alternateHref,
  highlightedDemoHtml,
}: WorkDetailPageProps) {
  const bundle = getLocaleBundle(locale);
  const selectedSlug = work.kind === 'selected' ? work.slug : undefined;
  const hasSwipeModalDemo = work.slug === 'vue-swipe-modal';

  return (
    <>
      <div class="surface" aria-hidden="true" />
      <div class="detail-refresh-slot">
        <span class="detail-refresh">
          <svg
            class="detail-refresh-arrow"
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 16 16"
            width="16"
            height="16"
          >
            <path
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M8 3v10m-4-4 4 4 4-4"
            />
          </svg>
          <span role="status" />
        </span>
      </div>
      <main class="page-content work-detail">
        <nav class="work-detail-nav">
          <a href={bundle.homeWorkHref}>{bundle.work.backToWorkLabel}</a>
          <SearchEntry locale={locale} />
        </nav>
        <article>
          <div class="work-detail-header">
            <h1 tabindex={-1} data-work-title={work.slug}>{work.title}</h1>
            <p class="work-detail-meta" data-work-meta={selectedSlug}>
              {work.discipline ? `${work.discipline} · ` : null}
              <time datetime={work.year}>{work.year}</time>
            </p>
          </div>
          {work.thumbnailPath && (
            <div
              class="preview-box has-thumb"
              style={{ marginTop: '24px' }}
              data-work-thumb={work.slug}
            >
              <img
                src={work.thumbnailPath}
                alt={work.thumbnailAlt}
                decoding="sync"
                fetchpriority="high"
              />
              <i aria-hidden="true" />
            </div>
          )}
          {hasSwipeModalDemo ? (
            <SwipeModalDemoSection locale={locale} highlightedExampleHtml={highlightedDemoHtml} />
          ) : null}
          <div
            class="rich-html work-detail-body"
            dangerouslySetInnerHTML={{ __html: work.safeBodyHtml }}
          />
          <WorkExamples slug={work.slug} locale={locale} />
          {nextWork && (
            <a class="next-work" href={`${bundle.worksBasePath}/${encodeURIComponent(nextWork.slug)}`}>
              <span>{locale === 'ja' ? '次の作品' : 'Next work'} →</span>
              <strong data-work-title={nextWork.slug}>{nextWork.title}</strong>
              {nextWork.thumbnailPath && (
                <span class="preview-box has-thumb" data-work-thumb={nextWork.slug}>
                  <img src={nextWork.thumbnailPath} alt="" loading="lazy" decoding="async" />
                </span>
              )}
            </a>
          )}
        </article>
      </main>
      <SiteFooter breadcrumbs={breadcrumbs} locale={locale} alternateHref={alternateHref} />
    </>
  );
}
