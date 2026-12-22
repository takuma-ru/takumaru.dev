const bannerFrame = document.querySelector('.banner-frame');
const frame = document.querySelector('.window');
const img = document.querySelector('.texture');
const surface = document.querySelector('.surface');
const header = document.querySelector('header');
const workNav = document.querySelector('.work-nav');
const topLink = document.querySelector('a[href="#top"]');
const windows = [...document.querySelectorAll('.wordmark, .error-numerals, h2:not(.note-index h2), #about h3, #skills h3, .footer-opening, .detail-refresh-slot')];
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const forcedColors = matchMedia('(forced-colors:active)');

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
    const reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    if (!root.classList.contains('banner-skip-reveal') && !(reloaded && scrollY > 0) && !reduced.matches && frame) {
      root.style.setProperty('--art-hidden', '0%');
      await finishArtTransition();
      root.classList.add('art-opening');
      await finishArtTransition();
    }
    if (document.readyState !== 'complete') {
      await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    }
    root.classList.remove('loading-art', 'art-opening', 'banner-skip-reveal');
    root.classList.add('logo-ready');
    root.style.removeProperty('--art-hidden');
  }
}

loadArtwork();

function collapsedBannerHeight() {
  return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
}

// Sample the CSS token for scroll effects driven by JavaScript.
const standardCurve = new Animation(
  new KeyframeEffect(null, [], {
    duration: 1,
    fill: 'both',
    easing: getComputedStyle(document.documentElement).getPropertyValue('--md-easing-standard').trim() || 'cubic-bezier(.2, 0, 0, 1)',
  })
);

function standardProgress(progress) {
  standardCurve.currentTime = progress;
  return standardCurve.effect.getComputedTiming().progress;
}

const nativeCollapse =
  CSS.supports('animation-timeline:scroll(root)') && CSS.supports('animation-range:1px 2px');
const nativeExperienceGrowth =
  CSS.supports('view-timeline-name:--experience') &&
  CSS.supports('animation-range:entry-crossing 0% entry-crossing 100%');

const experience = nativeExperienceGrowth ? null : document.querySelector('.experience-timeline');

let pendingFrame = 0;
let geometry;

function measure() {
  document.documentElement.style.setProperty('--device-pixel', `${1 / devicePixelRatio}px`);
  const restHeight = header ? header.getBoundingClientRect().height : 0;
  const art = surface?.getBoundingClientRect();
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const overscan = Math.max(0, (art?.height ?? 0) - innerHeight);
  geometry = {
    restHeight,
    collapsedHeight: collapsedBannerHeight(),
    maxScroll,
    // Limit travel on very short routes as well as on tall viewports.
    artTravel: Math.min(96, 0.12 * innerHeight, 0.12 * maxScroll, overscan),
    originX: art?.left ?? 0,
  };
  scheduleDraw();
}

function scheduleDraw() {
  if (!pendingFrame) {
    pendingFrame = requestAnimationFrame(draw);
  }
}

function draw() {
  pendingFrame = 0;
  const { restHeight, collapsedHeight, maxScroll, artTravel, originX } = geometry;
  const pageY = Math.min(maxScroll, Math.max(0, scrollY));
  const progress = maxScroll && !reduced.matches && !forcedColors.matches ? pageY / maxScroll : 0;
  const originY = -artTravel * progress;
  // Read the current window positions together, including after deep links and layout shifts.
  const rects = windows.map((element) => element.getBoundingClientRect());
  const experienceRect = experience?.getBoundingClientRect();
  if (experienceRect && !reduced.matches) {
    const growth = (innerHeight * 0.78 - experienceRect.top) / Math.max(1, experienceRect.height);
    experience.style.setProperty('--growth', Math.max(0, Math.min(1, growth)));
  }
  const artTransform = `translate3d(-50%, ${originY}px, 0)`;
  if (surface) {
    surface.style.transform = artTransform;
  }
  if (img) {
    img.style.transform = artTransform;
  }
  if (bannerFrame && !nativeCollapse) {
    const trim = Math.min(Math.max(0, restHeight - collapsedHeight), Math.max(0, pageY - 2 * restHeight));
    bannerFrame.style.setProperty('--collapse-trim', `${trim}px`);
  }
  windows.forEach((element, index) => {
    const { left, top, bottom } = rects[index];
    if (bottom >= 0 && top <= innerHeight) {
      element.style.backgroundPosition = `${originX - left}px ${originY - top}px`;
    }
  });
}

const detailSlot = document.querySelector('.detail-refresh-slot');
const detailRefresh = detailSlot?.querySelector('.detail-refresh');
const refreshLabel = bannerFrame?.querySelector('.refresh-label') ?? detailRefresh;
const refreshText = refreshLabel?.querySelector('[role="status"]');
const pullThreshold = 96;
let pullStart = null;
let pulling = false;
let armed = false;
let pullVibrationSent = false;
let refreshing = false;

