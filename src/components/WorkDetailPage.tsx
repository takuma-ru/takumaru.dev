import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { WorkItem } from '../lib/content';
import { type BreadcrumbItem, Breadcrumbs } from './Breadcrumbs';
import { SiteFooter } from './SiteFooter';
import { SwipeModalDemoSection } from './SwipeModalDemoSection';

export interface WorkDetailPageProps {
  readonly work: WorkItem;
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
}

export function WorkDetailPage({
  work,
  locale = 'en',
  breadcrumbs,
  alternateHref,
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
      <main class="work-detail">
        <div class="detail-topbar">
          <nav class="work-detail-nav">
            <a href={bundle.homeWorkHref}>{bundle.work.backToWorkLabel}</a>
          </nav>
          {alternateHref ? (
            <nav class="locale-nav" aria-label={bundle.languageNavLabel}>
              <a
                class="work-link"
                href={alternateHref}
                hreflang={bundle.alternateLocale}
                lang={bundle.alternateLocale}
              >
                {bundle.alternateLanguageName}
              </a>
            </nav>
          ) : null}
        </div>
        <Breadcrumbs items={breadcrumbs} ariaLabel={bundle.breadcrumbAriaLabel} />
        <article>
          <div class="work-detail-header">
            <h1 tabindex={-1} data-work-title={selectedSlug}>{work.title}</h1>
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
          {hasSwipeModalDemo ? <SwipeModalDemoSection locale={locale} /> : null}
          <div
            class="rich-html work-detail-body"
            dangerouslySetInnerHTML={{ __html: work.safeBodyHtml }}
          />
        </article>
      </main>
      <SiteFooter locale={locale} alternateHref={alternateHref} />
    </>
  );
}
