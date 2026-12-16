import type { Locale } from '../data/portfolio';
import type { DetailHeading } from '../lib/detail-outline';

export function DetailOutline({
  sections,
  locale,
}: {
  readonly sections: readonly DetailHeading[];
  readonly locale: Locale;
}) {
  if (sections.length < 2) return null;

  const label = locale === 'ja' ? '目次' : 'On this page';
  return (
    <nav class="detail-outline" aria-labelledby="detail-outline-label">
      <p id="detail-outline-label"><strong>{label}</strong></p>
      <ol role="list">
        {sections.map(({ id, label: sectionLabel }) => (
          <li key={id}><a href={'#' + id}>{sectionLabel}</a></li>
        ))}
      </ol>
    </nav>
  );
}
