const sample = document.querySelector('[data-work-sample]');

if (sample) {
  const result = sample.querySelector('[data-result]');
  const select = sample.querySelector('select');
  const name = sample.querySelector('input[type=text]');
  const checks = [...sample.querySelectorAll('input[type=checkbox]')];
  const button = sample.querySelector('button');

  if (select) {
    const preview = () => { result.textContent = select.value; };
    select.addEventListener('change', preview);
    preview();
    select.disabled = false;
  } else if (name) {
    const preview = () => { result.textContent = name.value + result.dataset.suffix; };
    name.addEventListener('input', preview);
    preview();
    name.disabled = false;
  } else if (sample.dataset.workSample === 'dathra') {
    const increment = () => { result.textContent = String(Number(result.textContent) + 1); };
    const activate = () => {
      button.disabled = !checks[0].checked;
      if (button.disabled) button.removeEventListener('click', increment);
      else button.addEventListener('click', increment);
    };
    checks[0].addEventListener('change', activate);
    activate();
    checks[0].disabled = false;
  } else {
    const creatures = sample.querySelector('[data-creatures]');
    const populate = () => {
      const count = checks.filter(check => check.checked).length;
      creatures.textContent = '🐇 🐢 🐦'.split(' ').slice(0, count).join(' ');
      result.textContent = result.dataset.prefix + ' · ' + count;
    };
    for (const check of checks) {
      check.addEventListener('change', populate);
      check.disabled = false;
    }
    populate();
  }
}
