import {
  formatWorksCountLabel,
  getEnglishHeadingLang,
  getLocaleBundle,
  type Locale,
} from '../data/portfolio';
import type { WorkItem } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import { DetailPageShell } from './DetailPageShell';
import { WorkCardItem } from './WorkSection';

export interface WorksIndexPageProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
  readonly locale?: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
}

export function WorksIndexPage({
  selectedWorks,
  archiveWorks,
  locale = 'en',
  breadcrumbs,
  alternateHref,
}: WorksIndexPageProps) {
  const bundle = getLocaleBundle(locale);
  const headingLang = getEnglishHeadingLang(locale);
  const totalCount = selectedWorks.length + archiveWorks.length;

  return (
    <DetailPageShell
      locale={locale}
      backHref={bundle.homeWorkHref}
      backLabel={bundle.notFound.backToPortfolioLabel}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      sections={[]}
      header={
        <div class="work-detail-header">
          <h1 tabindex={-1} lang={headingLang}>{bundle.work.indexHeading}</h1>
          <p class="work-detail-meta">{formatWorksCountLabel(totalCount, locale)}</p>
        </div>
      }
    >
      <div id="work" class="work-detail-body works-index">
        {selectedWorks.length > 0 ? (
          <section aria-labelledby="selected-work-heading">
            <h2 id="selected-work-heading" lang={headingLang}>{bundle.work.heading}</h2>
            <ul class="work-grid">
              {selectedWorks.map((card) => (
                <WorkCardItem key={card.slug} card={card} worksBasePath={bundle.worksBasePath} />
              ))}
            </ul>
          </section>
        ) : null}
        {archiveWorks.length > 0 ? (
          <section aria-labelledby="archive-work-heading">
            <h2 id="archive-work-heading" lang={headingLang}>{bundle.work.archiveSummary}</h2>
            <ul class="work-grid">
              {archiveWorks.map((card) => (
                <WorkCardItem
                  key={card.slug}
                  card={card}
                  worksBasePath={bundle.worksBasePath}
                  loading="lazy"
                />
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </DetailPageShell>
  );
}
