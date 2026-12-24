import { Button, ButtonIcon } from './Button';
import { SearchEntry } from './SearchEntry';
import { linkAttributes } from '../lib/links';
import { getEnglishHeadingLang, getLocaleBundle, type Locale } from '../data/portfolio';
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs';

export interface SiteFooterProps {
  readonly breadcrumbs?: readonly BreadcrumbItem[];
  readonly locale?: Locale;
  readonly alternateHref?: string | null;
}

export function SiteFooter({ locale = 'en', alternateHref, breadcrumbs = [] }: SiteFooterProps) {
  const bundle = getLocaleBundle(locale);
  const footer = bundle.footer;
  const headingLang = getEnglishHeadingLang(locale);
  const exploreLabel = locale === 'ja' ? 'サイト内のページ' : 'Explore';

  return (
    <>
      <footer class="site-footer">
        <Breadcrumbs items={breadcrumbs} ariaLabel={bundle.breadcrumbAriaLabel} />
        <nav class="site-navigation" aria-label={exploreLabel}>
          <h2>{exploreLabel}</h2>
          <ul>
            <li><a class="work-link" href={locale === 'ja' ? '/ja' : '/'}>{locale === 'ja' ? 'ホーム' : 'Home'}</a></li>
            <li><a class="work-link" href={locale === 'ja' ? '/ja/about' : '/about'}>{locale === 'ja' ? 'プロフィール' : 'About'}</a></li>
            <li><a class="work-link" href={locale === 'ja' ? '/ja/activity' : '/activity'}>{locale === 'ja' ? '活動' : 'Activity'}</a></li>
            <li><a class="work-link" href={bundle.worksBasePath}>{locale === 'ja' ? '制作実績' : 'Works'}</a></li>
            <li><a class="work-link" href={bundle.notesBasePath}>{locale === 'ja' ? 'ノート' : 'Notes'}</a></li>
          </ul>
        </nav>
        <div>
          <h2 lang={headingLang}>{footer.heading}</h2>
          <ul aria-label={footer.profilesAriaLabel}>
            {footer.profiles.map((profile) => (
              <li key={profile.href}>
                <a class="work-link" {...linkAttributes(profile.href, 'me noopener noreferrer')}>
                  {profile.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div class="footer-meta">
          <div class="theme-control">
            <span class="theme-label" id="theme-control-label">
              {footer.themeGroupLabel}
            </span>
            <div class="theme-segments" role="group" aria-labelledby="theme-control-label">
              {footer.themeOptions.map((option) => (
                <Button
                  key={option.value}
                  data-theme-value={option.value}
                  pressed={option.value === 'system'}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
          <div class="footer-links">
            <SearchEntry locale={locale} />
            {alternateHref ? (
              <a
                class="work-link"
                href={alternateHref}
                hreflang={bundle.alternateLocale}
                lang={bundle.alternateLocale}
              >
                {bundle.alternateLanguageName}
              </a>
            ) : null}
            <a href="#top">{footer.backToTopLabel}</a>
          </div>
        </div>
      </footer>
      <dialog id="site-search" class="site-search" closedby="any" aria-labelledby="search-heading">
        <form method="dialog">
          <h2 id="search-heading">{locale === 'ja' ? 'サイト内検索' : 'Search site'}</h2>
          <span class="site-search-icon" aria-hidden="true">
            <ButtonIcon name="search" />
          </span>
          <Button variant="icon" type="submit" aria-label={locale === 'ja' ? '閉じる' : 'Close'}>
            <ButtonIcon name="close" />
          </Button>
        </form>
        <input type="search" aria-labelledby="search-heading" autocomplete="off" spellcheck={false}
          placeholder={locale === 'ja' ? '作品、ノート、タグを検索' : 'Search works, notes and tags'} />
        <p role="status" />
        <ul />
      </dialog>
      <template id="search-retry-template">
        <Button>{locale === 'ja' ? '再試行' : 'Retry'}</Button>
      </template>
      <script type="module" src="/site-search.js" />
      <div class="footer-opening" aria-hidden="true" />
    </>
  );
}