function endPull() {
  document.removeEventListener('touchmove', movePull);
  pullStart = null;
  pulling = armed = false;
  pullVibrationSent = false;
  if (bannerFrame?.style.getPropertyValue('--pull-distance')) {
    bannerFrame.classList.add('returning');
    bannerFrame.style.removeProperty('--pull-distance');
  }
  if (detailSlot?.style.getPropertyValue('--detail-pull')) {
    if (parseFloat(detailSlot.style.getPropertyValue('--detail-pull')) > 0) {
      detailSlot.classList.add('returning');
    }
    detailSlot.style.removeProperty('--detail-pull');
    detailSlot.style.removeProperty('--detail-pull-progress');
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
  if (bannerFrame) {
    bannerFrame.classList.remove('returning');
    bannerFrame.style.setProperty('--pull-distance', `${stretch}px`);
  }
  if (detailSlot) {
    detailSlot.classList.remove('returning');
    detailSlot.style.setProperty('--detail-pull', `${stretch}px`);
    detailSlot.style.setProperty('--detail-pull-progress', `${Math.min(1, Math.max(0, dy / pullThreshold))}`);
  }
  refreshLabel.classList.toggle('visible', dy >= 8);
  refreshLabel.classList.toggle('ready', armed);
  const isJa = document.documentElement.lang === 'ja';
  const idleLabel = detailSlot
    ? (isJa ? '引いて更新' : 'Pull to refresh')
    : (isJa ? '下に引く' : 'Pull down');
  const label = armed ? (isJa ? '離して更新' : 'Release to refresh') : idleLabel;
  if (refreshText.textContent !== label) {
    refreshText.textContent = label;
  }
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
        event.target.closest('a, button, input, textarea, select, summary, [contenteditable], dialog, [data-vsm-demo]')
      ) {
        return;
      }
      pullStart = event.touches[0];
      document.addEventListener('touchmove', movePull, { passive: false });
    },
    { passive: true }
  );

  bannerFrame?.addEventListener('transitionend', (event) => {
    if (event.propertyName === 'height') {
      bannerFrame.classList.remove('returning');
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
      const returningTarget = bannerFrame ?? detailSlot;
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

const exploreWorkLink = workNav?.querySelector('a[href="#work"]');
let scrollFrame = 0;

function cancelScrollAnimation() {
  cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
}

for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
  addEventListener(type, cancelScrollAnimation, { passive: true });
}

function scrollSmoothlyTo(targetTop) {
  cancelScrollAnimation();
  const from = scrollY;
  if (from === targetTop || reduced.matches) {
    window.scrollTo({ top: targetTop, behavior: 'instant' });
    return;
  }
  const durationMs = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--md-sys-motion-duration-medium4')
  );
  const start = performance.now();
  function step(now) {
    const progress = Math.min(1, Math.max(0, (now - start) / durationMs));
    window.scrollTo({
      top: from + (targetTop - from) * standardProgress(progress),
      behavior: 'instant',
    });
    scrollFrame = progress < 1 ? requestAnimationFrame(step) : 0;
  }
  scrollFrame = requestAnimationFrame(step);
}

function handleInPageAnchor(link, hash, focusSelector, getTargetTop) {
  link?.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const targetTop = getTargetTop();
    if (targetTop === null) {
      return;
    }
    event.preventDefault();
    if (location.hash !== hash) {
      history.pushState(null, '', hash);
    }
    document.querySelector(focusSelector)?.focus({ preventScroll: true });
    scrollSmoothlyTo(targetTop);
  });
}

handleInPageAnchor(topLink, '#top', 'h1', () => 0);
handleInPageAnchor(exploreWorkLink, '#work', '#work-title', () => {
  const workSection = document.querySelector('#work');
  if (!workSection) {
    return null;
  }
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  return Math.min(maxScroll, Math.max(0, workSection.getBoundingClientRect().top + scrollY - collapsedBannerHeight()));
});

