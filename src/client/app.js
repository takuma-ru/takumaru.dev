const pin = document.querySelector('.pinned');
const frame = document.querySelector('.window');
const img = document.querySelector('.texture');
const surface = document.querySelector('.surface');
const header = document.querySelector('header');
const workNav = document.querySelector('.work-nav');
const topLink = document.querySelector('a[href="#top"]');
const windows = [...document.querySelectorAll('.wordmark, h2, .now h3, .footer-opening')];
const reduced = matchMedia('(prefers-reduced-motion:reduce)');

// Share the decoded full-size artwork between the banner and all masked surfaces.
async function finishArtTransition() {
  const transition = frame?.getAnimations().find((effect) => effect.transitionProperty === 'clip-path');
  if (transition) {
    await Promise.allSettled([transition.finished]);
  }
}

async function loadArtwork() {
  const root = document.documentElement;
  let objectURL;
  try {
    if (location.protocol === 'file:') {
      const local = new Image();
      local.src = 'background.webp';
      await local.decode();
      if (img) {
        img.src = local.src;
      }
      document.body.style.setProperty('--art', 'url("background.webp")');
      return;
    }
    const request = new XMLHttpRequest();
    request.open('GET', '/background.webp');
    request.responseType = 'blob';
    request.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        root.style.setProperty('--art-hidden', 100 * (1 - event.loaded / event.total) + '%');
      }
    };
    const blob = await new Promise((resolve, reject) => {
      request.onload = () => (request.status === 200 ? resolve(request.response) : reject());
      request.onerror = request.onabort = request.ontimeout = reject;
      request.send();
    });
    objectURL = URL.createObjectURL(blob);
    const full = new Image();
    full.src = objectURL;
    await full.decode();
    if (img) {
      img.src = objectURL;
    }
    document.body.style.setProperty('--art', `url("${objectURL}")`);
  } catch {
    // Keep the inline preview usable if the full artwork cannot be loaded.
    if (objectURL) {
      URL.revokeObjectURL(objectURL);
    }
  } finally {
    if (!reduced.matches && frame) {
      root.style.setProperty('--art-hidden', '0%');
      await finishArtTransition();
      root.classList.add('art-opening');
      await finishArtTransition();
    }
    if (document.readyState !== 'complete') {
      await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    }
    root.classList.remove('loading-art', 'art-opening');
    root.classList.add('logo-ready');
    root.style.removeProperty('--art-hidden');
  }
}

loadArtwork();

const collapsedHeight = pin
  ? parseFloat(getComputedStyle(pin).getPropertyValue('--strip-height'))
  : 0;

// Sample the CSS token for scroll effects driven by JavaScript.
const standardCurve = new Animation(
  new KeyframeEffect(null, [], {
    duration: 1,
    fill: 'both',
    easing: getComputedStyle(document.documentElement).getPropertyValue('--md-easing-standard').trim(),
  })
);

function standardProgress(progress) {
  standardCurve.currentTime = progress;
  return standardCurve.effect.getComputedTiming().progress;
}

const nativeCollapse =
  CSS.supports('animation-timeline:scroll(root)') && CSS.supports('animation-range:1px 2px');

let pendingFrame = 0;
let geometry;

function measure() {
  document.documentElement.style.setProperty('--device-pixel', `${1 / devicePixelRatio}px`);
  const restHeight = header ? header.getBoundingClientRect().height : 0;
  const collapseStart = workNav ? workNav.getBoundingClientRect().top + scrollY - restHeight : 0;
  pin?.style.setProperty('--collapse-start', `${collapseStart}px`);
  const artHeight = img?.offsetHeight || surface?.offsetHeight || 0;
  const artWidth = img?.offsetWidth || surface?.offsetWidth || 0;
  const containerWidth = frame ? frame.clientWidth : document.documentElement.clientWidth;
  geometry = {
    restHeight,
    collapseStart,
    maxScroll: Math.max(0, document.documentElement.scrollHeight - innerHeight),
    available: Math.max(0, artHeight - innerHeight),
    originX: (containerWidth - artWidth) / 2,
    headings: windows.map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        element,
        left: rect.left,
        top: rect.top + scrollY,
        bottom: rect.bottom + scrollY,
      };
    }),
  };
  scheduleDraw();
}

