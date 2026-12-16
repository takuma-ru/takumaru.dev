import type { Child, PropsWithChildren } from 'hono/jsx';
import type { Locale } from '../data/portfolio';
import type { BreadcrumbItem } from './Breadcrumbs';
import type { DetailHeading } from '../lib/detail-outline';
import { DetailOutline } from './DetailOutline';
import { SearchEntry } from './SearchEntry';
import { SiteFooter } from './SiteFooter';

export interface DetailPageShellProps extends PropsWithChildren {
  readonly locale: Locale;
  readonly backHref: string;
  readonly backLabel: string;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref?: string | null;
  readonly sections: readonly DetailHeading[];
  readonly header: Child;
}

export function DetailPageShell({
  children,
  locale,
  backHref,
  backLabel,
  breadcrumbs,
  alternateHref,
  sections,
  header,
}: DetailPageShellProps) {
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
      <main class={`page-content work-detail${sections.length >= 2 ? ' detail-with-outline' : ''}`}>
        <nav class="work-detail-nav">
          <a href={backHref}>{backLabel}</a>
          <SearchEntry locale={locale} />
        </nav>
        <article>
          {header}
          <DetailOutline sections={sections} locale={locale} />
          <div class="detail-primary">{children}</div>
        </article>
      </main>
      <SiteFooter breadcrumbs={breadcrumbs} locale={locale} alternateHref={alternateHref} />
    </>
  );
}