function initThumbnailFallbacks() {
  for (const thumbImg of document.querySelectorAll('.preview-box img')) {
    const box = thumbImg.closest('.preview-box');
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

const RETURN_STATE_KEY = 'work-return-state';
const NOTE_RETURN_STATE_KEY = 'note-return-state';
const VT_HANDOFF_KEY = 'vt-navigation-handoff';
const VT_HANDOFF_MAX_AGE_MS = 30000;

function getPerfNavType() {
  const perfType =
    typeof performance?.getEntriesByType === 'function'
      ? performance.getEntriesByType('navigation')[0]?.type
      : undefined;
  if (perfType === 'reload') return 'reload';
  if (perfType === 'back_forward') return 'traverse';
  return 'push';
}

function sameDocumentUrl(urlA, urlB) {
  if (!urlA || !urlB) {
    return false;
  }
  try {
    const a = new URL(urlA, location.href);
    const b = new URL(urlB, location.href);
    return a.origin === b.origin && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
}

function normalizeSameOriginUrl(urlString) {
  if (!urlString) {
    return null;
  }
  try {
    const url = new URL(urlString, location.href);
    return url.origin === location.origin ? url.href : null;
  } catch {
    return null;
  }
}

function parseSlug(urlString, pattern) {
  if (!urlString) {
    return null;
  }
  try {
    const url = new URL(urlString, location.href);
    if (url.origin !== location.origin) {
      return null;
    }
    const match = pattern.exec(url.pathname);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function parseWorkSlug(urlString) {
  return parseSlug(urlString, /^\/(?:ja\/)?works\/([^/]+)$/);
}

function parseNoteSlug(urlString) {
  return parseSlug(urlString, /^\/(?:ja\/)?notes\/([^/]+)$/);
}

function getUrlLocale(urlString) {
  if (!urlString) {
    return null;
  }
  try {
    const url = new URL(urlString, location.href);
    if (url.origin !== location.origin) {
      return null;
    }
    return url.pathname === '/ja' || url.pathname.startsWith('/ja/') ? 'ja' : 'en';
  } catch {
    return null;
  }
}

function isSameLocale(urlA, urlB) {
  const localeA = getUrlLocale(urlA);
  const localeB = getUrlLocale(urlB);
  return Boolean(localeA && localeB && localeA === localeB);
}

function isHomeUrl(urlString) {
  if (!urlString) {
    return false;
  }
  try {
    const url = new URL(urlString, location.href);
    return url.origin === location.origin && (url.pathname === '/' || url.pathname === '/ja');
  } catch {
    return false;
  }
}

function isWorksIndexUrl(urlString) {
  if (!urlString) {
    return false;
  }
  try {
    const url = new URL(urlString, location.href);
    return url.origin === location.origin && (url.pathname === '/works' || url.pathname === '/ja/works');
  } catch {
    return false;
  }
}

function isWorkListUrl(urlString) {
  return isHomeUrl(urlString) || isWorksIndexUrl(urlString);
}

function isNotesIndexUrl(urlString) {
  if (!urlString) {
    return false;
  }
  try {
    const url = new URL(urlString, location.href);
    return url.origin === location.origin && (url.pathname === '/notes' || url.pathname === '/ja/notes');
  } catch {
    return false;
  }
}

function isTopicUrl(urlString) {
  if (!urlString) {
    return false;
  }
  try {
    const url = new URL(urlString, location.href);
    return url.origin === location.origin && /^\/(?:ja\/)?notes\/topics\/[^/]+$/.test(url.pathname);
  } catch {
    return false;
  }
}

function isNoteListUrl(urlString) {
  return isHomeUrl(urlString) || isNotesIndexUrl(urlString) || isTopicUrl(urlString);
}

function isListUrl(urlString) {
  return isWorkListUrl(urlString) || isNoteListUrl(urlString);
}

function escapeTransitionSlug(slug) {
  return slug.replace(/[^a-zA-Z0-9-]/g, (ch) => `_${ch.codePointAt(0).toString(16)}_`);
}

function toWorkTransitionName(kind, slug) {
  return `work-${kind}-${escapeTransitionSlug(slug)}`;
}

function toNoteTransitionName(kind, slug) {
  return `note-${kind}-${escapeTransitionSlug(slug)}`;
}

function isThumbReady(thumb) {
  if (!thumb || thumb.classList.contains('is-fallback')) {
    return false;
  }
  const thumbImg = thumb.querySelector('img');
  return Boolean(thumbImg && thumbImg.complete && thumbImg.naturalWidth > 0);
}

function canPairIncomingThumb(thumb) {
  if (!thumb || thumb.classList.contains('is-fallback')) {
    return false;
  }
  const thumbImg = thumb.querySelector('img');
  if (!thumbImg) {
    return false;
  }
  return !(thumbImg.complete && thumbImg.naturalWidth === 0);
}

function releaseVtGate() {
  window.__vtGateRelease?.();
}

function releaseVtGateAfterThumb(thumb) {
  const release = window.__vtGateRelease;
  if (!release) {
    return;
  }
  const thumbImg = thumb && !thumb.classList.contains('is-fallback') ? thumb.querySelector('img') : null;
  if (!thumbImg || (thumbImg.complete && thumbImg.naturalWidth === 0)) {
    release();
    return;
  }
  const finish = () => {
    if (thumbImg.complete && thumbImg.naturalWidth > 0 && typeof thumbImg.decode === 'function') {
      thumbImg.decode().catch(() => {}).finally(release);
      return;
    }
    release();
  };
  if (thumbImg.complete) {
    finish();
    return;
  }
  thumbImg.addEventListener('load', finish, { once: true });
  thumbImg.addEventListener('error', release, { once: true });
}

function isElementInTransitionViewport(el) {
  if (!el || el.closest('details:not([open])')) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) {
    return false;
  }
  const carousel = el.closest('.work-carousel');
  if (carousel) {
    const clip = carousel.getBoundingClientRect();
    const visibleWidth = Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left);
    if (visibleWidth < rect.width * 0.25) {
      return false;
    }
  }
  return true;
}

let activeTransitionEls = [];
let clickedWorkCard = null;
let clickedNoteItem = null;

function clearTransitionNames() {
  for (const el of activeTransitionEls) {
    el.style.viewTransitionName = '';
  }
  activeTransitionEls = [];
}

function activateTransitionTarget(el, transitionName, { incoming = false } = {}) {
  if (incoming) {
    el.classList.remove('text-reveal', 'is-revealed');
  }
  el.style.viewTransitionName = transitionName;
  activeTransitionEls.push(el);
}

function getCardTargets(container, slug) {
  if (!container || !slug) {
    return { thumb: null, title: null, meta: null };
  }
  const escaped = CSS.escape(slug);
  return {
    thumb: container.querySelector(`[data-work-thumb="${escaped}"]`),
    title: container.querySelector(`[data-work-title="${escaped}"]`),
    meta: container.querySelector(`[data-work-meta="${escaped}"]`),
  };
}

function findHomeTargetsForSlug(slug) {
  const escaped = CSS.escape(slug);
  const items = [
    ...document.querySelectorAll(`.work-list > li:has([data-work-title="${escaped}"], [data-work-thumb="${escaped}"])`),
    ...document.querySelectorAll(`.work-grid > li:has([data-work-title="${escaped}"], [data-work-thumb="${escaped}"])`),
  ];
  for (const item of items) {
    const targets = getCardTargets(item, slug);
    if (
      isElementInTransitionViewport(targets.thumb) ||
      isElementInTransitionViewport(targets.title) ||
      isElementInTransitionViewport(targets.meta)
    ) {
      return { item, ...targets };
    }
  }
  return { item: null, thumb: null, title: null, meta: null };
}

function assignWorkTransitionNames(slug, { thumb, title, meta }, { incoming = false } = {}) {
  clearTransitionNames();
  if (!slug) {
    return { thumbNamed: false, titleNamed: false, metaNamed: false };
  }
  const thumbEligible = Boolean(
    thumb &&
    thumb.dataset.workThumb === slug &&
    isElementInTransitionViewport(thumb) &&
    (incoming ? canPairIncomingThumb(thumb) : isThumbReady(thumb))
  );
  const titleEligible = Boolean(
    title &&
    title.dataset.workTitle === slug &&
    title.textContent?.trim() &&
    isElementInTransitionViewport(title)
  );
  const metaEligible = Boolean(
    meta &&
    meta.dataset.workMeta === slug &&
    meta.textContent?.trim() &&
    isElementInTransitionViewport(meta)
  );

  const pairs = [
    ['thumb', thumbEligible ? thumb : null],
    ['title', titleEligible ? title : null],
    ['meta', metaEligible ? meta : null],
  ];

  for (const [kind, el] of pairs) {
    if (!el) {
      continue;
    }
    activateTransitionTarget(el, toWorkTransitionName(kind, slug), { incoming });
  }

  if (incoming && (thumbEligible || titleEligible || metaEligible)) {
    const detailHeader = title?.closest('.work-detail-header') ?? meta?.closest('.work-detail-header');
    detailHeader?.classList.add('is-vt-paired');
    const detailBody =
      thumb?.closest('.work-detail-body') ??
      title?.closest('.work-detail-body') ??
      meta?.closest('.work-detail-body');
    detailBody?.classList.add('is-vt-paired');
  }

  return { thumbNamed: thumbEligible, titleNamed: titleEligible, metaNamed: metaEligible };
}

function getNoteTargets(container, slug) {
  if (!container || !slug) {
    return { title: null, date: null };
  }
  const escaped = CSS.escape(slug);
  return {
    title: container.querySelector(`[data-note-title="${escaped}"]`),
    date: container.querySelector(`[data-note-date="${escaped}"]`),
  };
}

function findHomeNoteTargets(slug) {
  const escaped = CSS.escape(slug);
  const items = document.querySelectorAll(
    `#notes li:has([data-note-title="${escaped}"], [data-note-date="${escaped}"])`
  );
  for (const item of items) {
    const targets = getNoteTargets(item, slug);
    if (isElementInTransitionViewport(targets.title) || isElementInTransitionViewport(targets.date)) {
      return { item, ...targets };
    }
  }
  return { item: null, title: null, date: null };
}

function assignNoteTransitionNames(slug, { title, date }, { incoming = false } = {}) {
  clearTransitionNames();
  if (!slug) {
    return { titleNamed: false, dateNamed: false };
  }
  const titleEligible = Boolean(
    title &&
    title.dataset.noteTitle === slug &&
    title.textContent?.trim() &&
    isElementInTransitionViewport(title)
  );
  const dateEligible = Boolean(
    date &&
    date.dataset.noteDate === slug &&
    date.textContent?.trim() &&
    isElementInTransitionViewport(date)
  );

  for (const [kind, el] of [
    ['title', titleEligible ? title : null],
    ['date', dateEligible ? date : null],
  ]) {
    if (!el) {
      continue;
    }
    activateTransitionTarget(el, toNoteTransitionName(kind, slug), { incoming });
  }

  if (incoming && (titleEligible || dateEligible)) {
    const detailHeader = title?.closest('.work-detail-header') ?? date?.closest('.work-detail-header');
    detailHeader?.classList.add('is-vt-paired');
  }
  return { titleNamed: titleEligible, dateNamed: dateEligible };
}

function readStorageState(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorageState(key, state) {
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function clearStorageState(key) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function readReturnState() {
  return readStorageState(RETURN_STATE_KEY);
}

function writeReturnState(state) {
  writeStorageState(RETURN_STATE_KEY, state);
}

function clearReturnState() {
  clearStorageState(RETURN_STATE_KEY);
}

function consumeValidatedHandoff({ allowBfcache = false } = {}) {
  const handoff = readStorageState(VT_HANDOFF_KEY);
  clearStorageState(VT_HANDOFF_KEY);
  if (!handoff || typeof handoff !== 'object') {
    return null;
  }
  const validType =
    handoff.navigationType === 'push' ||
    handoff.navigationType === 'replace' ||
    handoff.navigationType === 'traverse';
  const age = typeof handoff.ts === 'number' && Number.isFinite(handoff.ts) ? Date.now() - handoff.ts : Infinity;
  if (
    !validType ||
    typeof handoff.from !== 'string' ||
    typeof handoff.to !== 'string' ||
    age < -1000 ||
    age > VT_HANDOFF_MAX_AGE_MS ||
    !sameDocumentUrl(handoff.to, location.href) ||
    sameDocumentUrl(handoff.from, handoff.to) ||
    !isSameLocale(location.href, handoff.from)
  ) {
    return null;
  }
  if (!allowBfcache) {
    const perfNavType = getPerfNavType();
    if (perfNavType === 'reload') {
      return null;
    }
    const typeMatches =
      perfNavType === 'traverse'
        ? handoff.navigationType === 'traverse'
        : handoff.navigationType !== 'traverse';
    if (!typeMatches) {
      return null;
    }
  }
  return {
    from: { url: handoff.from },
    entry: { url: handoff.to },
    navigationType: handoff.navigationType,
  };
}

function restoreHomeWorkTarget(fromSlug, navType) {
  const saved = readReturnState();
  const currentLocale = getUrlLocale(location.href);
  const matchedSaved = saved?.slug === fromSlug && (!saved?.locale || saved.locale === currentLocale) ? saved : null;
  clearReturnState();

  const escaped = CSS.escape(fromSlug);
  const thumbMatch = document.querySelector(`[data-work-thumb="${escaped}"]`);
  const titleMatch = document.querySelector(`[data-work-title="${escaped}"]`);
  const metaMatch = document.querySelector(`[data-work-meta="${escaped}"]`);
  const worksPrefix = document.documentElement.lang === 'ja' ? '/ja/works/' : '/works/';
  const fallbackLink = document.querySelector(`#work a[href="${worksPrefix}${encodeURIComponent(fromSlug)}"]`);
  const match = thumbMatch ?? titleMatch ?? fallbackLink;
  const cardLi = match?.closest('li') ?? null;
  const sameOriginList = !matchedSaved?.fromPath || matchedSaved.fromPath === location.pathname;

  if (thumbMatch) {
    const thumbImg = thumbMatch.querySelector('img');
    if (thumbImg) {
      if (thumbImg.loading === 'lazy') {
        thumbImg.loading = 'eager';
      }
      thumbImg.decoding = 'sync';
      thumbImg.fetchPriority = 'high';
    }
  }

  const carousel = document.querySelector('#selected-work-track');
  if (carousel) {
    if (sameOriginList && matchedSaved && matchedSaved.carouselScrollLeft > 0) {
      carousel.scrollTo({ left: matchedSaved.carouselScrollLeft, behavior: 'instant' });
    } else if (match?.closest('.work-carousel') && cardLi) {
      const cardLeft = cardLi.offsetLeft;
      const cardWidth = cardLi.offsetWidth;
      const viewWidth = carousel.clientWidth;
      if (cardLeft < carousel.scrollLeft || cardLeft + cardWidth > carousel.scrollLeft + viewWidth) {
        carousel.scrollTo({ left: Math.max(0, cardLeft - (viewWidth - cardWidth) / 2), behavior: 'instant' });
      }
    }
    carousel.dispatchEvent(new Event('scroll'));
  }

  if (
    matchedSaved &&
    sameOriginList &&
    matchedSaved.scrollY > 0 &&
    (navType === 'traverse' || location.hash === '#work' || isWorksIndexUrl(location.href))
  ) {
    if (navType !== 'traverse' || scrollY === 0) {
      window.scrollTo({ top: matchedSaved.scrollY, behavior: 'instant' });
    }
  } else if (location.hash && scrollY === 0) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    target?.scrollIntoView({ behavior: 'instant' });
  }

  const shouldScrollCard = matchedSaved ? matchedSaved.fromCard !== false || location.hash === '#work' : true;
  if (shouldScrollCard && cardLi && (sameOriginList || isWorksIndexUrl(location.href))) {
    const rect = cardLi.getBoundingClientRect();
    if (rect.bottom > innerHeight || rect.top < collapsedBannerHeight()) {
      cardLi.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  measure();
  draw();
  return {
    thumb: thumbMatch?.hasAttribute('data-work-thumb') ? thumbMatch : null,
    title: titleMatch?.hasAttribute('data-work-title') ? titleMatch : null,
    meta: metaMatch?.hasAttribute('data-work-meta') ? metaMatch : null,
  };
}

let preparedHomeReturn = false;
let preparedNoteReturn = null;

function prepareHomeReturn(fromSlug, navType) {
  if (preparedHomeReturn) {
    const escaped = CSS.escape(fromSlug);
    return {
      thumb: document.querySelector(`[data-work-thumb="${escaped}"]`),
      title: document.querySelector(`[data-work-title="${escaped}"]`),
      meta: document.querySelector(`[data-work-meta="${escaped}"]`),
    };
  }
  preparedHomeReturn = true;
  return restoreHomeWorkTarget(fromSlug, navType);
}

function isValidWorkReturn(fromSlug, navType) {
  if (!fromSlug || navType === 'reload') {
    return false;
  }
  if (navType === 'traverse') {
    return isWorkListUrl(location.href);
  }
  if (isHomeUrl(location.href)) {
    return location.hash === '#work';
  }
  return isWorksIndexUrl(location.href);
}

function isValidNoteReturn(fromSlug, navType) {
  if (!fromSlug || navType === 'reload') {
    return false;
  }
  if (navType === 'traverse') {
    return isNoteListUrl(location.href);
  }
  if (isHomeUrl(location.href)) {
    return location.hash === '#notes';
  }
  return isNotesIndexUrl(location.href);
}

function restoreHomeNoteTarget(fromSlug, navType) {
  const saved = readStorageState(NOTE_RETURN_STATE_KEY);
  const currentLocale = getUrlLocale(location.href);
  const matchedSaved = saved?.slug === fromSlug && (!saved?.locale || saved.locale === currentLocale) ? saved : null;
  clearStorageState(NOTE_RETURN_STATE_KEY);

  const escaped = CSS.escape(fromSlug);
  const titleMatch = document.querySelector(`#notes [data-note-title="${escaped}"]`);
  const dateMatch = document.querySelector(`#notes [data-note-date="${escaped}"]`);
  const notesPrefix = document.documentElement.lang === 'ja' ? '/ja/notes/' : '/notes/';
  const fallbackLink = document.querySelector(`#notes a[href="${notesPrefix}${encodeURIComponent(fromSlug)}"]`);
  const noteLi = (titleMatch ?? dateMatch ?? fallbackLink)?.closest('li') ?? null;

  const sameOriginList = !matchedSaved?.fromPath || matchedSaved.fromPath === location.pathname;
  if (
    matchedSaved &&
    sameOriginList &&
    matchedSaved.scrollY > 0 &&
    (navType === 'traverse' || location.hash === '#notes' || isNotesIndexUrl(location.href))
  ) {
    if (navType !== 'traverse' || scrollY === 0) {
      window.scrollTo({ top: matchedSaved.scrollY, behavior: 'instant' });
    }
  } else if (location.hash && scrollY === 0) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    target?.scrollIntoView({ behavior: 'instant' });
  }

  if (noteLi && (sameOriginList || isNotesIndexUrl(location.href))) {
    const rect = noteLi.getBoundingClientRect();
    if (rect.bottom > innerHeight || rect.top < collapsedBannerHeight()) {
      noteLi.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  if (location.hash === '#notes') {
    const returnHashUrl = `${location.pathname}${location.search}${location.hash}`;
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    addEventListener(
      'load',
      () => {
        history.replaceState(history.state, '', returnHashUrl);
      },
      { once: true }
    );
  }

  measure();
  draw();
  return {
    title: titleMatch,
    date: dateMatch,
    reverseTitleNamed: matchedSaved ? matchedSaved.reverseTitleNamed === true : false,
    reverseDateNamed: matchedSaved ? matchedSaved.reverseDateNamed === true : false,
  };
}

function prepareHomeNoteReturn(fromSlug, navType) {
  if (preparedNoteReturn?.slug === fromSlug) {
    return preparedNoteReturn.result;
  }
  const result = restoreHomeNoteTarget(fromSlug, navType);
  preparedNoteReturn = { slug: fromSlug, result };
  return result;
}

function initWorkTransitions() {
  if (!CSS.supports('view-transition-name: test')) {
    clearStorageState(VT_HANDOFF_KEY);
    releaseVtGate();
    return;
  }

  const nativeInitialActivation = window.navigation?.activation;
  let pendingHandoff = nativeInitialActivation ? null : consumeValidatedHandoff();
  if (nativeInitialActivation) {
    clearStorageState(VT_HANDOFF_KEY);
  }
  let restoredFromBfcache = false;

  const initialPerfNavType = nativeInitialActivation ? null : getPerfNavType();
  const initialActivation = nativeInitialActivation ?? pendingHandoff;
  const initialNavType = initialActivation?.navigationType ?? initialPerfNavType ?? 'push';
  if (isListUrl(location.href)) {
    const canUseReferrerFallback = initialNavType !== 'reload' && initialNavType !== 'traverse';
    const initialWorkFromUrl = isWorkListUrl(location.href)
      ? (initialActivation?.from?.url ||
          (canUseReferrerFallback && (isWorksIndexUrl(location.href) || location.hash === '#work') ? document.referrer : ''))
      : '';
    const initialWorkFromSlug = parseWorkSlug(initialWorkFromUrl);
    const initialNoteFromUrl = isNoteListUrl(location.href)
      ? (initialActivation?.from?.url ||
          (canUseReferrerFallback && (isNotesIndexUrl(location.href) || location.hash === '#notes') ? document.referrer : ''))
      : '';
    const initialNoteFromSlug = parseNoteSlug(initialNoteFromUrl);

    if (
      isWorkListUrl(location.href) &&
      isValidWorkReturn(initialWorkFromSlug, initialNavType) &&
      isSameLocale(location.href, initialWorkFromUrl)
    ) {
      clearStorageState(NOTE_RETURN_STATE_KEY);
      const targets = prepareHomeReturn(initialWorkFromSlug, initialNavType);
      releaseVtGateAfterThumb(targets.thumb);
    } else if (
      isNoteListUrl(location.href) &&
      isValidNoteReturn(initialNoteFromSlug, initialNavType) &&
      isSameLocale(location.href, initialNoteFromUrl)
    ) {
      clearReturnState();
      releaseVtGate();
      prepareHomeNoteReturn(initialNoteFromSlug, initialNavType);
    } else {
      clearReturnState();
      clearStorageState(NOTE_RETURN_STATE_KEY);
      releaseVtGate();
    }
  } else {
    const initialSlug = parseWorkSlug(location.href);
    const initialFromUrl =
      initialActivation?.from?.url ||
      (initialNavType !== 'reload' && initialNavType !== 'traverse' ? document.referrer : '');
    if (initialSlug && initialNavType !== 'reload' && isWorkListUrl(initialFromUrl) && isSameLocale(location.href, initialFromUrl)) {
      releaseVtGateAfterThumb(document.querySelector('[data-work-thumb]'));
    } else {
      releaseVtGate();
    }
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const link = event.target.closest('a[href]');
    if (!link) {
      clickedWorkCard = null;
      clickedNoteItem = null;
      return;
    }
    const href = link.getAttribute('href');
    const workSlug = parseWorkSlug(href);
    if (workSlug) {
      clickedNoteItem = null;
      const cardLi = link.closest('#work li');
      const escaped = CSS.escape(workSlug);
      const matchesSlug = cardLi?.querySelector(`[data-work-thumb="${escaped}"], [data-work-title="${escaped}"]`);
      clickedWorkCard = matchesSlug ? cardLi : null;
      return;
    }
    clickedWorkCard = null;
    const noteSlug = parseNoteSlug(href);
    if (noteSlug) {
      const noteLi = link.closest('#notes li');
      const escaped = CSS.escape(noteSlug);
      clickedNoteItem = noteLi?.querySelector(`[data-note-title="${escaped}"], [data-note-date="${escaped}"]`)
        ? noteLi
        : null;
      return;
    }
    clickedNoteItem = null;
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) {
      return;
    }
    clearTransitionNames();
    pendingHandoff = null;
    restoredFromBfcache = true;
    preparedHomeReturn = false;
    preparedNoteReturn = null;
    clickedWorkCard = null;
    clickedNoteItem = null;
    endPull();
    measure();
    draw();
  });

  window.addEventListener('pageswap', (event) => {
    clearTransitionNames();
    pendingHandoff = null;
    restoredFromBfcache = false;
    preparedHomeReturn = false;
    preparedNoteReturn = null;
    if (!event.viewTransition || reduced.matches) {
      clearStorageState(VT_HANDOFF_KEY);
      clickedWorkCard = null;
      clickedNoteItem = null;
      return;
    }
    const entryUrl = normalizeSameOriginUrl(event.activation?.entry?.url);
    const fromUrl = normalizeSameOriginUrl(event.activation?.from?.url || location.href);
    const navType = event.activation?.navigationType;
    if (
      !entryUrl ||
      !fromUrl ||
      navType === 'reload' ||
      (navType !== 'push' && navType !== 'replace' && navType !== 'traverse')
    ) {
      clearStorageState(VT_HANDOFF_KEY);
      clickedWorkCard = null;
      clickedNoteItem = null;
      return;
    }

    if (!window.navigation?.activation && isSameLocale(fromUrl, entryUrl) && !sameDocumentUrl(fromUrl, entryUrl)) {
      writeStorageState(VT_HANDOFF_KEY, {
        from: fromUrl,
        to: entryUrl,
        navigationType: navType,
        ts: Date.now(),
      });
    } else {
      clearStorageState(VT_HANDOFF_KEY);
    }

    const targetWorkSlug = parseWorkSlug(entryUrl);
    const sourceSlug = parseWorkSlug(location.href);
    if (sourceSlug && targetWorkSlug && isSameLocale(location.href, entryUrl)) {
      const entryIndex = event.activation?.entry?.index;
      const fromIndex = event.activation?.from?.index;
      const hasValidIndices =
        Number.isFinite(entryIndex) && Number.isFinite(fromIndex) && entryIndex >= 0 && fromIndex >= 0;
      const reverse =
        navType === 'traverse' &&
        (hasValidIndices
          ? entryIndex < fromIndex
          : !document.querySelector(`.next-work [data-work-title="${CSS.escape(targetWorkSlug)}"]`));
      const slug = reverse ? sourceSlug : targetWorkSlug;
      const container = document.querySelector(reverse ? '.work-detail article' : '.next-work');
      const names = assignWorkTransitionNames(slug, getCardTargets(container, slug));
      writeStorageState('next-work-transition', { from: sourceSlug, to: targetWorkSlug, slug, ...names });
      clickedWorkCard = null;
      clickedNoteItem = null;
      return;
    }
    if (targetWorkSlug && isWorkListUrl(location.href) && isSameLocale(location.href, entryUrl)) {
      const candidates = clickedWorkCard
        ? getCardTargets(clickedWorkCard, targetWorkSlug)
        : findHomeTargetsForSlug(targetWorkSlug);
      const chosenTargets =
        candidates.thumb || candidates.title || candidates.meta
          ? candidates
          : findHomeTargetsForSlug(targetWorkSlug);
      const { thumbNamed, titleNamed, metaNamed } = assignWorkTransitionNames(targetWorkSlug, chosenTargets);
      writeReturnState({
        slug: targetWorkSlug,
        locale: getUrlLocale(location.href),
        fromPath: location.pathname,
        thumbSrc: chosenTargets.thumb?.querySelector('img')?.getAttribute('src') ?? null,
        carouselScrollLeft: document.querySelector('#selected-work-track')?.scrollLeft ?? 0,
        scrollY,
        fromCard: thumbNamed || titleNamed || metaNamed,
        thumbNamed,
        titleNamed,
        metaNamed,
      });
      clickedWorkCard = null;
      clickedNoteItem = null;
      return;
    }

    const targetNoteSlug = parseNoteSlug(entryUrl);
    if (targetNoteSlug && isNoteListUrl(location.href) && isSameLocale(location.href, entryUrl)) {
      const candidates = clickedNoteItem
        ? getNoteTargets(clickedNoteItem, targetNoteSlug)
        : findHomeNoteTargets(targetNoteSlug);
      const chosenTargets =
        isElementInTransitionViewport(candidates.title) || isElementInTransitionViewport(candidates.date)
          ? candidates
          : findHomeNoteTargets(targetNoteSlug);
      const { titleNamed, dateNamed } = assignNoteTransitionNames(targetNoteSlug, chosenTargets);
      writeStorageState(NOTE_RETURN_STATE_KEY, {
        slug: targetNoteSlug,
        locale: getUrlLocale(location.href),
        fromPath: location.pathname,
        scrollY,
        titleNamed,
        dateNamed,
      });
      clickedWorkCard = null;
      clickedNoteItem = null;
      return;
    }

    clickedWorkCard = null;
    clickedNoteItem = null;
    const currentWorkSlug = parseWorkSlug(location.href);
    if (currentWorkSlug && isWorkListUrl(entryUrl) && isSameLocale(location.href, entryUrl)) {
      const parsedEntry = new URL(entryUrl, location.href);
      const validPushReturn =
        isWorksIndexUrl(entryUrl) || (isHomeUrl(entryUrl) && parsedEntry.hash === '#work');
      if (!validPushReturn && navType !== 'traverse') {
        clearReturnState();
        return;
      }
      const detailTargets = getCardTargets(document, currentWorkSlug);
      const currentLocale = getUrlLocale(location.href);
      const existing = readReturnState();
      if (existing?.slug !== currentWorkSlug || (existing?.locale && existing.locale !== currentLocale)) {
        writeReturnState({
          slug: currentWorkSlug,
          locale: currentLocale,
          fromPath: undefined,
          thumbSrc: detailTargets.thumb?.querySelector('img')?.getAttribute('src') ?? null,
          carouselScrollLeft: 0,
          scrollY: 0,
          fromCard: true,
        });
      }
      assignWorkTransitionNames(currentWorkSlug, detailTargets);
      return;
    }

    const currentNoteSlug = parseNoteSlug(location.href);
    if (currentNoteSlug && isNoteListUrl(entryUrl) && isSameLocale(location.href, entryUrl)) {
      const parsedEntry = new URL(entryUrl, location.href);
      const validPushReturn =
        isNotesIndexUrl(entryUrl) || (isHomeUrl(entryUrl) && parsedEntry.hash === '#notes');
      if (!validPushReturn && navType !== 'traverse') {
        clearStorageState(NOTE_RETURN_STATE_KEY);
        return;
      }
      const detailTargets = getNoteTargets(document, currentNoteSlug);
      const currentLocale = getUrlLocale(location.href);
      const { titleNamed, dateNamed } = assignNoteTransitionNames(currentNoteSlug, detailTargets);
      const existing = readStorageState(NOTE_RETURN_STATE_KEY);
      const sameNote = existing?.slug === currentNoteSlug && (!existing?.locale || existing.locale === currentLocale);
      writeStorageState(NOTE_RETURN_STATE_KEY, {
        slug: currentNoteSlug,
        locale: currentLocale,
        fromPath: sameNote ? existing.fromPath : undefined,
        scrollY: sameNote ? existing.scrollY : 0,
        reverseSlug: currentNoteSlug,
        reverseTitleNamed: titleNamed,
        reverseDateNamed: dateNamed,
      });
    }
  });

  window.addEventListener('pagereveal', (event) => {
    clearTransitionNames();
    const nativeActivation = window.navigation?.activation;
    let activation = nativeActivation;
    if (activation) {
      clearStorageState(VT_HANDOFF_KEY);
    } else if (pendingHandoff) {
      activation = pendingHandoff;
    } else if (restoredFromBfcache) {
      activation = consumeValidatedHandoff({ allowBfcache: true });
    }
    pendingHandoff = null;
    restoredFromBfcache = false;

    if (!event.viewTransition || reduced.matches || !activation || activation.navigationType === 'reload') {
      if (isListUrl(location.href)) {
        clearReturnState();
        clearStorageState(NOTE_RETURN_STATE_KEY);
      }
      return;
    }
    const fromUrl = activation.from?.url;
    const currentWorkSlug = parseWorkSlug(location.href);
    const currentNoteSlug = parseNoteSlug(location.href);

    const fromWork = parseWorkSlug(fromUrl);
    if (currentWorkSlug && fromWork && isSameLocale(location.href, fromUrl)) {
      const pair = readStorageState('next-work-transition');
      clearStorageState('next-work-transition');
      if (pair?.from === fromWork && pair.to === currentWorkSlug) {
        const container = document.querySelector(pair.slug === currentWorkSlug ? '.work-detail article' : '.next-work');
        const targets = getCardTargets(container, pair.slug);
        assignWorkTransitionNames(pair.slug, {
          thumb: pair.thumbNamed ? targets.thumb : null,
          title: pair.titleNamed ? targets.title : null, meta: null,
        }, { incoming: true });
      }
    } else if (currentWorkSlug && isWorkListUrl(fromUrl) && isSameLocale(location.href, fromUrl)) {
      const saved = readReturnState();
      const matchedSaved = saved?.slug === currentWorkSlug ? saved : null;
      if (!matchedSaved || matchedSaved.fromCard !== false) {
        const detailTargets = getCardTargets(document, currentWorkSlug);
        if (matchedSaved && matchedSaved.thumbNamed === false) {
          detailTargets.thumb = null;
        }
        if (matchedSaved && matchedSaved.titleNamed === false) {
          detailTargets.title = null;
        }
        if (matchedSaved && matchedSaved.metaNamed === false) {
          detailTargets.meta = null;
        }
        assignWorkTransitionNames(currentWorkSlug, detailTargets, { incoming: true });
      }
    } else if (currentNoteSlug && isNoteListUrl(fromUrl) && isSameLocale(location.href, fromUrl)) {
      const saved = readStorageState(NOTE_RETURN_STATE_KEY);
      const fromPath = new URL(fromUrl, location.href).pathname;
      const matchedSaved =
        saved?.slug === currentNoteSlug && (!saved.fromPath || saved.fromPath === fromPath) ? saved : null;
      if (matchedSaved && (matchedSaved.titleNamed === true || matchedSaved.dateNamed === true)) {
        const detailTargets = getNoteTargets(document, currentNoteSlug);
        if (matchedSaved.titleNamed !== true) {
          detailTargets.title = null;
        }
        if (matchedSaved.dateNamed !== true) {
          detailTargets.date = null;
        }
        assignNoteTransitionNames(currentNoteSlug, detailTargets, { incoming: true });
      }
    } else if (isListUrl(location.href)) {
      const fromWorkSlug = isWorkListUrl(location.href) ? parseWorkSlug(fromUrl) : null;
      const fromNoteSlug = isNoteListUrl(location.href) ? parseNoteSlug(fromUrl) : null;
      if (isValidWorkReturn(fromWorkSlug, activation.navigationType) && isSameLocale(location.href, fromUrl)) {
        clearStorageState(NOTE_RETURN_STATE_KEY);
        const targets = prepareHomeReturn(fromWorkSlug, activation.navigationType);
        assignWorkTransitionNames(fromWorkSlug, targets, { incoming: true });
      } else if (
        (preparedNoteReturn?.slug === fromNoteSlug || isValidNoteReturn(fromNoteSlug, activation.navigationType)) &&
        isSameLocale(location.href, fromUrl)
      ) {
        clearReturnState();
        const { title, date, reverseTitleNamed, reverseDateNamed } = prepareHomeNoteReturn(
          fromNoteSlug,
          activation.navigationType
        );
        assignNoteTransitionNames(
          fromNoteSlug,
          {
            title: reverseTitleNamed ? title : null,
            date: reverseDateNamed ? date : null,
          },
          { incoming: true }
        );
      } else {
        clearReturnState();
        clearStorageState(NOTE_RETURN_STATE_KEY);
        if (location.hash && scrollY === 0) {
          const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
          if (target) {
            target.scrollIntoView({ behavior: 'instant' });
            measure();
            draw();
          }
        }
      }
    }

    event.viewTransition.finished.then(clearTransitionNames, clearTransitionNames);
  });
}

function initTextReveal() {
  if (!isHomeUrl(location.href) || reduced.matches || typeof IntersectionObserver !== 'function') {
    return;
  }

  const targetSelector = [
    '#work h2',
    '#notes h2',
    '#about h2',
    '.work-list h3',
    '.work-list p',
    '#work .works-more',
    '.note-index time',
    '.note-index h3',
    '.note-index .note-summary',
    '#notes .notes-more',
    '#about .about-lead',
    '#about .about-body h3',
    '#about .about-body p',
    '#skills h2',
    '#skills .skills-group h3',
    '#skills .skills-item',
    '#skills .skills-note',
    '.site-footer h2',
    '.site-footer ul li',
    '.site-footer .footer-meta',
  ].join(', ');

  const targets = [...document.querySelectorAll(targetSelector)];
  if (!targets.length) {
    return;
  }

  const isInInitialViewport = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }
    return rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  };

  const pending = targets.filter((el) => !isInInitialViewport(el));
  if (!pending.length) {
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.01 }
  );

  for (const el of pending) {
    el.classList.add('text-reveal');
    observer.observe(el);
  }

  reduced.addEventListener('change', () => {
    if (!reduced.matches) {
      return;
    }
    observer.disconnect();
    for (const el of pending) {
      el.classList.remove('text-reveal', 'is-revealed');
    }
  });
}

function initThemeControl() {
  const buttons = [...document.querySelectorAll('.theme-control [data-theme-value]')];
  const controller = window.__theme;
  if (!buttons.length || !controller) {
    return;
  }

  function renderSelected(activeTheme) {
    for (const button of buttons) {
      const pressed = button.dataset.themeValue === activeTheme;
      button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }
  }

  renderSelected(controller.get());

  const root = document.documentElement;
  let transition;
  let requested;
  for (const button of buttons) {
    button.addEventListener('click', () => {
      requested = button.dataset.themeValue;
      transition?.skipTransition();
      if (requested === controller.get()) return;
      const apply = () => renderSelected(controller.set(requested));
      if (!document.startViewTransition || reduced.matches || forcedColors.matches) {
        apply();
        return;
      }
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      root.style.setProperty('--theme-x', `${x}px`);
      root.style.setProperty('--theme-y', `${y}px`);
      root.classList.add('theme-reveal');
      const clearReveal = () => {
        root.classList.remove('theme-reveal');
        root.style.removeProperty('--theme-x');
        root.style.removeProperty('--theme-y');
      };
      try {
        const active = document.startViewTransition(apply);
        transition = active;
        active.ready.catch(() => {});
        active.finished.finally(() => {
          if (transition === active) {
            clearReveal();
            transition = undefined;
          }
        });
      } catch {
        clearReveal();
        apply();
      }
    });
  }

  addEventListener('pageshow', () => {
    renderSelected(controller.sync());
  });

  addEventListener('storage', (event) => {
    if (event.key === null || event.key === 'theme-preference') {
      renderSelected(controller.sync());
    }
  });
}

initThumbnailFallbacks();
initWorkCarousel();
initWorkTransitions();
initThemeControl();
initTextReveal();

// Restrict speculation to known HTML navigation links, leaving next-work to
// the viewport observer so it is never requested merely by hovering it.
function initNavigationPrefetch() {
  if (!HTMLScriptElement.supports?.('speculationrules') || navigator.connection?.saveData) return;

  const eligible = (link) => {
    const url = new URL(link.href, location.href);
    return url.origin === location.origin &&
      !(url.pathname === location.pathname && url.search === location.search) &&
      !link.hasAttribute('download') && (!link.target || link.target === '_self');
  };
  for (const link of document.querySelectorAll('a[href]')) {
    if (link.classList.contains('next-work') || !eligible(link)) continue;
    const path = new URL(link.href).pathname;
    if (/^\/(?:ja\/)?(?:works(?:\/[^/]+)?|notes(?:\/(?:topics\/)?[^/]+)?)\/?$/.test(path) ||
        link.matches('.footer-links a[hreflang]')) {
      link.setAttribute('data-prefetch-intent', '');
    }
  }
  const rules = document.createElement('script');
  rules.type = 'speculationrules';
  rules.textContent = JSON.stringify({ prefetch: [{ source: 'document', where: { selector_matches: 'a[data-prefetch-intent]' }, eagerness: 'moderate' }] });
  document.head.append(rules);

  const next = document.querySelector('a.next-work[href]');
  if (next && eligible(next) && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const nextRules = document.createElement('script');
      nextRules.type = 'speculationrules';
      nextRules.textContent = JSON.stringify({ prefetch: [{ source: 'list', urls: [next.href], eagerness: 'immediate' }] });
      document.head.append(nextRules);
    });
    observer.observe(next);
  }
}
initNavigationPrefetch();

addEventListener('scroll', scheduleDraw, { passive: true });
new ResizeObserver(measure).observe(document.body);
addEventListener('resize', measure);
document.fonts.ready.then(measure);
img?.addEventListener('load', measure);
reduced.addEventListener('change', scheduleDraw);
forcedColors.addEventListener('change', scheduleDraw);
document.addEventListener('animationend', scheduleDraw);
measure();