function scheduleDraw() {
  if (!pendingFrame) {
    pendingFrame = requestAnimationFrame(draw);
  }
}

function currentOriginY() {
  if (!geometry) {
    return 0;
  }
  const { restHeight, maxScroll, available } = geometry;
  const pageY = Math.min(maxScroll, Math.max(0, scrollY));
  const distance = Math.max(0, pageY - restHeight);
  const travel = Math.max(1, maxScroll - restHeight);
  const progress = reduced.matches ? 0 : Math.min(1, distance / travel);
  return -available * progress;
}

function alignDetailRefresh() {
  if (!detailRefresh || !geometry) {
    return;
  }
  const rect = detailRefresh.getBoundingClientRect();
  detailRefresh.style.backgroundPosition = `${geometry.originX - rect.left}px ${currentOriginY() - rect.top}px`;
}

function draw() {
  pendingFrame = 0;
  const { restHeight, collapseStart, maxScroll, originX, headings } = geometry;
  const minimum = Math.min(collapsedHeight, restHeight);
  const pageY = Math.min(maxScroll, Math.max(0, scrollY));
  const fixed = pageY >= restHeight;
  const frameTop = fixed ? 0 : restHeight - pageY;
  const originY = currentOriginY();
  if (!nativeCollapse) {
    pin?.style.setProperty('--banner-top', `${frameTop}px`);
    if (surface) {
      surface.style.transform = `translate3d(-50%, ${originY}px, 0)`;
    }
    if (img) {
      img.style.transform = `translate3d(-50%, ${originY - frameTop}px, 0)`;
    }
    if (pin) {
      const t = Math.min(1, Math.max(0, pageY - collapseStart) / Math.max(1, restHeight - minimum));
      pin.style.setProperty('--trim', `${(restHeight - minimum) * standardProgress(t)}px`);
    }
  }
  for (const { element, left, top, bottom } of headings) {
    if (bottom < pageY || top > pageY + innerHeight) {
      continue;
    }
    element.style.backgroundPosition = `${originX - left}px ${originY + pageY - top}px`;
  }
  alignDetailRefresh();
}

const detailSlot = document.querySelector('.detail-refresh-slot');
const detailRefresh = detailSlot?.querySelector('.detail-refresh');
const refreshLabel = pin?.querySelector('.refresh-label') ?? detailRefresh;
const refreshText = refreshLabel?.querySelector('[role="status"]');
const pullThreshold = 96;
let pullStart = null;
let pulling = false;
let armed = false;
let pullVibrationSent = false;
let refreshing = false;

function trackDetailReturn() {
  if (reduced.matches || !detailSlot?.classList.contains('returning') || detailSlot.offsetHeight === 0) {
    return;
  }
  alignDetailRefresh();
  requestAnimationFrame(trackDetailReturn);
}

function endPull() {
  document.removeEventListener('touchmove', movePull);
  pullStart = null;
  pulling = armed = false;
  pullVibrationSent = false;
  if (pin?.style.getPropertyValue('--pull-distance')) {
    pin.classList.add('returning');
    pin.style.removeProperty('--pull-distance');
  }
  if (detailSlot?.style.getPropertyValue('--detail-pull')) {
    const hadPull = parseFloat(detailSlot.style.getPropertyValue('--detail-pull')) > 0;
    detailSlot.style.removeProperty('--detail-pull');
    detailSlot.style.removeProperty('--detail-pull-progress');
    if (hadPull && !reduced.matches) {
      detailSlot.classList.add('returning');
      trackDetailReturn();
    } else {
      detailSlot.classList.remove('returning');
      alignDetailRefresh();
    }
  }
  refreshLabel?.classList.remove('visible');
}

