import type { PropsWithChildren } from 'hono/jsx';
import { SITE_TITLE } from '../data/portfolio';

export interface LayoutProps {
  readonly title?: string;
  readonly preloadImage?: string | null;
}

const HEAD_BOOT_SCRIPT = `(() => {
  const root = document.documentElement;
  root.classList.add('loading-art');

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
      const match = /^\\/works\\/([^/]+)$/.exec(url.pathname);
      return match ? decodeURIComponent(match[1]) : null;
    } catch {
      return null;
    }
  }

  function isHomeUrl(urlString) {
    if (!urlString) return false;
    try {
      const url = new URL(urlString, location.href);
      return url.origin === location.origin && url.pathname === '/';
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

  if (location.pathname !== '/') {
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

export function Layout({ title = SITE_TITLE, preloadImage, children }: PropsWithChildren<LayoutProps>) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        <title>{title}</title>
        <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
        <style
          dangerouslySetInnerHTML={{
            __html: '@media (prefers-reduced-motion: no-preference){@view-transition{navigation:auto;}}',
          }}
        />
        <script
          data-preload-image={preloadImage || undefined}
          dangerouslySetInnerHTML={{
            __html: HEAD_BOOT_SCRIPT,
          }}
        />
        {preloadImage ? (
          <link rel="preload" as="image" href={preloadImage} fetchpriority="high" />
        ) : null}
        <link rel="stylesheet" href="/styles.css" />
        <script blocking="render" defer src="/app.js" />
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          href="/fonts/allo-latin.woff2"
          crossorigin="anonymous"
        />
      </head>
      <body id="top">{children}</body>
    </html>
  );
}
