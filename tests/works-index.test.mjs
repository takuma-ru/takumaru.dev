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
    '0009_add_six_engineering_notes.sql',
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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-works-index-test-'));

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

test('CSS defines 3/2/1 responsive work-grid reusing preview-box artwork fit and aligns HeroBanner search opposite Explore work', () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');

  assert.match(styles, /\.work-nav a\s*\{[^}]*left:\s*var\(--gutter\);[^}]*bottom:\s*max\(24px,\s*env\(safe-area-max-inset-bottom,\s*0px\)\);/);
  assert.match(styles, /\.work-nav \.search-entry\s*\{[^}]*right:\s*var\(--gutter\);[^}]*bottom:\s*calc\(max\(24px,\s*env\(safe-area-max-inset-bottom,\s*0px\)\)\s*-\s*10px\);/);
  assert.doesNotMatch(styles, /\.work-actions\s+\.search-entry/);

  assert.match(styles, /\.work-grid\s*\{[^}]*--grid-columns:\s*3;[^}]*grid-template-columns:\s*repeat\(var\(--grid-columns\),\s*minmax\(0,\s*1fr\)\);/);
  assert.match(styles, /@media\s*\(max-width:\s*1024px\)\s*\{[\s\S]*?\.work-grid\s*\{\s*--grid-columns:\s*2;\s*\}/);
  assert.match(styles, /@media\s*\(max-width:\s*704px\)\s*\{[\s\S]*?\.work-grid\s*\{\s*--grid-columns:\s*1;\s*\}/);
  assert.match(styles, /\.work-list \.preview-box img,\s*\.work-grid \.preview-box img\s*\{\s*object-fit:\s*contain;\s*\}/);
  assert.match(styles, /\.work-detail:has\(\.works-index\)\s*\{\s*max-width:\s*none;\s*\}/);
  assert.match(styles, /\.work-detail-body:not\(\.is-vt-paired\)/);
});

