import type { NoteItem, WorkItem } from '../lib/content';
import { AboutSection } from './AboutSection';
import { HeroBanner } from './HeroBanner';
import { NotesSection } from './NotesSection';
import { SiteFooter } from './SiteFooter';
import { WorkSection } from './WorkSection';

export interface PortfolioPageProps {
  readonly selectedWorks: readonly WorkItem[];
  readonly archiveWorks: readonly WorkItem[];
  readonly notes: readonly NoteItem[];
}

export function PortfolioPage({ selectedWorks, archiveWorks, notes }: PortfolioPageProps) {
  return (
    <>
      <HeroBanner />
      <WorkSection selectedWorks={selectedWorks} archiveWorks={archiveWorks} />
      <NotesSection notes={notes} />
      <AboutSection />
      <SiteFooter />
    </>
  );
}
