import { SKILLS_COPY } from '../data/portfolio';

export function SkillsSection() {
  return (
    <section class="editorial" id="skills" aria-labelledby="skills-heading">
      <h2 id="skills-heading">{SKILLS_COPY.heading}</h2>
      <div class="skills-content">
        <dl class="skills-list">
          {SKILLS_COPY.groups.map((group) => (
            <div class="skills-group" key={group.range}>
              <dt>{group.range}</dt>
              <dd>{group.skills.join(', ')}</dd>
            </div>
          ))}
        </dl>
        <p class="skills-note">
          <small>
            {SKILLS_COPY.asOfPrefix}
            <time datetime={SKILLS_COPY.asOfDateTime}>{SKILLS_COPY.asOfDateLabel}</time>
            {SKILLS_COPY.asOfSuffix}
          </small>
        </p>
      </div>
    </section>
  );
}
