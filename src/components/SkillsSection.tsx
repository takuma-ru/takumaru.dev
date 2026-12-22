import { getEnglishHeadingLang, getLocaleBundle, type Locale } from '../data/portfolio';

export interface SkillsSectionProps {
  readonly locale?: Locale;
}

export function SkillsSection({ locale = 'en' }: SkillsSectionProps) {
  const skills = getLocaleBundle(locale).skills;
  const headingLang = getEnglishHeadingLang(locale);

  return (
    <section class="editorial" id="skills" aria-labelledby="skills-heading">
      <h2 id="skills-heading" lang={headingLang}>{skills.heading}</h2>
      <div class="skills-content">
        {skills.groups.map((group) => {
          const headingId = `${group.id}-heading`;
          return (
            <section class="skills-group" id={group.id} aria-labelledby={headingId} key={group.id}>
              <h3 id={headingId} lang={headingLang}>{group.category}</h3>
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
            {skills.asOfPrefix}
            <time datetime={skills.asOfDateTime}>{skills.asOfDateLabel}</time>
            {skills.asOfSuffix}
          </small>
        </p>
      </div>
    </section>
  );
}
