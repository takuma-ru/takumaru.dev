import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem, WorkItem } from '../lib/content';
import { AboutSection } from './AboutSection';
import { HeroBanner } from './HeroBanner';
import { NotesSection } from './NotesSection';
import { SiteFooter } from './SiteFooter';
import { SkillsSection } from './SkillsSection';
import { WorkSection } from './WorkSection';

export interface PortfolioPageProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
  readonly notes: readonly NoteItem[];
  readonly locale?: Locale;
}

export function PortfolioPage({ selectedWorks, archiveWorks, notes, locale = 'en' }: PortfolioPageProps) {
  const bundle = getLocaleBundle(locale);
  const alternateHome = getLocaleBundle(bundle.alternateLocale).homePath;
  const publishedWorkSlugs = new Set(
    [...selectedWorks, ...archiveWorks].filter((work) => work.hasBody).map((work) => work.slug)
  );

  return (
    <>
      <div class="page-content">
        <HeroBanner locale={locale} />
        <WorkSection
          selectedWorks={selectedWorks}
          totalCount={selectedWorks.length + archiveWorks.length}
          locale={locale}
        />
        <NotesSection notes={notes.slice(0, 3)} totalCount={notes.length} locale={locale} />
        <AboutSection locale={locale} publishedWorkSlugs={publishedWorkSlugs} />
        <SkillsSection locale={locale} />
      </div>
      <SiteFooter locale={locale} alternateHref={alternateHome} />
    </>
  );
}
