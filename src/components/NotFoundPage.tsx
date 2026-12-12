import { getLocaleBundle, type Locale } from '../data/portfolio';
import { SiteFooter } from './SiteFooter';

export interface NotFoundPageProps {
  readonly message?: string;
  readonly locale?: Locale;
}

export function NotFoundPage({ message, locale = 'en' }: NotFoundPageProps) {
  const bundle = getLocaleBundle(locale);
  const resolvedMessage = message ?? bundle.notFound.defaultMessage;

  return (
    <>
      <div class="surface" aria-hidden="true" />
      <main class="page-content work-detail">
        <nav class="work-detail-nav">
          <a href={bundle.homePath}>{bundle.notFound.backToPortfolioLabel}</a>
        </nav>
        <div class="work-detail-header">
          <div class="error-numerals" aria-hidden="true">404</div>
          <h1 tabindex={-1}>{bundle.notFound.title}</h1>
          <p class="work-detail-meta">{resolvedMessage}</p>
        </div>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
