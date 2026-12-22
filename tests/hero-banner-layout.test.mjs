import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function createDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of [
    '0001_create_content_tables.sql',
    '0002_seed_initial_content.sql',
    '0003_add_work_thumbnails.sql',
    '0004_add_takumaru_dev_work.sql',
    '0005_seo_enrichment_and_ja_localization.sql',
    '0006_fix_work_note_links.sql',
    '0007_add_android_view_transition_note.sql',
    '0008_note_topics.sql',
  ]) {
    db.exec(readFileSync(resolve(rootDir, 'migrations', name), 'utf8'));
  }
  return db;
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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-hero-layout-test-'));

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

test('SSR homepages emit sticky layout-driven hero structure and event-driven reload restoration while detail routes omit hero track', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const path of ['/', '/ja']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.ok(
      html.includes(
        '<div class="banner-track"><div class="pinned"><div class="banner-frame"><div class="window"><img class="texture"'
      ),
      `${path} should render nested .banner-track > .pinned > .banner-frame > .window > .texture`
    );
    assert.doesNotMatch(html, /class="banner-slot"/);
    assert.ok(html.includes('class="refresh-label"'));
    assert.ok(html.includes('<div class="hero-space" aria-hidden="true"></div>'));
    assert.ok(html.includes('<div class="footer-opening" aria-hidden="true"></div>'));
    const workNav = html.match(/<nav class="work-nav">([\s\S]*?)<\/nav>/)?.[1] ?? '';
    assert.match(workNav, /^<a href="#work">[^<]+<\/a><button[^>]*class="button button-icon-on-narrow search-entry"/);
    const workActions = html.match(/<div class="work-actions">([\s\S]*?)<\/div><\/div>/)?.[1] ?? '';
    assert.doesNotMatch(workActions, /search-entry/);
    assert.match(workActions, /carousel-controls/);

    // Reload boot script replaces arbitrary rAF frame polling with lifecycle/scroll checks.
    assert.doesNotMatch(html, /restoreFrames/);
    assert.ok(html.includes("document.addEventListener('DOMContentLoaded', markRestoredScroll"));
    assert.ok(html.includes("window.addEventListener('scroll', markRestoredScroll"));
    assert.ok(html.includes("root.style.scrollBehavior = 'auto'"));
  }

  for (const detailPath of ['/works/takumaru-dev', '/notes/android-chrome-thumbnail-view-transitions', '/missing-page']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${detailPath}`), env);
    const html = await res.text();
    assert.doesNotMatch(html, /class="banner-track"|class="pinned"|class="banner-frame"/);
  }
});

test('styles.css uses sticky track geometry, shared fixed artwork alignment, and single scroll-timeline collapse', () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');

  assert.match(styles, /--collapsed-banner-height:\s*min\(24px,\s*var\(--rest-height\)\);/);
  assert.match(styles, /body:has\(\.pinned\)\s*\{\s*position:\s*relative;\s*\}/);
  assert.match(styles, /\.hero-space\s*\{\s*height:\s*calc\(100svh - var\(--rest-height\)\);\s*\}/);
  assert.match(
    styles,
    /\.banner-track\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*var\(--rest-height\) 0 calc\(var\(--opening-height\) \+ 100dvh - var\(--collapsed-banner-height\)\) 0;/
  );
  assert.match(
    styles,
    /\.pinned\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*height:\s*var\(--collapsed-banner-height\);/
  );
  assert.match(
    styles,
    /\.banner-frame\s*\{[^}]*height:\s*calc\(var\(--rest-height\) \+ var\(--pull-distance,\s*0px\)\);[^}]*clip-path:\s*inset\(0 0 var\(--collapse-trim,\s*0px\) 0\);/
  );
  assert.match(styles, /\.texture,\s*\.surface\s*\{[^}]*position:\s*fixed;/);
  assert.match(styles, /\.banner-frame\.returning\s*\{[^}]*transition:\s*height/);

  // Collapse timeline stays single-purpose; obsolete position-fixed compensation rules are gone.
  assert.match(
    styles,
    /@supports \(animation-timeline:\s*scroll\(root\)\) and \(animation-range:\s*1px 2px\)\s*\{\s*\.banner-frame\s*\{[^}]*animation:\s*collapse-banner auto var\(--md-easing-linear\) both;[^}]*animation-timeline:\s*scroll\(root\);[^}]*animation-range:\s*calc\(var\(--rest-height\) \* 2\) calc\(var\(--rest-height\) \* 3 - var\(--collapsed-banner-height\)\);/
  );
  assert.doesNotMatch(styles, /approach-top|align-window|hold-art|--banner-top|--trim\b|--footer-release|\.banner-slot/);

  // Intro reveal, skip on reload, and reduced motion rules remain intact.
  assert.match(styles, /\.loading-art \.window\s*\{[^}]*clip-path:/);
  assert.match(styles, /html\.banner-skip-reveal\.loading-art \.window\s*\{[^}]*clip-path:\s*none;/);
  assert.match(styles, /\.loading-art\.art-opening \.window\s*\{[^}]*clip-path:\s*inset\(0\);/);
  assert.match(styles, /@media \(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.loading-art \.window,\s*\.loading-art\.art-opening \.window\s*\{[^}]*clip-path:\s*none;/);
});

test('app.js shares unified artwork transform, applies collapse fallback only when needed, and binds PTR to .banner-frame', () => {
  const appJs = readFileSync(resolve(rootDir, 'src/client/app.js'), 'utf8');

  assert.match(appJs, /const bannerFrame = document\.querySelector\('\.banner-frame'\);/);
  assert.match(appJs, /bannerFrame\.style\.setProperty\('--collapse-trim'/);
  assert.match(appJs, /surface\.style\.transform = artTransform/);
  assert.match(appJs, /img\.style\.transform = artTransform/);
  assert.match(appJs, /bannerFrame\.style\.setProperty\('--pull-distance'/);
  assert.match(appJs, /const returningTarget = bannerFrame \?\? detailSlot;/);
  assert.match(appJs, /!\(reloaded && scrollY > 0\)/);

  assert.doesNotMatch(appJs, /--banner-top|--trim\b|--footer-release|footerOpeningIndex|frameTop/);
});
