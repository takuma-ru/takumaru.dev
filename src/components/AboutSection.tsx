import { linkAttributes } from '../lib/links';
import { getEnglishHeadingLang, getLocaleBundle, type Locale, type ProjectLink } from '../data/portfolio';

export interface AboutSectionProps {
  readonly locale?: Locale;
  readonly publishedWorkSlugs?: ReadonlySet<string>;
}

function renderBioProject(project: ProjectLink, publishedWorkSlugs?: ReadonlySet<string>) {
  const slug = project.href.slice(project.href.lastIndexOf('/') + 1);
  if (publishedWorkSlugs && !publishedWorkSlugs.has(slug)) {
    return project.label;
  }
  return (
    <a class="work-link" {...linkAttributes(project.href)}>
      {project.label}
    </a>
  );
}

function renderIntroWithHandle(intro: string) {
  const handle = 'takuma-ru';
  const index = intro.indexOf(handle);
  if (index === -1) {
    return intro;
  }
  return (
    <>
      {intro.slice(0, index)}
      <span class="nowrap">{handle}</span>
      {intro.slice(index + handle.length)}
    </>
  );
}

export function AboutSection({ locale = 'en', publishedWorkSlugs }: AboutSectionProps) {
  const about = getLocaleBundle(locale).about;
  const headingLang = getEnglishHeadingLang(locale);
  const [swipeModal, autoStory, rlseTs] = about.bioProjects;
  const [apgArticle, animArticle] = about.writingLinks;

  return (
    <section id="about" aria-labelledby="about-heading">
      <h2 id="about-heading" lang={headingLang}>{about.heading}</h2>
      <div class="about-content">
        <p class="about-lead">{renderIntroWithHandle(about.intro)}</p>
        <div class="about-body">
          <section
            class="about-subsection"
            id="professional-summary"
            aria-labelledby="professional-summary-heading"
          >
            <h3 id="professional-summary-heading" lang={headingLang}>{about.summaryHeading}</h3>
            {about.summaryParagraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </section>
          <section
            class="about-subsection"
            id="work-experience"
            aria-labelledby="work-experience-heading"
          >
            <h3 id="work-experience-heading" lang={headingLang}>{about.experienceHeading}</h3>
            <div class="experience-timeline">
              <p class="about-role">
                {about.experienceRole} · <time datetime={about.experiencePeriodIso}>{about.experiencePeriod}</time>
              </p>
              <p>{about.experienceParagraph}</p>
            </div>
          </section>
          <section
            class="about-subsection"
            id="independent-work"
            aria-labelledby="independent-work-heading"
          >
            <h3 id="independent-work-heading" lang={headingLang}>{about.independentHeading}</h3>
            <p>
              {about.interfaceLead}
              {renderBioProject(swipeModal, publishedWorkSlugs)}
              {about.interfaceDetail}
              <code>v-model</code>
              {about.interfaceEnd}
            </p>
            <p>
              {about.toolingLead}
              {renderBioProject(autoStory, publishedWorkSlugs)}
              {about.toolingMiddle}
              {renderBioProject(rlseTs, publishedWorkSlugs)}
              {about.toolingEnd}
            </p>
            <p>
              {about.writingLead}
              <a class="work-link" {...linkAttributes(apgArticle.href, 'noopener noreferrer')}>
                {apgArticle.label}
              </a>
              {about.writingMiddle}
              <a class="work-link" {...linkAttributes(animArticle.href, 'noopener noreferrer')}>
                {animArticle.label}
              </a>
              {about.writingEnd}
            </p>
          </section>
        </div>
      </div>
    </section>
  );
}
