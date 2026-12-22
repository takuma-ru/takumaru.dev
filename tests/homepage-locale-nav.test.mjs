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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-home-locale-test-'));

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

test('EN and JA homepages omit HeroBanner locale-nav while keeping single reciprocal footer switch, head hreflang, and hero UI', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const enRes = await workerApp.fetch(new Request('https://takumaru.dev/'), env);
  assert.equal(enRes.status, 200);
  const enHtml = await enRes.text();

  const enHeader = enHtml.match(/<header>([\s\S]*?)<\/header>/)?.[1] ?? '';
  assert.ok(enHeader.includes('class="wordmark"'));
  assert.doesNotMatch(enHeader, /locale-nav|<nav\b|hreflang=/);
  assert.doesNotMatch(enHtml, /<nav class="locale-nav"/);

  assert.ok(enHtml.includes('rel="alternate" hreflang="ja" href="https://takumaru.dev/ja"'));
  assert.ok(enHtml.includes('class="refresh-label"'));
  assert.ok(enHtml.includes('<nav class="work-nav">'));

  const enFooter = enHtml.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)?.[1] ?? '';
  const enAnchorLangLinks = [...enHtml.matchAll(/<a\b[^>]*hreflang="(?:en|ja)"[^>]*>/g)];
  assert.equal(enAnchorLangLinks.length, 1);
  assert.ok(enFooter.includes(enAnchorLangLinks[0][0]));
  assert.match(enAnchorLangLinks[0][0], /href="\/ja"[^>]*hreflang="ja"[^>]*lang="ja"/);

  const jaRes = await workerApp.fetch(new Request('https://takumaru.dev/ja'), env);
  assert.equal(jaRes.status, 200);
  const jaHtml = await jaRes.text();

  const jaHeader = jaHtml.match(/<header>([\s\S]*?)<\/header>/)?.[1] ?? '';
  assert.ok(jaHeader.includes('class="wordmark"'));
  assert.doesNotMatch(jaHeader, /locale-nav|<nav\b|hreflang=/);
  assert.doesNotMatch(jaHtml, /<nav class="locale-nav"/);

  assert.ok(jaHtml.includes('rel="alternate" hreflang="en" href="https://takumaru.dev/"'));
  assert.ok(jaHtml.includes('class="refresh-label"'));
  assert.ok(jaHtml.includes('<nav class="work-nav">'));

  const jaFooter = jaHtml.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)?.[1] ?? '';
  const jaAnchorLangLinks = [...jaHtml.matchAll(/<a\b[^>]*hreflang="(?:en|ja)"[^>]*>/g)];
  assert.equal(jaAnchorLangLinks.length, 1);
  assert.ok(jaFooter.includes(jaAnchorLangLinks[0][0]));
  assert.match(jaAnchorLangLinks[0][0], /href="\/"[^>]*hreflang="en"[^>]*lang="en"/);
});

test('Detail pages omit topbar locale-nav and orphan CSS while keeping back links, breadcrumbs, SEO alternates, and single reciprocal footer switch', async () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.doesNotMatch(styles, /\.locale-nav\s*\{/);
  assert.doesNotMatch(styles, /\.detail-topbar\s*\{/);
  assert.match(styles, /\.work-detail-nav\s*\{[^}]*margin-bottom:\s*16px;/);
  assert.match(styles, /\.site-footer > \.breadcrumb\s*\{[^}]*grid-column:\s*1 \/ -1;/);

  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [
    path,
    expectedHref,
    expectedLang,
    expectedBackHref,
    expectedBreadcrumbLabel,
    expectedIndents,
  ] of [
    ['/works', '/ja/works', 'ja', '/#work', 'Breadcrumb', ['0rem', '1rem']],
    ['/ja/works', '/works', 'en', '/ja#work', 'パンくずリスト', ['0rem', '1rem', '2rem']],
    ['/works/takumaru-dev', '/ja/works/takumaru-dev', 'ja', '/works', 'Breadcrumb', ['0rem', '1rem', '2rem']],
    ['/ja/works/takumaru-dev', '/works/takumaru-dev', 'en', '/ja/works', 'パンくずリスト', ['0rem', '1rem', '2rem', '3rem']],
    ['/notes', '/ja/notes', 'ja', '/#notes', 'Breadcrumb', ['0rem', '1rem']],
    ['/ja/notes', '/notes', 'en', '/ja#notes', 'パンくずリスト', ['0rem', '1rem', '2rem']],
    [
      '/notes/android-chrome-thumbnail-view-transitions',
      '/ja/notes/android-chrome-thumbnail-view-transitions',
      'ja',
      '/notes',
      'Breadcrumb',
      ['0rem', '1rem', '2rem'],
    ],
    [
      '/ja/notes/android-chrome-thumbnail-view-transitions',
      '/notes/android-chrome-thumbnail-view-transitions',
      'en',
      '/ja/notes',
      'パンくずリスト',
      ['0rem', '1rem', '2rem', '3rem'],
    ],
  ]) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.doesNotMatch(html, /locale-nav|detail-topbar/);
    assert.ok(html.includes(`<nav class="work-detail-nav"><a href="${expectedBackHref}">`));
    assert.ok(html.includes(`aria-label="${expectedBreadcrumbLabel}"`));
    const breadcrumbMatches = [...html.matchAll(/<nav class="breadcrumb"/g)];
    assert.equal(breadcrumbMatches.length, 1, `${path} should have exactly one breadcrumb nav`);
    assert.ok(
      html.includes(
        `</article></main><footer class="site-footer"><nav class="breadcrumb" aria-label="${expectedBreadcrumbLabel}">`
      ),
      `${path} should render the breadcrumb as the first child of the site footer`
    );
    const list = html.match(/<nav class="breadcrumb"[^>]*><ol>(.*?)<\/ol><\/nav>/s)?.[1];
    assert.ok(list);
    assert.deepEqual(
      [...list.matchAll(/<li style="margin-inline-start:(\d+rem)">/g)].map(match => match[1]),
      expectedIndents
    );
    assert.doesNotMatch(list, /breadcrumb-sep/);
    assert.ok(html.includes('"@type":"BreadcrumbList"'));
    assert.ok(html.includes(`rel="canonical" href="https://takumaru.dev${path}"`));
    assert.ok(html.includes('rel="alternate" hreflang="en"'));
    assert.ok(html.includes('rel="alternate" hreflang="ja"'));

    const footer = html.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)?.[1] ?? '';
    const anchorLangLinks = [...html.matchAll(/<a\b[^>]*hreflang="(?:en|ja)"[^>]*>/g)];
    assert.equal(anchorLangLinks.length, 1);
    assert.ok(footer.includes(anchorLangLinks[0][0]));
    assert.match(
      anchorLangLinks[0][0],
      new RegExp(`href="${expectedHref}"[^>]*hreflang="${expectedLang}"[^>]*lang="${expectedLang}"`)
    );
  }

  db.exec("UPDATE works SET published_ja = 0 WHERE slug = 'takumaru-dev';");
  db.exec("UPDATE notes SET published_ja = 0 WHERE slug = 'android-chrome-thumbnail-view-transitions';");

  for (const path of ['/works/takumaru-dev', '/notes/android-chrome-thumbnail-view-transitions']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.doesNotMatch(html, /locale-nav|detail-topbar/);
    assert.doesNotMatch(html, /hreflang="ja"/);
    assert.equal([...html.matchAll(/<a\b[^>]*hreflang="(?:en|ja)"[^>]*>/g)].length, 0);
  }
});
