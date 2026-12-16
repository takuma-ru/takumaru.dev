import type { PropsWithChildren } from 'hono/jsx';
import {
  normalizeAssetPath,
  resolveSeoMetadata,
  type AlternatePaths,
  type BreadcrumbItem,
  type Locale,
  type PageType,
  type SeoRenderProps,
} from '../lib/seo';

export type {
  AlternatePaths,
  BreadcrumbItem,
  Locale,
  PageType,
  SeoRenderProps,
};

export type LayoutProps = PropsWithChildren<SeoRenderProps>;

const HEAD_BOOT_SCRIPT = `(() => {
  const root = document.documentElement;
  root.classList.add('loading-art');

  const navigationType = performance.getEntriesByType('navigation')[0]?.type;
  if ((location.pathname === '/' || location.pathname === '/ja') && navigationType === 'reload') {
    let restoreFrames = 0;
    const markRestoredScroll = () => {
      if (scrollY > 0) {
        root.classList.add('banner-skip-reveal');
        return;
      }
      if (++restoreFrames < 8) {
        requestAnimationFrame(markRestoredScroll);
      }
    };
    requestAnimationFrame(markRestoredScroll);

    window.addEventListener(
      'pageshow',
      () => {
        if (scrollY > 0) {
          root.classList.add('banner-skip-reveal');
        }
      },
      { once: true }
    );

    // Set this before the stylesheet so native history restoration stays instant even if app.js is delayed.
    root.style.scrollBehavior = 'auto';
    window.addEventListener(
      'pageshow',
      () => requestAnimationFrame(() => requestAnimationFrame(() => root.style.removeProperty('scroll-behavior'))),
      { once: true }
    );

    if (CSS.supports('animation-timeline: scroll(root)') && CSS.supports('animation-range: 1px 2px')) {
      root.classList.add('banner-restoring');
      let frames = 0;
      const revealRestoredBanner = () => {
        const scrollAnimations = [...document.querySelectorAll('.pinned, .window, .texture')]
          .flatMap((element) => element.getAnimations())
          .filter((animation) => animation.timeline?.constructor?.name === 'ScrollTimeline');
        if (
          (scrollAnimations.length > 0 && scrollAnimations.every((animation) => animation.currentTime !== null)) ||
          ++frames >= 8
        ) {
          root.classList.remove('banner-restoring');
          return;
        }
        requestAnimationFrame(revealRestoredBanner);
      };
      requestAnimationFrame(revealRestoredBanner);
    }
  }

  const THEME_KEY = 'theme-preference';
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const darkThemeMeta = document.querySelector('meta[name="theme-color"][data-theme-hint="dark"]');
  const lightThemeMeta = document.querySelector('meta[name="theme-color"][data-theme-hint="light"]');

  function normalizeTheme(value) {
    return value === 'light' || value === 'dark' ? value : 'system';
  }

  function readStoredTheme() {
    try {
      return { value: normalizeTheme(localStorage.getItem(THEME_KEY)), ok: true };
    } catch {
      return { value: 'system', ok: false };
    }
  }

  let currentTheme = readStoredTheme().value;

  function applyTheme(pref) {
    currentTheme = normalizeTheme(pref);
    root.dataset.theme = currentTheme;
    if (colorSchemeMeta) {
      colorSchemeMeta.content = currentTheme === 'system' ? 'dark light' : currentTheme;
    }
    if (darkThemeMeta) {
      darkThemeMeta.media =
        currentTheme === 'dark' ? 'all' : currentTheme === 'light' ? 'not all' : '(prefers-color-scheme: dark)';
    }
    if (lightThemeMeta) {
      lightThemeMeta.media =
        currentTheme === 'light' ? 'all' : currentTheme === 'dark' ? 'not all' : '(prefers-color-scheme: light)';
    }
    return currentTheme;
  }

  function setTheme(pref) {
    const next = applyTheme(pref);
    try {
      if (next === 'system') {
        localStorage.removeItem(THEME_KEY);
      } else {
        localStorage.setItem(THEME_KEY, next);
      }
    } catch {}
    return next;
  }

  function syncTheme() {
    const stored = readStoredTheme();
    return applyTheme(stored.ok ? stored.value : currentTheme);
  }

  applyTheme(currentTheme);
  window.__theme = {
    get: () => currentTheme,
    set: setTheme,
    sync: syncTheme,
  };

  const STORAGE_KEY = 'work-return-state';
  const GATE_TIMEOUT_MS = 700;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const activation = window.navigation?.activation;
  const navType = activation?.navigationType;

  function parseWorkSlug(urlString) {
    if (!urlString) return null;
    try {
      const url = new URL(urlString, location.href);
      if (url.origin !== location.origin) return null;
      const match = /^(?:\\/ja)?\\/works\\/([^/]+)$/.exec(url.pathname);
      return match ? decodeURIComponent(match[1]) : null;
    } catch {
      return null;
    }
  }

  function isHomeUrl(urlString) {
    if (!urlString) return false;
    try {
      const url = new URL(urlString, location.href);
      return url.origin === location.origin && (url.pathname === '/' || url.pathname === '/ja');
    } catch {
      return false;
    }
  }

  function clearReturnState() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  function installRenderGate() {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.blocking = 'render';
    link.href = '/vt-gate.css';
    document.head.appendChild(link);

    let released = false;
    const timer = setTimeout(release, GATE_TIMEOUT_MS);
    function release() {
      if (released) return;
      released = true;
      clearTimeout(timer);
      link.media = 'not all';
      link.blocking = '';
    }
    window.__vtGateRelease = release;
  }

  const currentSlug = parseWorkSlug(location.href);
  if (currentSlug) {
    const preloadSrc = document.currentScript?.dataset.preloadImage;
    const fromUrl = activation?.from?.url || document.referrer;
    if (!reducedMotion && preloadSrc && navType !== 'reload' && isHomeUrl(fromUrl)) {
      installRenderGate();
    }
    return;
  }

  if (location.pathname !== '/' && location.pathname !== '/ja') {
    return;
  }

  let saved = null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }

  const fromUrl = activation?.from?.url || (location.hash === '#work' ? document.referrer : '');
  const fromSlug = parseWorkSlug(fromUrl);
  const isValidWorkReturn =
    Boolean(fromSlug) &&
    navType !== 'reload' &&
    (navType === 'traverse' || location.hash === '#work');

  if (!isValidWorkReturn || !saved || saved.slug !== fromSlug) {
    clearReturnState();
    return;
  }

  if (typeof saved.thumbSrc === 'string' && saved.thumbSrc) {
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'image';
    preload.href = saved.thumbSrc;
    preload.fetchPriority = 'high';
    document.head.appendChild(preload);

    if (!reducedMotion) {
      installRenderGate();
    }
  }
})();`;

