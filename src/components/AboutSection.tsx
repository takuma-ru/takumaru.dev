import { ABOUT_COPY } from '../data/portfolio';

export function AboutSection() {
  const [swipeModal, autoStory, rlseTs] = ABOUT_COPY.bioProjects;
  const [apgArticle, animArticle] = ABOUT_COPY.writingLinks;
  return (
    <section id="about" aria-labelledby="about-heading">
      <h2 id="about-heading">{ABOUT_COPY.heading}</h2>
      <div class="about-content">
        <p class="about-lead">{ABOUT_COPY.intro}</p>
        <div class="about-body">
          <section
            class="about-subsection"
            id="professional-summary"
            aria-labelledby="professional-summary-heading"
          >
            <h3 id="professional-summary-heading">{ABOUT_COPY.summaryHeading}</h3>
            {ABOUT_COPY.summaryParagraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </section>
          <section
            class="about-subsection"
            id="work-experience"
            aria-labelledby="work-experience-heading"
          >
            <h3 id="work-experience-heading">{ABOUT_COPY.experienceHeading}</h3>
            <p class="about-role">
              {ABOUT_COPY.experienceRole} · <span>{ABOUT_COPY.experiencePeriod}</span>
            </p>
            <p>{ABOUT_COPY.experienceParagraph}</p>
          </section>
          <section
            class="about-subsection"
            id="independent-work"
            aria-labelledby="independent-work-heading"
          >
            <h3 id="independent-work-heading">{ABOUT_COPY.independentHeading}</h3>
            <p>
              {ABOUT_COPY.interfaceLead}
              <a class="work-link" href={swipeModal.href}>
                {swipeModal.label}
              </a>
              {ABOUT_COPY.interfaceDetail}
              <code>v-model</code>
              {ABOUT_COPY.interfaceEnd}
            </p>
            <p>
              {ABOUT_COPY.toolingLead}
              <a class="work-link" href={autoStory.href}>
                {autoStory.label}
              </a>
              {ABOUT_COPY.toolingMiddle}
              <a class="work-link" href={rlseTs.href}>
                {rlseTs.label}
              </a>
              {ABOUT_COPY.toolingEnd}
            </p>
            <p>
              {ABOUT_COPY.writingLead}
              <a class="work-link" href={apgArticle.href} rel="noopener noreferrer">
                {apgArticle.label}
              </a>
              {ABOUT_COPY.writingMiddle}
              <a class="work-link" href={animArticle.href} rel="noopener noreferrer">
                {animArticle.label}
              </a>
              .
            </p>
          </section>
        </div>
        <aside class="now" id="now" aria-labelledby="now-heading">
          <h3 id="now-heading">{ABOUT_COPY.nowHeading}</h3>
          <time datetime={ABOUT_COPY.nowDateTime}>{ABOUT_COPY.nowDateLabel}</time>
          <p>{ABOUT_COPY.nowBody}</p>
        </aside>
      </div>
    </section>
  );
}
