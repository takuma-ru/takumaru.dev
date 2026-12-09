import { ABOUT_COPY } from '../data/portfolio';

export function AboutSection() {
  return (
    <section id="about">
      <h2>{ABOUT_COPY.heading}</h2>
      <div>
        <p>{ABOUT_COPY.intro}</p>
        <aside class="now">
          <h3>{ABOUT_COPY.nowHeading}</h3>
          <time datetime={ABOUT_COPY.nowDateTime}>{ABOUT_COPY.nowDateLabel}</time>
          <p>{ABOUT_COPY.nowBody}</p>
        </aside>
      </div>
    </section>
  );
}
