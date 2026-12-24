import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createFixtureDatabase } from './helpers/d1-fixtures.mjs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appJsSource = readFileSync(resolve(rootDir, 'src/client/app.js'), 'utf8');
const stylesCss = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');

function createDb() {
  return createFixtureDatabase(DatabaseSync);
}

function wrapSqliteAsD1(sqliteDb) {
  function stmt(sql, args = []) {
    return {
      bind(...b) {
        return stmt(sql, b);
      },
      async all() {
        return { results: sqliteDb.prepare(sql).all(...args) };
      },
      async first() {
        return sqliteDb.prepare(sql).get(...args) ?? null;
      },
    };
  }
  return {
    prepare(sql) {
      return stmt(sql);
    },
    async batch(stmts) {
      return Promise.all(stmts.map((s) => s.all()));
    },
  };
}

let tempDir;
let workerApp;

before(async () => {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-safari-vt-test-'));

  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/index.tsx')],
    outfile: join(tempDir, 'worker.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    jsx: 'automatic',
    jsxImportSource: 'hono/jsx',
  });

  workerApp = require(join(tempDir, 'worker.cjs')).default;
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

function extractHeadBootScript(html) {
  const match = html.match(/<script(?:\s+data-preload-image="([^"]*)")?>([\s\S]*?)<\/script>/);
  assert.ok(match, 'SSR HTML must include head boot script');
  return {
    preloadImage: match[1] ?? '',
    script: match[2],
  };
}

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(...names) {
      for (const n of names) set.add(n);
    },
    remove(...names) {
      for (const n of names) set.delete(n);
    },
    toggle(name, force) {
      if (force === undefined) {
        if (set.has(name)) set.delete(name);
        else set.add(name);
      } else if (force) {
        set.add(name);
      } else {
        set.delete(name);
      }
    },
    contains(name) {
      return set.has(name);
    },
    toArray() {
      return [...set];
    },
  };
}

function makeStyle() {
  const props = new Map();
  return {
    viewTransitionName: '',
    scrollBehavior: '',
    transform: '',
    backgroundPosition: '',
    setProperty(k, v) {
      props.set(k, String(v));
    },
    getPropertyValue(k) {
      return props.get(k) ?? '';
    },
    removeProperty(k) {
      props.delete(k);
    },
  };
}

