const pin = document.querySelector('.pinned');
const frame = document.querySelector('.window');
const img = document.querySelector('.texture');
const surface = document.querySelector('.surface');
const header = document.querySelector('header');
const workNav = document.querySelector('.work-nav');
const topLink = document.querySelector('a[href="#top"]');
const windows = [...document.querySelectorAll('.wordmark, h2, .now h3, .footer-opening, .detail-refresh-slot')];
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

function draw() {
  pendingFrame = 0;
  const { restHeight, collapseStart, maxScroll, available, originX, headings } = geometry;
  const minimum = Math.min(collapsedHeight, restHeight);
  const pageY = Math.min(maxScroll, Math.max(0, scrollY));
  const fixed = pageY >= restHeight;
  const distance = Math.max(0, pageY - restHeight);
  const travel = Math.max(1, maxScroll - restHeight);
  const progress = reduced.matches ? 0 : Math.min(1, distance / travel);
  const frameTop = fixed ? 0 : restHeight - pageY;
  const originY = -available * progress;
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
  const marginTop = parseFloat(getComputedStyle(workSection).scrollMarginTop) || 0;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  return Math.min(maxScroll, Math.max(0, workSection.getBoundingClientRect().top + scrollY - marginTop));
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

function parseWorkSlug(urlString) {
  if (!urlString) {
    return null;
  }
  try {
    const url = new URL(urlString, location.href);
    if (url.origin !== location.origin) {
      return null;
    }
    const match = /^\/works\/([^/]+)$/.exec(url.pathname);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function isHomeUrl(urlString) {
  if (!urlString) {
    return false;
  }
  try {
    const url = new URL(urlString, location.href);
    return url.origin === location.origin && url.pathname === '/';
  } catch {
    return false;
  }
}

function toWorkTransitionName(slug) {
  return `work-thumb-${slug.replace(/[^a-zA-Z0-9-]/g, (ch) => `_${ch.codePointAt(0).toString(16)}_`)}`;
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

function isThumbVisible(thumb) {
  if (!thumb || thumb.closest('details:not([open])')) {
    return false;
  }
  const rect = thumb.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) {
    return false;
  }
  const carousel = thumb.closest('.work-carousel');
  if (carousel) {
    const clip = carousel.getBoundingClientRect();
    const visibleWidth = Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left);
    if (visibleWidth < rect.width * 0.25) {
      return false;
    }
  }
  return true;
}

let activeTransitionThumbs = [];
let clickedWorkThumb = null;

function clearTransitionNames() {
  for (const el of activeTransitionThumbs) {
    el.style.viewTransitionName = '';
  }
  activeTransitionThumbs = [];
}

function setThumbTransitionName(thumb, slug) {
  clearTransitionNames();
  if (!thumb || !slug) {
    return;
  }
  thumb.style.viewTransitionName = toWorkTransitionName(slug);
  activeTransitionThumbs.push(thumb);
}

const RETURN_STATE_KEY = 'work-return-state';

function readReturnState() {
  try {
    const raw = sessionStorage.getItem(RETURN_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeReturnState(state) {
  try {
    sessionStorage.setItem(RETURN_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function clearReturnState() {
  try {
    sessionStorage.removeItem(RETURN_STATE_KEY);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function restoreHomeWorkTarget(fromSlug, navType) {
  const saved = readReturnState();
  const matchedSaved = saved?.slug === fromSlug ? saved : null;
  clearReturnState();

  const match =
    document.querySelector(`[data-work-thumb="${CSS.escape(fromSlug)}"]`) ??
    document.querySelector(`#work a[href="/works/${encodeURIComponent(fromSlug)}"]`);

  const archiveDetails = document.querySelector('.archive');
  if (archiveDetails) {
    const inArchive = Boolean(match?.closest('.archive'));
    if (inArchive || matchedSaved?.archiveOpen) {
      archiveDetails.open = true;
    }
  }

  if (match) {
    const thumbImg = match.querySelector('img');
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
    if (matchedSaved && matchedSaved.carouselScrollLeft > 0) {
      carousel.scrollTo({ left: matchedSaved.carouselScrollLeft, behavior: 'instant' });
    } else if (match?.closest('.work-carousel')) {
      const card = match.closest('li');
      if (card) {
        const cardLeft = card.offsetLeft;
        const cardWidth = card.offsetWidth;
        const viewWidth = carousel.clientWidth;
        if (cardLeft < carousel.scrollLeft || cardLeft + cardWidth > carousel.scrollLeft + viewWidth) {
          carousel.scrollTo({ left: Math.max(0, cardLeft - (viewWidth - cardWidth) / 2), behavior: 'instant' });
        }
      }
    }
    carousel.dispatchEvent(new Event('scroll'));
  }

  if (navType === 'traverse' && matchedSaved && matchedSaved.scrollY > 0 && scrollY === 0) {
    window.scrollTo({ top: matchedSaved.scrollY, behavior: 'instant' });
  } else if (location.hash && scrollY === 0) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    target?.scrollIntoView({ behavior: 'instant' });
  }

  if (match) {
    const rect = match.getBoundingClientRect();
    if (rect.bottom > innerHeight || rect.top < 0) {
      match.closest('li')?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  measure();
  draw();
  return match?.hasAttribute('data-work-thumb') ? match : null;
}

let preparedHomeReturn = false;

function prepareHomeReturn(fromSlug, navType) {
  if (preparedHomeReturn) {
    return document.querySelector(`[data-work-thumb="${CSS.escape(fromSlug)}"]`);
  }
  preparedHomeReturn = true;
  return restoreHomeWorkTarget(fromSlug, navType);
}

function isValidWorkReturn(fromSlug, navType) {
  return Boolean(fromSlug) && navType !== 'reload' && (navType === 'traverse' || location.hash === '#work');
}

function initWorkTransitions() {
  if (!CSS.supports('view-transition-name: test')) {
    releaseVtGate();
    return;
  }

  const initialActivation = window.navigation?.activation;
  const initialNavType = initialActivation?.navigationType ?? 'push';
  if (isHomeUrl(location.href)) {
    const initialFromUrl =
      initialActivation?.from?.url || (location.hash === '#work' ? document.referrer : '');
    const initialFromSlug = parseWorkSlug(initialFromUrl);
    if (isValidWorkReturn(initialFromSlug, initialNavType)) {
      const match = prepareHomeReturn(initialFromSlug, initialNavType);
      releaseVtGateAfterThumb(match);
    } else {
      clearReturnState();
      releaseVtGate();
    }
  } else {
    const initialSlug = parseWorkSlug(location.href);
    const initialFromUrl = initialActivation?.from?.url || document.referrer;
    if (initialSlug && initialNavType !== 'reload' && isHomeUrl(initialFromUrl)) {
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
      clickedWorkThumb = null;
      return;
    }
    const slug = parseWorkSlug(link.getAttribute('href'));
    if (!slug) {
      clickedWorkThumb = null;
      return;
    }
    const cardThumb = link.matches('[data-work-thumb]')
      ? link
      : link.closest('li')?.querySelector('[data-work-thumb]');
    clickedWorkThumb = cardThumb?.dataset.workThumb === slug ? cardThumb : null;
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) {
      return;
    }
    clearTransitionNames();
    preparedHomeReturn = false;
    clickedWorkThumb = null;
    endPull();
    measure();
    draw();
  });

  window.addEventListener('pageswap', (event) => {
    clearTransitionNames();
    preparedHomeReturn = false;
    if (!event.viewTransition || reduced.matches) {
      clickedWorkThumb = null;
      return;
    }
    const entryUrl = event.activation?.entry?.url;
    const navType = event.activation?.navigationType;
    if (navType === 'reload') {
      clickedWorkThumb = null;
      return;
    }

    const targetSlug = parseWorkSlug(entryUrl);
    if (targetSlug) {
      const candidates = [...document.querySelectorAll('[data-work-thumb]')].filter(
        (el) => el.dataset.workThumb === targetSlug && isThumbVisible(el) && isThumbReady(el)
      );
      const chosen = clickedWorkThumb && candidates.includes(clickedWorkThumb)
        ? clickedWorkThumb
        : candidates[0];
      writeReturnState({
        slug: targetSlug,
        thumbSrc: chosen?.querySelector('img')?.getAttribute('src') ?? null,
        archiveOpen: Boolean(document.querySelector('.archive')?.open),
        carouselScrollLeft: document.querySelector('#selected-work-track')?.scrollLeft ?? 0,
        scrollY,
      });
      if (chosen) {
        setThumbTransitionName(chosen, targetSlug);
      }
      clickedWorkThumb = null;
      return;
    }

    clickedWorkThumb = null;
    const currentSlug = parseWorkSlug(location.href);
    if (currentSlug && isHomeUrl(entryUrl)) {
      const parsedEntry = new URL(entryUrl, location.href);
      if (parsedEntry.hash !== '#work' && navType !== 'traverse') {
        clearReturnState();
        return;
      }
      const detailThumb = document.querySelector('[data-work-thumb]');
      const existing = readReturnState();
      if (existing?.slug !== currentSlug) {
        writeReturnState({
          slug: currentSlug,
          thumbSrc: detailThumb?.querySelector('img')?.getAttribute('src') ?? null,
          archiveOpen: false,
          carouselScrollLeft: 0,
          scrollY: 0,
        });
      }
      if (detailThumb?.dataset.workThumb === currentSlug && isThumbVisible(detailThumb) && isThumbReady(detailThumb)) {
        setThumbTransitionName(detailThumb, currentSlug);
      }
    }
  });

  window.addEventListener('pagereveal', (event) => {
    clearTransitionNames();
    const activation = window.navigation?.activation;
    if (!event.viewTransition || reduced.matches || !activation || activation.navigationType === 'reload') {
      if (isHomeUrl(location.href)) {
        clearReturnState();
      }
      return;
    }
    const fromUrl = activation.from?.url;
    const currentSlug = parseWorkSlug(location.href);

    if (currentSlug && isHomeUrl(fromUrl)) {
      const detailThumb = document.querySelector('[data-work-thumb]');
      if (detailThumb?.dataset.workThumb === currentSlug && isThumbVisible(detailThumb) && canPairIncomingThumb(detailThumb)) {
        setThumbTransitionName(detailThumb, currentSlug);
      }
    } else if (isHomeUrl(location.href)) {
      const fromSlug = parseWorkSlug(fromUrl);
      if (isValidWorkReturn(fromSlug, activation.navigationType)) {
        const match = prepareHomeReturn(fromSlug, activation.navigationType);
        if (match && isThumbVisible(match) && canPairIncomingThumb(match)) {
          setThumbTransitionName(match, fromSlug);
        }
      } else {
        clearReturnState();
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

    event.viewTransition.finished.finally(clearTransitionNames);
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
    '.note-index time',
    '.note-index summary',
    '#about .about-lead',
    '#about .about-body p',
    '.now h3',
    '.now time',
    '.now p',
    '.site-footer h2',
    '.site-footer li',
    '.site-footer > a',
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

initThumbnailFallbacks();
initWorkCarousel();
initWorkTransitions();
initTextReveal();

addEventListener('scroll', scheduleDraw, { passive: true });
new ResizeObserver(measure).observe(document.body);
addEventListener('resize', measure);
document.fonts.ready.then(measure);
img?.addEventListener('load', measure);
reduced.addEventListener('change', scheduleDraw);
measure();
