// Rounded horizontal path centres in the original 733-unit SVG viewBox.
// Each mask occupies the entire wordmark box, including its transparent space.
const centres = [18, 82, 158, 240, 347, 447, 511, 564, 633];
const logo = document.querySelector('.wordmark');
const glyphs = logo?.querySelectorAll('.wordmark-glyph') ?? [];
const numerals = document.querySelector('.error-numerals');
const surface = document.querySelector('.surface');
const enabled = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
const ripple = document.createElement('div');
ripple.className = 'art-ripple';
ripple.setAttribute('aria-hidden', 'true');

function attach() {
  if (!surface || !enabled.matches) return;
  surface.after(ripple);
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  let frame = 0;
  let point;

  function paint() {
    frame = 0;
    const logoBox = logo && point && logo.parentElement.contains(point.target) ? logo.getBoundingClientRect() : null;
    const numberBox = numerals && point?.target === numerals ? numerals.getBoundingClientRect() : null;
    if (point) {
      ripple.style.transform = `translate3d(${point.clientX - 120}px, ${point.clientY - 120}px, 0)`;
    }
    ripple.classList.toggle('active', Boolean(point));
    glyphs.forEach((glyph, index) => {
      let spread = 0;
      if (logoBox) {
        const dx = point.clientX - logoBox.left - centres[index] / 733 * logoBox.width;
        const dy = point.clientY - logoBox.top - logoBox.height * 0.65;
        spread = 1.6 * Math.max(0, 1 - Math.hypot(dx, dy) / logoBox.height);
      }
      glyph.toggleAttribute('data-near', spread > 0);
      if (spread > 0) glyph.style.setProperty('--spread', spread.toFixed(2) + 'px');
    });
    if (numberBox) {
      numerals.style.setProperty('--offset-x', (0.5 - (point.clientX - numberBox.left) / numberBox.width) * 32 + 'px');
      numerals.style.setProperty('--offset-y', (0.5 - (point.clientY - numberBox.top) / numberBox.height) * 24 + 'px');
    } else if (numerals) {
      numerals.style.removeProperty('--offset-x');
      numerals.style.removeProperty('--offset-y');
    }
  }

  function update(event) {
    point = event;
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function clear() {
    if (point) update(null);
  }

  document.addEventListener('pointermove', update, options);
  document.addEventListener('pointerdown', update, options);
  document.addEventListener('pointerup', event => { if (event.pointerType !== 'mouse') clear(); }, options);
  document.addEventListener('pointercancel', clear, options);
  document.documentElement.addEventListener('pointerleave', clear, options);
  window.addEventListener('scroll', clear, options);
  window.addEventListener('blur', clear, options);
  document.addEventListener('keydown', clear, options);
  enabled.addEventListener('change', () => {
    controller.abort();
    cancelAnimationFrame(frame);
    point = null;
    paint();
    ripple.remove();
  }, { once: true });
}

enabled.addEventListener('change', attach);
attach();