function movePull(event) {
  if (event.touches.length !== 1 || scrollY > 0 || !event.cancelable) {
    return endPull();
  }
  const touch = event.touches[0];
  const dy = touch.clientY - pullStart.clientY;
  const dx = touch.clientX - pullStart.clientX;
  if (!pulling) {
    if (dy < 0 || Math.abs(dx) > Math.max(4, dy)) {
      return endPull();
    }
    if (dy === 0) {
      return;
    }
    pulling = true;
  }
  event.preventDefault();
  const wasArmed = armed;
  armed = dy >= pullThreshold;
  if (armed && !wasArmed && !pullVibrationSent) {
    pullVibrationSent = navigator.vibrate?.(15) === true;
  }
  const extra = Math.max(0, dy - pullThreshold);
  const stretch = Math.max(0, Math.min(dy, pullThreshold)) + 32 * Math.log1p(extra / 32);
  if (pin) {
    pin.classList.remove('returning');
    pin.style.setProperty('--pull-distance', `${stretch}px`);
  }
  if (detailSlot) {
    detailSlot.classList.remove('returning');
    detailSlot.style.setProperty('--detail-pull', `${stretch}px`);
    detailSlot.style.setProperty('--detail-pull-progress', `${Math.min(1, Math.max(0, dy / pullThreshold))}`);
  }
  refreshLabel.classList.toggle('visible', dy >= 8);
  refreshLabel.classList.toggle('ready', armed);
  const idleLabel = detailSlot ? 'Pull to refresh' : 'Pull down';
  const label = armed ? 'Release to refresh' : idleLabel;
  if (refreshText.textContent !== label) {
    refreshText.textContent = label;
  }
  alignDetailRefresh();
}

if (refreshLabel && refreshText) {
  document.addEventListener(
    'touchstart',
    (event) => {
      if (refreshing) {
        return;
      }
      endPull();
      if (
        scrollY > 0 ||
        event.touches.length !== 1 ||
        event.target.closest('a, button, input, textarea, select, summary, [contenteditable]')
      ) {
        return;
      }
      pullStart = event.touches[0];
      document.addEventListener('touchmove', movePull, { passive: false });
    },
    { passive: true }
  );

  pin?.addEventListener('transitionend', (event) => {
    if (event.propertyName === 'height') {
      pin.classList.remove('returning');
    }
  });

  detailSlot?.addEventListener('transitionend', (event) => {
    if (event.propertyName === 'height') {
      detailSlot.classList.remove('returning');
    }
  });

  document.addEventListener('touchcancel', endPull, { passive: true });

  document.addEventListener(
    'touchend',
    async (event) => {
      if (refreshing) {
        return;
      }
      refreshing = armed && !event.touches.length && scrollY <= 0;
      if (refreshing && !pullVibrationSent) {
        // The first touch may only grant user activation on release.
        navigator.vibrate?.(15);
      }
      endPull();
      if (!refreshing) {
        return;
      }
      const returningTarget = pin ?? detailSlot;
      const returning = returningTarget
        ?.getAnimations()
        .find((animation) => animation.transitionProperty === 'height');
      if (returning) {
        await Promise.allSettled([returning.finished]);
      }
      // Let the restored banner or collapsed slot paint before navigation starts.
      requestAnimationFrame(() => requestAnimationFrame(() => location.reload()));
    },
    { passive: true }
  );
}

let topFrame = 0;

function cancelTopScroll() {
  cancelAnimationFrame(topFrame);
  topFrame = 0;
}

for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
  addEventListener(type, cancelTopScroll, { passive: true });
}

