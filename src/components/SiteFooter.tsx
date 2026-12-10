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
        <a href="#top">{FOOTER_COPY.backToTopLabel}</a>
      </footer>
      <div class="footer-opening" aria-hidden="true" />
    </>
  );
}
