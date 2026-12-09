import { EXPERIMENT_STUDIES, EXPERIMENT_STUDY } from '../data/portfolio';

export function ExperimentsSection() {
  return (
    <section class="editorial" id="experiments">
      <h2>{EXPERIMENT_STUDY.heading}</h2>
      <div class="experiment-list">
        <figure class="study">
          <figcaption>{EXPERIMENT_STUDY.title}</figcaption>
          <p>{EXPERIMENT_STUDY.description}</p>
          <div class="strip" aria-hidden="true" />
          <label for="crop">{EXPERIMENT_STUDY.label}</label>
          <input
            id="crop"
            type="range"
            min={EXPERIMENT_STUDY.min}
            max={EXPERIMENT_STUDY.max}
            value={EXPERIMENT_STUDY.defaultValue}
          />
        </figure>
        {EXPERIMENT_STUDIES.map((experiment) => (
          <article class="study study-entry" key={experiment.id}>
            <h3>{experiment.title}</h3>
            <p class="study-meta">{experiment.context}</p>
            <p>{experiment.takeaway}</p>
            <p class="study-links">
              <a class="work-link" href={experiment.sourceUrl} rel="noopener noreferrer">
                {experiment.sourceLabel}
              </a>
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
