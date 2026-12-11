import { linkAttributes } from '../lib/links';
import { getLocaleBundle, type Locale } from '../data/portfolio';
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs';

export interface SiteFooterProps {
  readonly breadcrumbs?: readonly BreadcrumbItem[];
  readonly locale?: Locale;
  readonly alternateHref?: string | null;
}

export function SiteFooter({ locale = 'en', alternateHref, breadcrumbs = [] }: SiteFooterProps) {
  const bundle = getLocaleBundle(locale);
  const footer = bundle.footer;

  return (
    <>
      <footer class="site-footer">
        <Breadcrumbs items={breadcrumbs} ariaLabel={bundle.breadcrumbAriaLabel} />
        <div>
          <h2>{footer.heading}</h2>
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
                <button
                  key={option.value}
                  type="button"
                  data-theme-value={option.value}
                  aria-pressed={option.value === 'system' ? 'true' : 'false'}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div class="footer-links">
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
      <div class="footer-opening" aria-hidden="true" />
    </>
  );
}
