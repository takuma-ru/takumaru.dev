import { SKILLS_COPY } from '../data/portfolio';

export function SkillsSection() {
  return (
    <section class="editorial" id="skills" aria-labelledby="skills-heading">
      <h2 id="skills-heading">{SKILLS_COPY.heading}</h2>
      <div class="skills-content">
        {SKILLS_COPY.groups.map((group) => {
          const headingId = `${group.id}-heading`;
          return (
            <section class="skills-group" id={group.id} aria-labelledby={headingId} key={group.id}>
              <h3 id={headingId}>{group.category}</h3>
              <ul class="skills-items" aria-labelledby={headingId}>
                {group.items.map((item) => (
                  <li class="skills-item" key={item.name}>
                    <span class="skill-name">{item.name}</span>{' '}
                    <span class="skill-duration">{item.duration}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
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
