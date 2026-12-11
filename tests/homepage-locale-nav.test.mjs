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

test('Detail pages keep topbar locale-nav and shared .locale-nav CSS remains intact', async () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.match(styles, /\.locale-nav\s*\{[^}]*flex-shrink:\s*0;/);

  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [path, expectedHref] of [
    ['/works/takumaru-dev', '/ja/works/takumaru-dev'],
    ['/ja/works/takumaru-dev', '/works/takumaru-dev'],
    ['/notes/android-chrome-thumbnail-view-transitions', '/ja/notes/android-chrome-thumbnail-view-transitions'],
    ['/ja/notes/android-chrome-thumbnail-view-transitions', '/notes/android-chrome-thumbnail-view-transitions'],
  ]) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, new RegExp(`<nav class="locale-nav"[^>]*>[\\s\\S]*?href="${expectedHref}"`));
  }
});
