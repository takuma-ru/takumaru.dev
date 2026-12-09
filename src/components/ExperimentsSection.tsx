import { EXPERIMENT_STUDY } from '../data/portfolio';

export function ExperimentsSection() {
  return (
    <section class="editorial" id="experiments">
      <h2>{EXPERIMENT_STUDY.heading}</h2>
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
    </section>
  );
}
