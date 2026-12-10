import { ABOUT_COPY } from '../data/portfolio';

export function AboutSection() {
  const [swipeModal, autoStory, rlseTs] = ABOUT_COPY.bioProjects;
  const [apgArticle, animArticle] = ABOUT_COPY.writingLinks;
  return (
    <section id="about">
      <h2>{ABOUT_COPY.heading}</h2>
      <div class="about-content">
        <p class="about-lead">{ABOUT_COPY.intro}</p>
        <div class="about-body">
          <h3>{ABOUT_COPY.teamLabHeading}</h3>
          {ABOUT_COPY.teamLabParagraphs.map((paragraph) => (
            <p>{paragraph}</p>
          ))}
          <h3>{ABOUT_COPY.independentHeading}</h3>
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
        </div>
        <aside class="now">
          <h3>{ABOUT_COPY.nowHeading}</h3>
          <time datetime={ABOUT_COPY.nowDateTime}>{ABOUT_COPY.nowDateLabel}</time>
          <p>{ABOUT_COPY.nowBody}</p>
        </aside>
      </div>
    </section>
  );
}