test('EN and JA homepages keep carousel + HeroBanner search, replace Archive disclosure with count link, and /works renders full split index + SEO + search', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const expectedSelected = ['takumaru-dev', 'dathra', 'rlse-ts', 'auto-story-generator', 'vue-swipe-modal'];
  const expectedArchive = ['chisk-taskmgt', 'vue-library-docs'];
  const allWorks = [...expectedSelected, ...expectedArchive];

  for (const [homePath, indexPath, expectedPrefix, expectedLang, expectedCountLabel, expectedTotalLabel] of [
    ['/', '/works', '/works/', 'en', 'View all 7 works', '7 works'],
    ['/ja', '/ja/works', '/ja/works/', 'ja', 'すべての作品を見る（7件）', '7件'],
  ]) {
    const homeRes = await workerApp.fetch(new Request(`https://takumaru.dev${homePath}`), env);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();

    assert.doesNotMatch(homeHtml, /<details class="archive">/);
    assert.ok(homeHtml.includes('id="selected-work-track"'));
    assert.ok(
      homeHtml.includes(`<p class="works-more"><a class="work-link" href="${indexPath}">${expectedCountLabel}</a></p>`),
      `${homePath} should render localized dynamic count link to ${indexPath}`
    );

    const workNav = homeHtml.match(/<nav class="work-nav">([\s\S]*?)<\/nav>/)?.[1] ?? '';
    assert.match(workNav, /<a href="#work">[^<]+<\/a>/);
    assert.match(workNav, /<button[^>]*\bhidden(?:="")?[^>]*\bclass="button button-icon-on-narrow search-entry"/);
    const workSection = homeHtml.match(/<section id="work"[\s\S]*?<\/section>/)?.[0] ?? '';
    assert.doesNotMatch(workSection, /search-entry/);
    assert.match(workSection, /carousel-controls/);

    const indexRes = await workerApp.fetch(new Request(`https://takumaru.dev${indexPath}`), env);
    assert.equal(indexRes.status, 200);
    const indexHtml = await indexRes.text();

    assert.ok(indexHtml.includes(`<html lang="${expectedLang}"`));
    assert.match(indexHtml, /<main class="page-content work-detail">/);
    assert.ok(indexHtml.includes(`<nav class="work-detail-nav"><a href="${homePath}#work">`));
    assert.match(
      indexHtml,
      new RegExp(`<div class="work-detail-header"><h1 tabindex="-1"${expectedLang === 'ja' ? ' lang="en"' : ''}>Works</h1><p class="work-detail-meta">${expectedTotalLabel}</p></div>`)
    );
    assert.doesNotMatch(indexHtml, /<details|<\/summary>/);
    assert.doesNotMatch(indexHtml, /note-topics/);
    assert.ok(indexHtml.includes(`rel="canonical" href="https://takumaru.dev${indexPath}"`));
    assert.ok(indexHtml.includes('rel="alternate" hreflang="en" href="https://takumaru.dev/works"'));
    assert.ok(indexHtml.includes('rel="alternate" hreflang="ja" href="https://takumaru.dev/ja/works"'));
    assert.ok(indexHtml.includes('rel="alternate" hreflang="x-default" href="https://takumaru.dev/works"'));
    assert.ok(indexHtml.includes('"@type":"CollectionPage"'));
    assert.ok(indexHtml.includes('"@type":"BreadcrumbList"'));

    const worksBody = indexHtml.match(/<div id="work" class="work-detail-body works-index">([\s\S]*?)<\/div><\/div><\/article>/)?.[1] ?? '';
    const sections = [...worksBody.matchAll(/<section aria-labelledby="([^"]+)">([\s\S]*?)<\/section>/g)];
    assert.equal(sections.length, 2);
    assert.equal(sections[0][1], 'selected-work-heading');
    assert.equal(sections[1][1], 'archive-work-heading');

    const selectedSlugs = [...sections[0][2].matchAll(/<li id="work-([^"]+)">/g)].map((m) => m[1]);
    const archiveSlugs = [...sections[1][2].matchAll(/<li id="work-([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(selectedSlugs, expectedSelected);
    assert.deepEqual(archiveSlugs, expectedArchive);

    for (const slug of allWorks) {
      assert.ok(worksBody.includes(`data-work-title="${slug}"`), `${indexPath} missing title attr for ${slug}`);
      assert.ok(worksBody.includes(`data-work-thumb="${slug}"`), `${indexPath} missing thumb attr for ${slug}`);
      assert.ok(worksBody.includes(`data-work-meta="${slug}"`), `${indexPath} missing meta attr for ${slug}`);

      const detailHref = `${expectedPrefix}${slug}`;
      const detailRes = await workerApp.fetch(new Request(`https://takumaru.dev${detailHref}`), env);
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.ok(detailHtml.includes(`<nav class="work-detail-nav"><a href="${indexPath}">`), `${detailHref} back href should point to ${indexPath}`);
      assert.ok(detailHtml.includes(`data-work-title="${slug}"`));
      assert.ok(detailHtml.includes(`data-work-thumb="${slug}"`));
      assert.ok(detailHtml.includes(`data-work-meta="${slug}"`), `${detailHref} should expose data-work-meta for both selected and archive`);
    }

    const searchRes = await workerApp.fetch(new Request(`https://takumaru.dev${expectedLang === 'ja' ? '/ja' : ''}/search-index.json`), env);
    assert.equal(searchRes.status, 200);
    const searchItems = await searchRes.json();
    const searchWorkSlugs = searchItems
      .filter((item) => item.kind === 'work')
      .map((item) => item.href.replace(expectedPrefix, ''));
    assert.deepEqual(searchWorkSlugs, allWorks);
  }

  const sitemap = await (await workerApp.fetch(new Request('https://takumaru.dev/sitemap.xml'), env)).text();
  assert.ok(sitemap.includes('<loc>https://takumaru.dev/works</loc>'));
  assert.ok(sitemap.includes('<loc>https://takumaru.dev/ja/works</loc>'));
});

test('Works count link updates dynamically and /ja/works returns 404 when no JA works are published', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  db.exec('UPDATE works SET published_ja = 0');
  assert.equal((await workerApp.fetch(new Request('https://takumaru.dev/ja/works'), env)).status, 404);
  const enWorksRes = await workerApp.fetch(new Request('https://takumaru.dev/works'), env);
  assert.equal(enWorksRes.status, 200);
  const enWorksHtml = await enWorksRes.text();
  assert.doesNotMatch(enWorksHtml, /hreflang="ja"/);

  db.exec("UPDATE works SET published = 0 WHERE slug = 'vue-library-docs'");
  const enHomeHtml = await (await workerApp.fetch(new Request('https://takumaru.dev/'), env)).text();
  assert.ok(enHomeHtml.includes('<a class="work-link" href="/works">View all 6 works</a>'));
});