export function Layout(props: LayoutProps) {
  const { children, preloadImage, extraStyles = [], extraScripts = [] } = props;
  const meta = resolveSeoMetadata(props);
  const safePreloadImage = normalizeAssetPath(preloadImage);
  const safeExtraStyles = extraStyles
    .map((href) => normalizeAssetPath(href))
    .filter((href): href is string => Boolean(href));
  const safeExtraScripts = extraScripts
    .map((src) => normalizeAssetPath(src))
    .filter((src): src is string => Boolean(src));

  return (
    <html lang={meta.lang}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        <meta name="color-scheme" content="dark light" />
        <meta name="theme-color" data-theme-hint="dark" media="(prefers-color-scheme: dark)" content="#080808" />
        <meta name="theme-color" data-theme-hint="light" media="(prefers-color-scheme: light)" content="#f3f6f4" />
        <title>{props.documentTitle ?? meta.title}</title>
        {meta.description ? <meta name="description" content={meta.description} /> : null}
        {meta.robots ? <meta name="robots" content={meta.robots} /> : null}
        {meta.canonicalUrl ? <link rel="canonical" href={meta.canonicalUrl} /> : null}
        {meta.alternates.map((alt) => (
          <link key={alt.hreflang} rel="alternate" hreflang={alt.hreflang} href={alt.href} />
        ))}
        {meta.ogType ? (
          <>
            <meta property="og:type" content={meta.ogType} />
            <meta property="og:site_name" content="takuma-ru" />
            <meta property="og:locale" content={meta.ogLocale} />
            {meta.ogLocaleAlternate ? (
              <meta property="og:locale:alternate" content={meta.ogLocaleAlternate} />
            ) : null}
            <meta property="og:title" content={meta.title} />
            <meta property="og:description" content={meta.description} />
            {meta.canonicalUrl ? <meta property="og:url" content={meta.canonicalUrl} /> : null}
            {meta.imageUrl ? <meta property="og:image" content={meta.imageUrl} /> : null}
            {meta.imageUrl && meta.imageAlt ? (
              <meta property="og:image:alt" content={meta.imageAlt} />
            ) : null}
            {meta.imageUrl && meta.imageWidth ? (
              <meta property="og:image:width" content={String(meta.imageWidth)} />
            ) : null}
            {meta.imageUrl && meta.imageHeight ? (
              <meta property="og:image:height" content={String(meta.imageHeight)} />
            ) : null}
            {meta.ogType === 'article' && meta.publishedTime ? (
              <meta property="article:published_time" content={meta.publishedTime} />
            ) : null}
            {meta.ogType === 'article' && meta.modifiedTime ? (
              <meta property="article:modified_time" content={meta.modifiedTime} />
            ) : null}
            {meta.ogType === 'article' && meta.authorUrl ? (
              <meta property="article:author" content={meta.authorUrl} />
            ) : null}
            <meta name="twitter:card" content={meta.imageUrl ? 'summary_large_image' : 'summary'} />
            <meta name="twitter:site" content="@takumaru_2222" />
            <meta name="twitter:creator" content="@takumaru_2222" />
            <meta name="twitter:title" content={meta.title} />
            <meta name="twitter:description" content={meta.description} />
            {meta.imageUrl ? <meta name="twitter:image" content={meta.imageUrl} /> : null}
            {meta.imageUrl && meta.imageAlt ? (
              <meta name="twitter:image:alt" content={meta.imageAlt} />
            ) : null}
          </>
        ) : null}
        <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
        <style
          dangerouslySetInnerHTML={{
            __html: '@media (prefers-reduced-motion: no-preference){@view-transition{navigation:auto;}}',
          }}
        />
        <script
          data-preload-image={safePreloadImage || undefined}
          dangerouslySetInnerHTML={{
            __html: HEAD_BOOT_SCRIPT,
          }}
        />
        {safePreloadImage ? (
          <link rel="preload" as="image" href={safePreloadImage} fetchpriority="high" />
        ) : null}
        <link rel="stylesheet" href="/styles.css" />
        {['work', 'note'].includes(meta.pageType) && (
          <>
            <link rel="stylesheet" href="/code-copy.css" />
            <script type="module" src="/code-copy.js" />
          </>
        )}
        {meta.lang === 'ja' ? (
          <link rel="stylesheet" href="/fonts/mplus-rounded-1c.css" />
        ) : null}
        {safeExtraStyles.map((href) => (
          <link key={href} rel="stylesheet" href={href} />
        ))}
        <script blocking="render" defer src="/app.js" />
        <script type="module" src="/glyph-hover.js" />
        {safeExtraScripts.map((src) => (
          <script key={src} type="module" src={src} />
        ))}
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          href="/fonts/allo-latin.woff2"
          crossorigin="anonymous"
        />
        {meta.lang === 'ja' ? (
          <>
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/fonts/mplus-rounded-1c-bold-kana.woff2"
              crossorigin="anonymous"
            />
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/fonts/mplus-rounded-1c-bold-kanji-core.woff2"
              crossorigin="anonymous"
            />
          </>
        ) : null}
        {meta.jsonLdScript ? (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: meta.jsonLdScript,
            }}
          />
        ) : null}
      </head>
      <body id="top">{children}</body>
    </html>
  );
}