topLink?.addEventListener('click', (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  if (location.hash !== '#top') {
    history.pushState(null, '', '#top');
  }
  const heading = document.querySelector('h1');
  heading?.focus({ preventScroll: true });
  cancelTopScroll();
  const from = scrollY;
  if (!from || reduced.matches) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  const durationMs = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--md-sys-motion-duration-medium4')
  );
  const start = performance.now();
  function step(now) {
    const progress = Math.min(1, Math.max(0, (now - start) / durationMs));
    window.scrollTo({ top: from * (1 - standardProgress(progress)), behavior: 'instant' });
    topFrame = progress < 1 ? requestAnimationFrame(step) : 0;
  }
  topFrame = requestAnimationFrame(step);
});

function initThumbnailFallbacks() {
  for (const thumbImg of document.querySelectorAll('.preview-box img, .archive-thumb img')) {
    const box = thumbImg.closest('.preview-box, .archive-thumb');
    const showFallback = () => {
      box?.classList.add('is-fallback');
      thumbImg.remove();
    };
    if (thumbImg.complete && thumbImg.naturalWidth === 0) {
      showFallback();
    } else {
      thumbImg.addEventListener('error', showFallback, { once: true });
    }
  }
}

function initWorkCarousel() {
  const carousel = document.querySelector('#selected-work-track');
  const list = carousel?.querySelector('.work-list');
  const prevBtn = document.querySelector('[data-carousel-prev]');
  const nextBtn = document.querySelector('[data-carousel-next]');
  if (!carousel || !list || !prevBtn || !nextBtn) {
    return;
  }

  const getScrollBehavior = () => (reduced.matches ? 'instant' : 'smooth');

  function getBounds() {
    const maxScroll = Math.max(0, carousel.scrollWidth - carousel.clientWidth);
    return {
      current: carousel.scrollLeft,
      maxScroll,
    };
  }

  function updateControls() {
    const { current, maxScroll } = getBounds();
    prevBtn.disabled = current <= 2;
    nextBtn.disabled = maxScroll <= 2 || current >= maxScroll - 2;
  }

  function getSnapPositions(maxScroll) {
    const listLeft = list.getBoundingClientRect().left;
    const positions = [];
    for (const item of list.children) {
      const offset = Math.min(
        maxScroll,
        Math.max(0, Math.round(item.getBoundingClientRect().left - listLeft))
      );
      if (positions.length === 0 || offset > positions[positions.length - 1] + 2) {
        positions.push(offset);
      }
    }
    return positions;
  }

  function step(direction) {
    const { current, maxScroll } = getBounds();
    if (maxScroll <= 2) {
      return;
    }
    const positions = getSnapPositions(maxScroll);
    let target = direction > 0 ? maxScroll : 0;
    if (direction > 0) {
      target = positions.find((pos) => pos > current + 2) ?? maxScroll;
    } else {
      for (let i = positions.length - 1; i >= 0; i -= 1) {
        if (positions[i] < current - 2) {
          target = positions[i];
          break;
        }
      }
    }
    carousel.scrollTo({ left: target, behavior: getScrollBehavior() });
  }

  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));

  carousel.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      carousel.scrollTo({ left: 0, behavior: getScrollBehavior() });
    } else if (event.key === 'End') {
      event.preventDefault();
      const { maxScroll } = getBounds();
      carousel.scrollTo({ left: maxScroll, behavior: getScrollBehavior() });
    }
  });

  carousel.addEventListener('scroll', updateControls, { passive: true });
  new ResizeObserver(updateControls).observe(carousel);
  new ResizeObserver(updateControls).observe(list);
  addEventListener('resize', updateControls);
  updateControls();
}

initThumbnailFallbacks();
initWorkCarousel();

addEventListener('scroll', scheduleDraw, { passive: true });
new ResizeObserver(measure).observe(document.body);
addEventListener('resize', measure);
document.fonts.ready.then(measure);
img?.addEventListener('load', measure);
reduced.addEventListener('change', scheduleDraw);
measure();
