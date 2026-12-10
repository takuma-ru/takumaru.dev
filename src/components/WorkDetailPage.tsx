import type { WorkItem } from '../lib/content';
import { SiteFooter } from './SiteFooter';

export interface WorkDetailPageProps {
  readonly work: WorkItem;
}

export function WorkDetailPage({ work }: WorkDetailPageProps) {
  const meta = work.discipline ? `${work.discipline} · ${work.year}` : work.year;
  const selectedSlug = work.kind === 'selected' ? work.slug : undefined;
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
        <nav class="work-detail-nav">
          <a href="/#work">← Back to work</a>
        </nav>
        <article>
          <div class="work-detail-header">
            <h1 tabindex={-1} data-work-title={selectedSlug}>{work.title}</h1>
            <p class="work-detail-meta" data-work-meta={selectedSlug}>{meta}</p>
          </div>
          {work.thumbnailPath && (
            <div
              class="preview-box has-thumb"
              style={{ marginTop: '24px' }}
              aria-hidden="true"
              data-work-thumb={work.slug}
            >
              <img src={work.thumbnailPath} alt="" decoding="sync" fetchpriority="high" /><i />
            </div>
          )}
          <div
            class="rich-html work-detail-body"
            dangerouslySetInnerHTML={{ __html: work.safeBodyHtml }}
          />
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
