import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { WorkItem } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import type { DetailHeading } from '../lib/detail-outline';
import { DetailPageShell } from './DetailPageShell';
import { ShareActions } from './ShareActions';
import { SwipeModalDemoSection } from './SwipeModalDemoSection';
import { WorkExamples } from './WorkExamples';
import { RelatedNotesSection } from './RelatedContent';

export interface WorkDetailPageProps {
  readonly work: WorkItem;
  readonly nextWork?: WorkItem | null;
  readonly relatedNotes?: readonly import('../lib/content').NoteItem[];
  readonly sections: readonly DetailHeading[];
  readonly beforeOutlineIds: readonly string[];
  readonly afterOutlineIds: readonly string[];
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
  readonly highlightedDemoHtml?: string;
}

export function WorkDetailPage({
  work,
  nextWork,
  relatedNotes = [],
  sections,
  beforeOutlineIds,
  afterOutlineIds,
  locale = 'en',
  breadcrumbs,
  alternateHref,
  highlightedDemoHtml,
}: WorkDetailPageProps) {
  const bundle = getLocaleBundle(locale);
  const hasSwipeModalDemo = work.slug === 'vue-swipe-modal';

  return (
    <DetailPageShell
      locale={locale}
      backHref={bundle.worksBasePath}
      backLabel={bundle.work.backToWorkLabel}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      sections={sections}
      header={
        <div class="work-detail-header">
          <h1 tabindex={-1} data-work-title={work.slug}>{work.title}</h1>
          <p class="work-detail-meta" data-work-meta={work.slug}>
            {work.discipline ? `${work.discipline} · ` : null}
            <time datetime={work.year}>{work.year}</time>
          </p>
        </div>
      }
    >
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
        <SwipeModalDemoSection
          locale={locale}
          highlightedExampleHtml={highlightedDemoHtml}
          outlineIds={beforeOutlineIds}
        />
      ) : null}
      <div
        class="rich-html work-detail-body"
        dangerouslySetInnerHTML={{ __html: work.safeBodyHtml }}
      />
      <WorkExamples slug={work.slug} locale={locale} outlineIds={afterOutlineIds} />
      <RelatedNotesSection notes={relatedNotes} locale={locale} />
      <ShareActions
        url={`${bundle.worksBasePath}/${encodeURIComponent(work.slug)}`}
        title={work.title}
        locale={locale}
      />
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
    </DetailPageShell>
  );
}
