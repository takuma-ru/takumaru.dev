import { FOOTER_COPY } from '../data/portfolio';

export function SiteFooter() {
  return (
    <>
      <footer class="site-footer">
        <div>
          <h2>{FOOTER_COPY.heading}</h2>
          <ul aria-label={FOOTER_COPY.profilesAriaLabel}>
            {FOOTER_COPY.profiles.map((profile) => (
              <li key={profile.href}>
                <a class="work-link" href={profile.href} rel="me noopener noreferrer">
                  {profile.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div class="footer-meta">
          <div class="theme-control">
            <span class="theme-label" id="theme-control-label">
              {FOOTER_COPY.themeGroupLabel}
            </span>
            <div class="theme-segments" role="group" aria-labelledby="theme-control-label">
              {FOOTER_COPY.themeOptions.map((option) => (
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
          <a href="#top">{FOOTER_COPY.backToTopLabel}</a>
        </div>
      </footer>
      <div class="footer-opening" aria-hidden="true" />
    </>
  );
}
