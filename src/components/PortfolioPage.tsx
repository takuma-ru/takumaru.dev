import { AboutSection } from './AboutSection';
import { ExperimentsSection } from './ExperimentsSection';
import { HeroBanner } from './HeroBanner';
import { NotesSection } from './NotesSection';
import { SiteFooter } from './SiteFooter';
import { WorkSection } from './WorkSection';

export function PortfolioPage() {
  return (
    <>
      <HeroBanner />
      <WorkSection />
      <ExperimentsSection />
      <NotesSection />
      <AboutSection />
      <SiteFooter />
    </>
  );
}