function makeElement({
  tagName = 'DIV',
  dataset = {},
  textContent = '',
  classes = [],
  attrs = {},
  rect = { top: 100, bottom: 200, left: 20, right: 320, width: 300, height: 100 },
  children = [],
  parentDetailHeader = null,
} = {}) {
  const listeners = new Map();
  const el = {
    tagName,
    dataset: { ...dataset },
    textContent,
    classList: makeClassList(classes),
    style: makeStyle(),
    children,
    _attrs: { ...attrs },
    _rect: rect,
    _parentDetailHeader: parentDetailHeader,
    loading: attrs.loading ?? 'eager',
    decoding: attrs.decoding ?? 'sync',
    fetchPriority: attrs.fetchpriority ?? 'auto',
    complete: true,
    naturalWidth: 800,
    offsetLeft: 0,
    offsetWidth: rect.width,
    clientWidth: 1000,
    scrollLeft: 0,
    open: false,
    decode() {
      return Promise.resolve();
    },
    getAttribute(name) {
      return this._attrs[name] ?? null;
    },
    setAttribute(name, val) {
      this._attrs[name] = String(val);
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this._attrs, name);
    },
    removeAttribute(name) {
      delete this._attrs[name];
    },
    getBoundingClientRect() {
      return this._rect;
    },
    scrollIntoView() {},
    scrollTo({ left } = {}) {
      if (typeof left === 'number') this.scrollLeft = left;
    },
    focus() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(event) {
      for (const fn of listeners.get(event.type) ?? []) {
        fn(event);
      }
      return true;
    },
    closest(selector) {
      if (selector === '.work-detail-header') return this._parentDetailHeader;
      if (selector === 'li') return this._parentLi ?? null;
      if (selector === '.archive') return this._inArchive ? { open: false } : null;
      return null;
    },
    querySelector(selector) {
      if (selector === 'img') return this._img ?? null;
      for (const child of this.children) {
        if (child._matches?.(selector)) return child;
        const nested = child.querySelector?.(selector);
        if (nested) return nested;
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
  return el;
}

function createHomeDom({ lang, workSlugs = [], noteSlugs = [] }) {
  const workItems = workSlugs.map((slug) => {
    const img = makeElement({ tagName: 'IMG', attrs: { src: `/thumbnails/${slug}.webp` } });
    const thumb = makeElement({
      tagName: 'A',
      dataset: { workThumb: slug },
      attrs: { 'data-work-thumb': slug, href: `${lang === 'ja' ? '/ja' : ''}/works/${slug}` },
      classes: ['preview-box', 'has-thumb'],
    });
    thumb._img = img;
    const title = makeElement({
      tagName: 'H3',
      dataset: { workTitle: slug },
      attrs: { 'data-work-title': slug },
      textContent: `Title ${slug}`,
    });
    const meta = makeElement({
      tagName: 'P',
      dataset: { workMeta: slug },
      attrs: { 'data-work-meta': slug },
      textContent: 'Web · 2026',
    });
    const li = makeElement({ tagName: 'LI', children: [title, thumb, meta] });
    thumb._parentLi = li;
    title._parentLi = li;
    meta._parentLi = li;
    thumb._matches = (sel) => sel === `[data-work-thumb="${slug}"]`;
    title._matches = (sel) => sel === `[data-work-title="${slug}"]`;
    meta._matches = (sel) => sel === `[data-work-meta="${slug}"]`;
    return { slug, li, thumb, title, meta };
  });

  const noteItems = noteSlugs.map((slug) => {
    const date = makeElement({
      tagName: 'TIME',
      dataset: { noteDate: slug },
      attrs: { 'data-note-date': slug },
      textContent: 'Dec 11, 2026',
    });
    const title = makeElement({
      tagName: 'H3',
      dataset: { noteTitle: slug },
      attrs: { 'data-note-title': slug },
      textContent: `Note ${slug}`,
    });
    const li = makeElement({ tagName: 'LI', children: [date, title] });
    date._parentLi = li;
    title._parentLi = li;
    date._matches = (sel) => sel === `[data-note-date="${slug}"]`;
    title._matches = (sel) => sel === `[data-note-title="${slug}"]`;
    return { slug, li, title, date };
  });

  return {
    kind: 'home',
    lang,
    workItems,
    noteItems,
    querySelector(sel) {
      for (const item of workItems) {
        if (sel === `[data-work-thumb="${item.slug}"]`) return item.thumb;
        if (sel === `[data-work-title="${item.slug}"]`) return item.title;
        if (sel === `[data-work-meta="${item.slug}"]`) return item.meta;
      }
      for (const item of noteItems) {
        if (sel === `#notes [data-note-title="${item.slug}"]` || sel === `[data-note-title="${item.slug}"]`) {
          return item.title;
        }
        if (sel === `#notes [data-note-date="${item.slug}"]` || sel === `[data-note-date="${item.slug}"]`) {
          return item.date;
        }
      }
      return null;
    },
    querySelectorAll(sel) {
      for (const item of workItems) {
        if ((sel.includes('.work-list > li:has(') || sel.includes('.work-grid > li:has(')) && sel.includes(`"${item.slug}"`)) {
          return [item.li];
        }
      }
      for (const item of noteItems) {
        if (sel.includes(`#notes li:has(`) && sel.includes(`"${item.slug}"`)) {
          return [item.li];
        }
      }
      return [];
    },
  };
}

function createWorkDetailDom({ lang, slug, nextSlug = null }) {
  const detailHeader = makeElement({ tagName: 'DIV', classes: ['work-detail-header'] });
  const img = makeElement({ tagName: 'IMG', attrs: { src: `/thumbnails/${slug}.webp` } });
  const thumb = makeElement({
    tagName: 'DIV',
    dataset: { workThumb: slug },
    attrs: { 'data-work-thumb': slug },
    classes: ['preview-box', 'has-thumb'],
  });
  thumb._img = img;
  const title = makeElement({
    tagName: 'H1',
    dataset: { workTitle: slug },
    attrs: { 'data-work-title': slug },
    textContent: `Work ${slug}`,
    parentDetailHeader: detailHeader,
  });
  const meta = makeElement({
    tagName: 'P',
    dataset: { workMeta: slug },
    attrs: { 'data-work-meta': slug },
    textContent: 'Web · 2026',
    parentDetailHeader: detailHeader,
  });
  thumb._matches = (sel) => sel === `[data-work-thumb="${slug}"]`;
  title._matches = (sel) => sel === `[data-work-title="${slug}"]`;
  meta._matches = (sel) => sel === `[data-work-meta="${slug}"]`;

  const article = makeElement({ tagName: 'ARTICLE', children: [title, meta, thumb] });

  let nextWork = null;
  if (nextSlug) {
    const nextImg = makeElement({ tagName: 'IMG', attrs: { src: `/thumbnails/${nextSlug}.webp` } });
    const nextThumb = makeElement({
      tagName: 'SPAN',
      dataset: { workThumb: nextSlug },
      attrs: { 'data-work-thumb': nextSlug },
      classes: ['preview-box', 'has-thumb'],
    });
    nextThumb._img = nextImg;
    const nextTitle = makeElement({
      tagName: 'STRONG',
      dataset: { workTitle: nextSlug },
      attrs: { 'data-work-title': nextSlug },
      textContent: `Work ${nextSlug}`,
    });
    nextThumb._matches = (sel) => sel === `[data-work-thumb="${nextSlug}"]`;
    nextTitle._matches = (sel) => sel === `[data-work-title="${nextSlug}"]`;
    nextWork = makeElement({ tagName: 'A', classes: ['next-work'], children: [nextTitle, nextThumb] });
    nextWork._nextTitle = nextTitle;
    nextWork._nextThumb = nextThumb;
  }

  return {
    kind: 'work',
    lang,
    slug,
    detailHeader,
    thumb,
    title,
    meta,
    article,
    nextWork,
    querySelector(sel) {
      if (sel === '[data-work-thumb]' || sel === `[data-work-thumb="${slug}"]`) return thumb;
      if (sel === `[data-work-title="${slug}"]`) return title;
      if (sel === `[data-work-meta="${slug}"]`) return meta;
      if (sel === '.work-detail article') return article;
      if (sel === '.next-work') return nextWork;
      if (nextWork && nextSlug && sel === `.next-work [data-work-title="${nextSlug}"]`) {
        return nextWork._nextTitle;
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
}

function createNoteDetailDom({ lang, slug }) {
  const detailHeader = makeElement({ tagName: 'DIV', classes: ['work-detail-header'] });
  const title = makeElement({
    tagName: 'H1',
    dataset: { noteTitle: slug },
    attrs: { 'data-note-title': slug },
    textContent: `Note ${slug}`,
    parentDetailHeader: detailHeader,
  });
  const date = makeElement({
    tagName: 'TIME',
    dataset: { noteDate: slug },
    attrs: { 'data-note-date': slug },
    textContent: 'Dec 11, 2026',
    parentDetailHeader: detailHeader,
  });
  return {
    kind: 'note',
    lang,
    slug,
    detailHeader,
    title,
    date,
    querySelector(sel) {
      if (sel === `[data-note-title="${slug}"]`) return title;
      if (sel === `[data-note-date="${slug}"]`) return date;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
}

function runSimulatedPage({
  url,
  html,
  dom,
  sessionStorageMap,
  perfType = 'navigate',
  nativeActivation = undefined,
  referrer = '',
  reducedMotion = false,
}) {
  const { preloadImage, script: bootScript } = extractHeadBootScript(html);
  const windowListeners = new Map();
  const docListeners = new Map();
  const headChildren = [];
  let currentUrl = new URL(url, 'https://takumaru.dev').href;
  let scrollTop = 0;

  const storage = {
    getItem(key) {
      return sessionStorageMap.has(key) ? sessionStorageMap.get(key) : null;
    },
    setItem(key, val) {
      sessionStorageMap.set(key, String(val));
    },
    removeItem(key) {
      sessionStorageMap.delete(key);
    },
  };

  const docEl = {
    lang: dom.lang,
    dataset: {},
    classList: makeClassList(),
    style: makeStyle(),
  };

  const locationObj = {
    get href() {
      return currentUrl;
    },
    get origin() {
      return new URL(currentUrl).origin;
    },
    get pathname() {
      return new URL(currentUrl).pathname;
    },
    get search() {
      return new URL(currentUrl).search;
    },
    get hash() {
      return new URL(currentUrl).hash;
    },
    get protocol() {
      return new URL(currentUrl).protocol;
    },
  };

  const documentObj = {
    documentElement: docEl,
    body: makeElement({ tagName: 'BODY' }),
    referrer,
    readyState: 'complete',
    currentScript: { dataset: preloadImage ? { preloadImage } : {} },
    fonts: { ready: Promise.resolve() },
    head: {
      appendChild(node) {
        headChildren.push(node);
      },
      append(...nodes) {
        headChildren.push(...nodes);
      },
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), rel: '', blocking: '', href: '', media: '', as: '', fetchPriority: '', type: '', textContent: '' };
    },
    querySelector(sel) {
      if (sel.startsWith('meta[')) return null;
      return dom.querySelector(sel);
    },
    querySelectorAll(sel) {
      return dom.querySelectorAll(sel);
    },
    getElementById() {
      return null;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener() {},
  };

  const context = {
    console,
    URL,
    CSS: {
      escape: (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`),
      supports: (prop) => prop.startsWith('view-transition-name'),
    },
    HTMLScriptElement: { supports: () => false },
    ResizeObserver: class {
      observe() {}
    },
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    Animation: class {
      constructor() {
        this.currentTime = 0;
        this.effect = { getComputedTiming: () => ({ progress: 1 }) };
      }
    },
    KeyframeEffect: class {},
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    XMLHttpRequest: class {
      open() {}
      send() {
        this.onerror?.();
      }
    },
    Image: class {},
    Date,
    Math,
    Number,
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => {
      fn(0);
      return 1;
    },
    cancelAnimationFrame: () => {},
    matchMedia: (q) => ({
      matches: reducedMotion && q.includes('reduce'),
      addEventListener() {},
    }),
    getComputedStyle: () => ({
      scrollPaddingTop: '24px',
      getPropertyValue: () => 'cubic-bezier(.2, 0, 0, 1)',
    }),
    performance: {
      now: () => 0,
      getEntriesByType: (kind) => (kind === 'navigation' ? [{ type: perfType }] : []),
    },
    sessionStorage: storage,
    localStorage: {
      getItem: () => null,
      setItem() {},
      removeItem() {},
    },
    history: {
      state: null,
      pushState(_s, _t, next) {
        currentUrl = new URL(next, currentUrl).href;
      },
      replaceState(_s, _t, next) {
        currentUrl = new URL(next, currentUrl).href;
      },
    },
    navigator: {},
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 2,
    get scrollY() {
      return scrollTop;
    },
    scrollTo({ top } = {}) {
      if (typeof top === 'number') scrollTop = top;
    },
    location: locationObj,
    document: documentObj,
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    removeEventListener() {},
  };

  if (nativeActivation !== undefined) {
    context.window = context;
    context.navigation = { activation: nativeActivation };
  } else {
    context.window = context;
  }

  vm.createContext(context);
  vm.runInContext(bootScript, context);
  vm.runInContext(appJsSource, context);

  return {
    context,
    headChildren,
    get currentUrl() {
      return currentUrl;
    },
    hasRenderGateInstalled() {
      return headChildren.some((node) => node.rel === 'stylesheet' && node.href === '/vt-gate.css');
    },
    isRenderGateReleased() {
      const gate = headChildren.find((node) => node.rel === 'stylesheet' && node.href === '/vt-gate.css');
      return Boolean(gate && gate.media === 'not all' && gate.blocking === '');
    },
    async dispatchWindow(type, eventInit = {}) {
      const evt = { type, ...eventInit };
      for (const fn of windowListeners.get(type) ?? []) {
        fn(evt);
      }
      await new Promise((r) => setTimeout(r, 0));
      return evt;
    },
  };
}

function createPendingVt() {
  let resolveFinished;
  const finished = new Promise((resolve) => {
    resolveFinished = resolve;
  });
  return {
    viewTransition: { finished },
    async finish() {
      resolveFinished();
      await new Promise((r) => setTimeout(r, 0));
    },
  };
}

test('Safari CSS and Layout view-transition compatibility contracts remain intact', () => {
  assert.match(stylesCss, /@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*@view-transition\s*\{\s*navigation:\s*auto;\s*\}/);
  assert.match(stylesCss, /\[data-work-thumb\]\s*\{\s*view-transition-class:\s*work-thumb;\s*\}/);
  assert.match(stylesCss, /\[data-work-title\]\s*\{\s*view-transition-class:\s*work-title;\s*\}/);
  assert.match(stylesCss, /\[data-work-meta\]\s*\{\s*view-transition-class:\s*work-meta;\s*\}/);
  assert.match(stylesCss, /\[data-note-title\]\s*\{\s*view-transition-class:\s*note-title;\s*\}/);
  assert.match(stylesCss, /\[data-note-date\]\s*\{[^}]*display:\s*inline-block;[^}]*view-transition-class:\s*note-date;/);
  assert.match(appJsSource, /function initNavigationPrefetch\(\)/);
  assert.match(appJsSource, /speculationrules/);
});

test('EN and JA Work and Notes shared transitions work when window.navigation is absent (Safari 18.2+ model), including BFCache and #notes hash strip', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [locale, homePath, workPath, workBackHref, notePath, noteBackHref] of [
    [
      'en',
      '/',
      '/works/fixture-work-alpha',
      '/#work',
      '/notes/fixture-note-alpha',
      '/#notes',
    ],
    [
      'ja',
      '/ja',
      '/ja/works/fixture-work-alpha',
      '/ja#work',
      '/ja/notes/fixture-note-alpha',
      '/ja#notes',
    ],
  ]) {
    const [homeHtml, workHtml, noteHtml] = await Promise.all([
      workerApp.fetch(new Request(`https://takumaru.dev${homePath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${workPath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${notePath}`), env).then((r) => r.text()),
    ]);

    const storage = new Map();
    const homeDom = createHomeDom({
      lang: locale,
      workSlugs: ['fixture-work-alpha'],
      noteSlugs: ['fixture-note-alpha'],
    });
    const homePage = runSimulatedPage({
      url: homePath,
      html: homeHtml,
      dom: homeDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(homePage.hasRenderGateInstalled(), false);

    // 1. Forward Home -> Work without window.navigation
    const vt1 = createPendingVt();
    await homePage.dispatchWindow('pageswap', {
      viewTransition: vt1.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${homePath}` },
        entry: { url: `https://takumaru.dev${workPath}` },
      },
    });
    assert.equal(homeDom.workItems[0].thumb.style.viewTransitionName, 'work-thumb-fixture-work-alpha');
    assert.ok(storage.has('vt-navigation-handoff'));

    const workDom = createWorkDetailDom({ lang: locale, slug: 'fixture-work-alpha', nextSlug: 'fixture-archive-alpha' });
    const workPage = runSimulatedPage({
      url: workPath,
      html: workHtml,
      dom: workDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(workPage.hasRenderGateInstalled(), true);
    assert.equal(workPage.isRenderGateReleased(), true);
    assert.equal(storage.has('vt-navigation-handoff'), false, 'handoff should be consumed by app.js');

    await workPage.dispatchWindow('pagereveal', {
      viewTransition: vt1.viewTransition,
    });
    assert.equal(workDom.thumb.style.viewTransitionName, 'work-thumb-fixture-work-alpha');
    assert.equal(workDom.title.style.viewTransitionName, 'work-title-fixture-work-alpha');
    assert.equal(workDom.meta.style.viewTransitionName, 'work-meta-fixture-work-alpha');
    assert.equal(workDom.detailHeader.classList.contains('is-vt-paired'), true);
    await vt1.finish();
    assert.equal(workDom.thumb.style.viewTransitionName, '');

    // 2. BFCache Back Work -> Home (where performance entry on persisted Home is still 'navigate')
    const vt2 = createPendingVt();
    await workPage.dispatchWindow('pageswap', {
      viewTransition: vt2.viewTransition,
      activation: {
        navigationType: 'traverse',
        from: { url: `https://takumaru.dev${workPath}` },
        entry: { url: `https://takumaru.dev${homePath}` },
      },
    });
    assert.equal(workDom.thumb.style.viewTransitionName, 'work-thumb-fixture-work-alpha');
    assert.ok(storage.has('vt-navigation-handoff'));

    await homePage.dispatchWindow('pageshow', { persisted: true });
    assert.equal(homeDom.workItems[0].thumb.style.viewTransitionName, '');
    await homePage.dispatchWindow('pagereveal', {
      viewTransition: vt2.viewTransition,
    });
    assert.equal(homeDom.workItems[0].thumb.style.viewTransitionName, 'work-thumb-fixture-work-alpha');
    assert.equal(homeDom.workItems[0].title.style.viewTransitionName, 'work-title-fixture-work-alpha');
    assert.equal(homeDom.workItems[0].meta.style.viewTransitionName, 'work-meta-fixture-work-alpha');
    assert.equal(storage.has('vt-navigation-handoff'), false);
    await vt2.finish();

    // 3. Cold Back Work -> Home (new load with performance='back_forward')
    const vt3 = createPendingVt();
    await workPage.dispatchWindow('pageswap', {
      viewTransition: vt3.viewTransition,
      activation: {
        navigationType: 'traverse',
        from: { url: `https://takumaru.dev${workPath}` },
        entry: { url: `https://takumaru.dev${homePath}` },
      },
    });
    const coldHomeDom = createHomeDom({ lang: locale, workSlugs: ['fixture-work-alpha'] });
    const coldHomePage = runSimulatedPage({
      url: homePath,
      html: homeHtml,
      dom: coldHomeDom,
      sessionStorageMap: storage,
      perfType: 'back_forward',
    });
    assert.equal(coldHomePage.hasRenderGateInstalled(), true);
    await coldHomePage.dispatchWindow('pagereveal', {
      viewTransition: vt3.viewTransition,
    });
    assert.equal(coldHomeDom.workItems[0].thumb.style.viewTransitionName, 'work-thumb-fixture-work-alpha');
    await vt3.finish();

    // 4. Back to work link (#work)
    const vt4 = createPendingVt();
    await workPage.dispatchWindow('pageswap', {
      viewTransition: vt4.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${workPath}` },
        entry: { url: `https://takumaru.dev${workBackHref}` },
      },
    });
    const hashWorkHomeDom = createHomeDom({ lang: locale, workSlugs: ['fixture-work-alpha'] });
    const hashWorkHomePage = runSimulatedPage({
      url: workBackHref,
      html: homeHtml,
      dom: hashWorkHomeDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(hashWorkHomePage.hasRenderGateInstalled(), true);
    await hashWorkHomePage.dispatchWindow('pagereveal', {
      viewTransition: vt4.viewTransition,
    });
    assert.equal(hashWorkHomeDom.workItems[0].thumb.style.viewTransitionName, 'work-thumb-fixture-work-alpha');
    await vt4.finish();

    // 5. Forward Home -> Note and Back to notes (#notes with temporary replaceState hash stripping)
    const vt5 = createPendingVt();
    await homePage.dispatchWindow('pageswap', {
      viewTransition: vt5.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${homePath}` },
        entry: { url: `https://takumaru.dev${notePath}` },
      },
    });
    const noteDom = createNoteDetailDom({
      lang: locale,
      slug: 'fixture-note-alpha',
    });
    const notePage = runSimulatedPage({
      url: notePath,
      html: noteHtml,
      dom: noteDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    await notePage.dispatchWindow('pagereveal', {
      viewTransition: vt5.viewTransition,
    });
    assert.equal(noteDom.title.style.viewTransitionName, 'note-title-fixture-note-alpha');
    assert.equal(noteDom.date.style.viewTransitionName, 'note-date-fixture-note-alpha');
    assert.equal(noteDom.detailHeader.classList.contains('is-vt-paired'), true);
    await vt5.finish();

    const vt6 = createPendingVt();
    await notePage.dispatchWindow('pageswap', {
      viewTransition: vt6.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${notePath}` },
        entry: { url: `https://takumaru.dev${noteBackHref}` },
      },
    });
    const hashNoteHomeDom = createHomeDom({
      lang: locale,
      noteSlugs: ['fixture-note-alpha'],
    });
    const hashNoteHomePage = runSimulatedPage({
      url: noteBackHref,
      html: homeHtml,
      dom: hashNoteHomeDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(
      new URL(hashNoteHomePage.currentUrl).hash,
      '',
      'restoreHomeNoteTarget temporarily strips #notes before pagereveal'
    );
    await hashNoteHomePage.dispatchWindow('pagereveal', {
      viewTransition: vt6.viewTransition,
    });
    assert.equal(
      hashNoteHomeDom.noteItems[0].title.style.viewTransitionName,
      'note-title-fixture-note-alpha'
    );
    assert.equal(
      hashNoteHomeDom.noteItems[0].date.style.viewTransitionName,
      'note-date-fixture-note-alpha'
    );
    await vt6.finish();
    await hashNoteHomePage.dispatchWindow('load');
    assert.equal(new URL(hashNoteHomePage.currentUrl).hash, '#notes');
  }
});

test('Native activation is preferred when present, and next-work works with or without history indices', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };
  const workHtml = await workerApp.fetch(new Request('https://takumaru.dev/works/fixture-work-alpha'), env).then((r) => r.text());
  const nextHtml = await workerApp.fetch(new Request('https://takumaru.dev/works/fixture-archive-alpha'), env).then((r) => r.text());
  const storage = new Map();

  // Native activation: pageswap does NOT write vt-navigation-handoff
  const fixtureWorkAlphaDom = createWorkDetailDom({ lang: 'en', slug: 'fixture-work-alpha', nextSlug: 'fixture-archive-alpha' });
  const fixtureWorkAlphaNative = runSimulatedPage({
    url: '/works/fixture-work-alpha',
    html: workHtml,
    dom: fixtureWorkAlphaDom,
    sessionStorageMap: storage,
    nativeActivation: {
      navigationType: 'push',
      from: { url: 'https://takumaru.dev/' },
      entry: { url: 'https://takumaru.dev/works/fixture-work-alpha' },
    },
  });
  await fixtureWorkAlphaNative.dispatchWindow('pageswap', {
    viewTransition: { finished: Promise.resolve() },
    activation: {
      navigationType: 'push',
      from: { url: 'https://takumaru.dev/', index: 0 },
      entry: { url: 'https://takumaru.dev/works/fixture-archive-alpha', index: 1 },
    },
  });
  assert.equal(storage.has('vt-navigation-handoff'), false);
  assert.ok(storage.has('next-work-transition'));

  // Missing window.navigation + missing/negative entry.index on reverse traverse between next-work pages
  storage.clear();
  const chiskDom = createWorkDetailDom({ lang: 'en', slug: 'fixture-archive-alpha', nextSlug: 'rlse-ts' });
  const chiskPage = runSimulatedPage({
    url: '/works/fixture-archive-alpha',
    html: nextHtml,
    dom: chiskDom,
    sessionStorageMap: storage,
    perfType: 'navigate',
  });
  const vtNext = createPendingVt();
  await chiskPage.dispatchWindow('pageswap', {
    viewTransition: vtNext.viewTransition,
    activation: {
      navigationType: 'traverse',
      from: { url: 'https://takumaru.dev/works/fixture-archive-alpha', index: -1 },
      entry: { url: 'https://takumaru.dev/works/fixture-work-alpha', index: -1 },
    },
  });
  assert.equal(chiskDom.thumb.style.viewTransitionName, 'work-thumb-fixture-archive-alpha');
  assert.equal(chiskDom.title.style.viewTransitionName, 'work-title-fixture-archive-alpha');

  const fixtureWorkAlphaBackDom = createWorkDetailDom({ lang: 'en', slug: 'fixture-work-alpha', nextSlug: 'fixture-archive-alpha' });
  const fixtureWorkAlphaBackPage = runSimulatedPage({
    url: '/works/fixture-work-alpha',
    html: workHtml,
    dom: fixtureWorkAlphaBackDom,
    sessionStorageMap: storage,
    perfType: 'back_forward',
  });
  await fixtureWorkAlphaBackPage.dispatchWindow('pagereveal', {
    viewTransition: vtNext.viewTransition,
  });
  assert.equal(fixtureWorkAlphaBackDom.nextWork._nextThumb.style.viewTransitionName, 'work-thumb-fixture-archive-alpha');
  assert.equal(fixtureWorkAlphaBackDom.nextWork._nextTitle.style.viewTransitionName, 'work-title-fixture-archive-alpha');
  await vtNext.finish();
});

test('Reload, direct visit, stale handoff, cross-locale, and reduced motion do not pair transitions or install render gate', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };
  const [homeHtml, jaHomeHtml, workHtml] = await Promise.all([
    workerApp.fetch(new Request('https://takumaru.dev/'), env).then((r) => r.text()),
    workerApp.fetch(new Request('https://takumaru.dev/ja'), env).then((r) => r.text()),
    workerApp.fetch(new Request('https://takumaru.dev/works/fixture-work-alpha'), env).then((r) => r.text()),
  ]);

  // 1. Reload with valid-looking handoff + referrer must reject & clear handoff
  const storage = new Map();
  storage.set(
    'vt-navigation-handoff',
    JSON.stringify({
      from: 'https://takumaru.dev/',
      to: 'https://takumaru.dev/works/fixture-work-alpha',
      navigationType: 'push',
      ts: Date.now(),
    })
  );
  const reloadWorkDom = createWorkDetailDom({ lang: 'en', slug: 'fixture-work-alpha' });
  const reloadWork = runSimulatedPage({
    url: '/works/fixture-work-alpha',
    html: workHtml,
    dom: reloadWorkDom,
    sessionStorageMap: storage,
    perfType: 'reload',
    referrer: 'https://takumaru.dev/',
  });
  assert.equal(reloadWork.hasRenderGateInstalled(), false);
  assert.equal(storage.has('vt-navigation-handoff'), false);
  await reloadWork.dispatchWindow('pagereveal', { viewTransition: { finished: Promise.resolve() } });
  assert.equal(reloadWorkDom.thumb.style.viewTransitionName, '');

  // 2. Stale expired handoff (> 30s) must be rejected and cleared
  storage.set(
    'vt-navigation-handoff',
    JSON.stringify({
      from: 'https://takumaru.dev/',
      to: 'https://takumaru.dev/works/fixture-work-alpha',
      navigationType: 'push',
      ts: Date.now() - 60000,
    })
  );
  const staleWorkDom = createWorkDetailDom({ lang: 'en', slug: 'fixture-work-alpha' });
  const staleWork = runSimulatedPage({
    url: '/works/fixture-work-alpha',
    html: workHtml,
    dom: staleWorkDom,
    sessionStorageMap: storage,
    perfType: 'navigate',
  });
  assert.equal(staleWork.hasRenderGateInstalled(), false);
  assert.equal(storage.has('vt-navigation-handoff'), false);

  // 3. Cross-locale handoff (/works/fixture-work-alpha -> /ja) must be rejected and cleared
  storage.set(
    'vt-navigation-handoff',
    JSON.stringify({
      from: 'https://takumaru.dev/works/fixture-work-alpha',
      to: 'https://takumaru.dev/ja',
      navigationType: 'traverse',
      ts: Date.now(),
    })
  );
  storage.set('work-return-state', JSON.stringify({ slug: 'fixture-work-alpha', locale: 'en', thumbSrc: '/thumbnails/fixture-work-alpha.webp' }));
  const crossJaDom = createHomeDom({ lang: 'ja', workSlugs: ['fixture-work-alpha'] });
  const crossJa = runSimulatedPage({
    url: '/ja',
    html: jaHomeHtml,
    dom: crossJaDom,
    sessionStorageMap: storage,
    perfType: 'back_forward',
  });
  assert.equal(crossJa.hasRenderGateInstalled(), false);
  assert.equal(storage.has('vt-navigation-handoff'), false);
  assert.equal(storage.has('work-return-state'), false);
  await crossJa.dispatchWindow('pagereveal', { viewTransition: { finished: Promise.resolve() } });
  assert.equal(crossJaDom.workItems[0].thumb.style.viewTransitionName, '');

  // 4. Reduced motion clears handoff and skips render gate and pairing
  storage.set(
    'vt-navigation-handoff',
    JSON.stringify({
      from: 'https://takumaru.dev/',
      to: 'https://takumaru.dev/works/fixture-work-alpha',
      navigationType: 'push',
      ts: Date.now(),
    })
  );
  const reducedWorkDom = createWorkDetailDom({ lang: 'en', slug: 'fixture-work-alpha' });
  const reducedWork = runSimulatedPage({
    url: '/works/fixture-work-alpha',
    html: workHtml,
    dom: reducedWorkDom,
    sessionStorageMap: storage,
    perfType: 'navigate',
    reducedMotion: true,
  });
  assert.equal(reducedWork.hasRenderGateInstalled(), false);
  assert.equal(storage.has('vt-navigation-handoff'), false);
  await reducedWork.dispatchWindow('pagereveal', { viewTransition: { finished: Promise.resolve() } });
  assert.equal(reducedWorkDom.thumb.style.viewTransitionName, '');

  // 5. Direct visit to home with no handoff leaves no render gate
    const directHomeDom = createHomeDom({ lang: 'en', workSlugs: ['fixture-work-alpha'] });
  const directHome = runSimulatedPage({
    url: '/',
    html: homeHtml,
    dom: directHomeDom,
    sessionStorageMap: storage,
    perfType: 'navigate',
  });
  assert.equal(directHome.hasRenderGateInstalled(), false);
});

test('EN and JA /notes index and /notes/topics/:slug support list-to-detail transitions, scroll return, and Back for older notes', async () => {
  assert.match(appJsSource, /h2:not\(\.note-index h2\)/);
  assert.match(appJsSource, /notes\(\?:\\\/\(\?:topics\\\/\)\?\[\^\/\]\+\)\?/);

  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [locale, indexPath, topicPath, notePath] of [
    [
      'en',
      '/notes',
      '/notes/topics/fixture-topic',
      '/notes/fixture-note-alpha',
    ],
    [
      'ja',
      '/ja/notes',
      '/ja/notes/topics/fixture-topic',
      '/ja/notes/fixture-note-alpha',
    ],
  ]) {
    const slug = 'fixture-note-alpha';
    const [indexHtml, topicHtml, noteHtml] = await Promise.all([
      workerApp.fetch(new Request(`https://takumaru.dev${indexPath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${topicPath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${notePath}`), env).then((r) => r.text()),
    ]);

    const storage = new Map();
    const indexDom = createHomeDom({ lang: locale, noteSlugs: [slug] });
    const indexPage = runSimulatedPage({
      url: indexPath,
      html: indexHtml,
      dom: indexDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    indexPage.context.scrollTo({ top: 640 });

    // 1. Forward /notes -> older note
    const vtFwd = createPendingVt();
    await indexPage.dispatchWindow('pageswap', {
      viewTransition: vtFwd.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${indexPath}` },
        entry: { url: `https://takumaru.dev${notePath}` },
      },
    });
    assert.equal(indexDom.noteItems[0].title.style.viewTransitionName, `note-title-${slug}`);
    assert.equal(indexDom.noteItems[0].date.style.viewTransitionName, `note-date-${slug}`);
    const savedBefore = JSON.parse(storage.get('note-return-state'));
    assert.equal(savedBefore.fromPath, indexPath);
    assert.equal(savedBefore.scrollY, 640);

    const noteDom = createNoteDetailDom({ lang: locale, slug });
    const notePage = runSimulatedPage({
      url: notePath,
      html: noteHtml,
      dom: noteDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    await notePage.dispatchWindow('pagereveal', { viewTransition: vtFwd.viewTransition });
    assert.equal(noteDom.title.style.viewTransitionName, `note-title-${slug}`);
    assert.equal(noteDom.date.style.viewTransitionName, `note-date-${slug}`);
    await vtFwd.finish();

    // 2. Click Back to notes (/notes or /ja/notes) via push: restores scrollY and pairs reverse VT
    const vtBackPush = createPendingVt();
    await notePage.dispatchWindow('pageswap', {
      viewTransition: vtBackPush.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${notePath}` },
        entry: { url: `https://takumaru.dev${indexPath}` },
      },
    });
    const backIndexDom = createHomeDom({ lang: locale, noteSlugs: [slug] });
    const backIndexPage = runSimulatedPage({
      url: indexPath,
      html: indexHtml,
      dom: backIndexDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(backIndexPage.context.scrollY, 640);
    await backIndexPage.dispatchWindow('pagereveal', { viewTransition: vtBackPush.viewTransition });
    assert.equal(backIndexDom.noteItems[0].title.style.viewTransitionName, `note-title-${slug}`);
    assert.equal(backIndexDom.noteItems[0].date.style.viewTransitionName, `note-date-${slug}`);
    await vtBackPush.finish();

    // 3. Topic page -> older note -> Browser Back (traverse) to topic page
    storage.clear();
    const topicDom = createHomeDom({ lang: locale, noteSlugs: [slug] });
    const topicPage = runSimulatedPage({
      url: topicPath,
      html: topicHtml,
      dom: topicDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    topicPage.context.scrollTo({ top: 320 });

    const vtTopicFwd = createPendingVt();
    await topicPage.dispatchWindow('pageswap', {
      viewTransition: vtTopicFwd.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${topicPath}` },
        entry: { url: `https://takumaru.dev${notePath}` },
      },
    });
    const topicNoteDom = createNoteDetailDom({ lang: locale, slug });
    const topicNotePage = runSimulatedPage({
      url: notePath,
      html: noteHtml,
      dom: topicNoteDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    await topicNotePage.dispatchWindow('pagereveal', { viewTransition: vtTopicFwd.viewTransition });
    await vtTopicFwd.finish();

    const vtTopicBack = createPendingVt();
    await topicNotePage.dispatchWindow('pageswap', {
      viewTransition: vtTopicBack.viewTransition,
      activation: {
        navigationType: 'traverse',
        from: { url: `https://takumaru.dev${notePath}` },
        entry: { url: `https://takumaru.dev${topicPath}` },
      },
    });
    const coldTopicDom = createHomeDom({ lang: locale, noteSlugs: [slug] });
    const coldTopicPage = runSimulatedPage({
      url: topicPath,
      html: topicHtml,
      dom: coldTopicDom,
      sessionStorageMap: storage,
      perfType: 'back_forward',
    });
    assert.equal(coldTopicPage.context.scrollY, 320);
    await coldTopicPage.dispatchWindow('pagereveal', { viewTransition: vtTopicBack.viewTransition });
    assert.equal(coldTopicDom.noteItems[0].title.style.viewTransitionName, `note-title-${slug}`);
    assert.equal(coldTopicDom.noteItems[0].date.style.viewTransitionName, `note-date-${slug}`);
    await vtTopicBack.finish();

    // 4. Forward push click on a topic tag from a note detail page must NOT restore list state onto the topic page
    storage.clear();
    const vtTopicTag = createPendingVt();
    await topicNotePage.dispatchWindow('pageswap', {
      viewTransition: vtTopicTag.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${notePath}` },
        entry: { url: `https://takumaru.dev${topicPath}` },
      },
    });
    assert.equal(storage.has('note-return-state'), false);
    const fwdTopicDom = createHomeDom({ lang: locale, noteSlugs: [slug] });
    const fwdTopicPage = runSimulatedPage({
      url: topicPath,
      html: topicHtml,
      dom: fwdTopicDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    await fwdTopicPage.dispatchWindow('pagereveal', { viewTransition: vtTopicTag.viewTransition });
    assert.equal(fwdTopicDom.noteItems[0].title.style.viewTransitionName, '');
  }
});

test('EN and JA /works index (Selected + Archive), Home carousel, and direct entry support thumb/title/meta transitions and scroll return', async () => {
  assert.match(appJsSource, /works\(\?:\\\/\[\^\/\]\+\)\?/);

  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [locale, homePath, indexPath, selectedSlug, archiveSlug] of [
    ['en', '/', '/works', 'fixture-work-alpha', 'fixture-archive-alpha'],
    ['ja', '/ja', '/ja/works', 'fixture-work-alpha', 'fixture-archive-alpha'],
  ]) {
    const selectedPath = `${indexPath}/${selectedSlug}`;
    const archivePath = `${indexPath}/${archiveSlug}`;
    const [homeHtml, indexHtml, selectedHtml, archiveHtml] = await Promise.all([
      workerApp.fetch(new Request(`https://takumaru.dev${homePath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${indexPath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${selectedPath}`), env).then((r) => r.text()),
      workerApp.fetch(new Request(`https://takumaru.dev${archivePath}`), env).then((r) => r.text()),
    ]);

    // 1. /works Archive item -> /works/fixture-archive-alpha -> Back link (push) to /works restores scrollY and pairs thumb/title/meta
    const storage = new Map();
    const indexDom = createHomeDom({ lang: locale, workSlugs: [selectedSlug, archiveSlug] });
    const indexPage = runSimulatedPage({
      url: indexPath,
      html: indexHtml,
      dom: indexDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    indexPage.context.scrollTo({ top: 720 });

    const vtArchiveFwd = createPendingVt();
    await indexPage.dispatchWindow('pageswap', {
      viewTransition: vtArchiveFwd.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${indexPath}` },
        entry: { url: `https://takumaru.dev${archivePath}` },
      },
    });
    assert.equal(indexDom.workItems[1].thumb.style.viewTransitionName, `work-thumb-${archiveSlug}`);
    assert.equal(indexDom.workItems[1].title.style.viewTransitionName, `work-title-${archiveSlug}`);
    assert.equal(indexDom.workItems[1].meta.style.viewTransitionName, `work-meta-${archiveSlug}`);
    const savedArchive = JSON.parse(storage.get('work-return-state'));
    assert.equal(savedArchive.fromPath, indexPath);
    assert.equal(savedArchive.scrollY, 720);

    const archiveDetailDom = createWorkDetailDom({ lang: locale, slug: archiveSlug });
    const archiveDetailPage = runSimulatedPage({
      url: archivePath,
      html: archiveHtml,
      dom: archiveDetailDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(archiveDetailPage.hasRenderGateInstalled(), true);
    await archiveDetailPage.dispatchWindow('pagereveal', { viewTransition: vtArchiveFwd.viewTransition });
    assert.equal(archiveDetailDom.thumb.style.viewTransitionName, `work-thumb-${archiveSlug}`);
    assert.equal(archiveDetailDom.title.style.viewTransitionName, `work-title-${archiveSlug}`);
    assert.equal(archiveDetailDom.meta.style.viewTransitionName, `work-meta-${archiveSlug}`);
    await vtArchiveFwd.finish();

    const vtArchiveBackPush = createPendingVt();
    await archiveDetailPage.dispatchWindow('pageswap', {
      viewTransition: vtArchiveBackPush.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${archivePath}` },
        entry: { url: `https://takumaru.dev${indexPath}` },
      },
    });
    const backIndexDom = createHomeDom({ lang: locale, workSlugs: [selectedSlug, archiveSlug] });
    const backIndexPage = runSimulatedPage({
      url: indexPath,
      html: indexHtml,
      dom: backIndexDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(backIndexPage.context.scrollY, 720);
    assert.equal(backIndexPage.hasRenderGateInstalled(), true);
    await backIndexPage.dispatchWindow('pagereveal', { viewTransition: vtArchiveBackPush.viewTransition });
    assert.equal(backIndexDom.workItems[1].thumb.style.viewTransitionName, `work-thumb-${archiveSlug}`);
    assert.equal(backIndexDom.workItems[1].title.style.viewTransitionName, `work-title-${archiveSlug}`);
    assert.equal(backIndexDom.workItems[1].meta.style.viewTransitionName, `work-meta-${archiveSlug}`);
    await vtArchiveBackPush.finish();

    // 2. Home carousel -> /works/fixture-work-alpha -> Back link (push to /works) must NOT leak Home scrollY onto /works
    storage.clear();
    const homeDom = createHomeDom({ lang: locale, workSlugs: [selectedSlug] });
    const homePage = runSimulatedPage({
      url: homePath,
      html: homeHtml,
      dom: homeDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    homePage.context.scrollTo({ top: 540 });
    const vtHomeFwd = createPendingVt();
    await homePage.dispatchWindow('pageswap', {
      viewTransition: vtHomeFwd.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${homePath}` },
        entry: { url: `https://takumaru.dev${selectedPath}` },
      },
    });
    const selDetailDom = createWorkDetailDom({ lang: locale, slug: selectedSlug });
    const selDetailPage = runSimulatedPage({
      url: selectedPath,
      html: selectedHtml,
      dom: selDetailDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    await selDetailPage.dispatchWindow('pagereveal', { viewTransition: vtHomeFwd.viewTransition });
    await vtHomeFwd.finish();

    const vtHomeToIndex = createPendingVt();
    await selDetailPage.dispatchWindow('pageswap', {
      viewTransition: vtHomeToIndex.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${selectedPath}` },
        entry: { url: `https://takumaru.dev${indexPath}` },
      },
    });
    const crossIndexDom = createHomeDom({ lang: locale, workSlugs: [selectedSlug, archiveSlug] });
    const crossIndexPage = runSimulatedPage({
      url: indexPath,
      html: indexHtml,
      dom: crossIndexDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(crossIndexPage.context.scrollY, 0);
    await crossIndexPage.dispatchWindow('pagereveal', { viewTransition: vtHomeToIndex.viewTransition });
    assert.equal(crossIndexDom.workItems[0].thumb.style.viewTransitionName, `work-thumb-${selectedSlug}`);
    assert.equal(crossIndexDom.workItems[0].title.style.viewTransitionName, `work-title-${selectedSlug}`);
    assert.equal(crossIndexDom.workItems[0].meta.style.viewTransitionName, `work-meta-${selectedSlug}`);
    await vtHomeToIndex.finish();

    // 3. Direct entry to /works/fixture-archive-alpha -> Back link (push to /works) pairs reverse transitions
    storage.clear();
    const directDetailDom = createWorkDetailDom({ lang: locale, slug: archiveSlug });
    const directDetailPage = runSimulatedPage({
      url: archivePath,
      html: archiveHtml,
      dom: directDetailDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    const vtDirectBack = createPendingVt();
    await directDetailPage.dispatchWindow('pageswap', {
      viewTransition: vtDirectBack.viewTransition,
      activation: {
        navigationType: 'push',
        from: { url: `https://takumaru.dev${archivePath}` },
        entry: { url: `https://takumaru.dev${indexPath}` },
      },
    });
    const directReturnDom = createHomeDom({ lang: locale, workSlugs: [selectedSlug, archiveSlug] });
    const directReturnPage = runSimulatedPage({
      url: indexPath,
      html: indexHtml,
      dom: directReturnDom,
      sessionStorageMap: storage,
      perfType: 'navigate',
    });
    assert.equal(directReturnPage.hasRenderGateInstalled(), true);
    await directReturnPage.dispatchWindow('pagereveal', { viewTransition: vtDirectBack.viewTransition });
    assert.equal(directReturnDom.workItems[1].thumb.style.viewTransitionName, `work-thumb-${archiveSlug}`);
    assert.equal(directReturnDom.workItems[1].title.style.viewTransitionName, `work-title-${archiveSlug}`);
    assert.equal(directReturnDom.workItems[1].meta.style.viewTransitionName, `work-meta-${archiveSlug}`);
    await vtDirectBack.finish();
  }
});
