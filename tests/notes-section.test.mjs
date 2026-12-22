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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-notes-section-test-'));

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

test('NotesSection cleanup removes unused CSS, locale copy, and reveal selector while preserving Archive CSS', () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.doesNotMatch(styles, /details\[open\]\s*>\s*\.note-body/);
  assert.doesNotMatch(styles, /\.editorial\s+summary\b/);
  assert.doesNotMatch(styles, /\.note-index\s+details\b/);
  assert.doesNotMatch(styles, /\.note-permalink-row\b/);
  assert.match(styles, /\.archive\[open\]\s+\.archive-meta/);
  assert.match(styles, /\.archive\s+summary\s*\{/);
  assert.match(styles, /\[data-note-title\]\s*\{\s*view-transition-class:\s*note-title;\s*\}/);
  assert.match(
    styles,
    /\[data-note-date\]\s*\{[^}]*display:\s*inline-block;[^}]*view-transition-class:\s*note-date;/
  );
  assert.match(styles, /::view-transition-group\(\.note-title\)/);
  assert.match(styles, /::view-transition-old\(\.note-title\)/);
  assert.match(styles, /::view-transition-new\(\.note-title\)/);
  assert.match(styles, /::view-transition-group\(\.note-date\)/);
  assert.match(styles, /::view-transition-old\(\.note-date\)/);
  assert.match(styles, /::view-transition-new\(\.note-date\)/);
  assert.match(styles, /\.note-index h2,\s*\.note-index h3\s*\{[^}]*width:\s*fit-content;/);

  const portfolio = readFileSync(resolve(rootDir, 'src/data/portfolio.ts'), 'utf8');
  assert.doesNotMatch(portfolio, /\bexpandLabel\b|\bopenNoteLabel\b/);

  const appJs = readFileSync(resolve(rootDir, 'src/client/app.js'), 'utf8');
  assert.doesNotMatch(appJs, /\.note-index\s+summary/);
  assert.match(appJs, /\.note-index\s+\.note-summary/);
});

test('EN and JA homepages show latest 3 notes + count link while /notes and /ja/notes render full listing and detail routes remain intact', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const expectedSlugs = [
    'webkit-view-transition-startup',
    'prefetch-first-transition-frame',
    'font-transfer-unicode-range',
    'allo-japanese-optical-baseline',
    'hover-between-glyphs',
    'banner-reload-flash',
    'android-chrome-thumbnail-view-transitions',
    'where-the-server-hands-off-to-the-client',
    'running-release-checks-in-parallel',
    'keeping-a-vue-modal-in-sync-with-escape',
    'finding-storybook-components-on-windows',
    'four-ways-to-animate-a-react-accordion',
  ];

  for (const [homePath, indexPath, expectedPrefix, expectedLang, expectedSummaryMark, expectedCountText] of [
    ['/', '/notes', '/notes/', 'en', 'Work', 'View all 12 notes'],
    ['/ja', '/ja/notes', '/ja/notes/', 'ja', '。', 'すべてのノートを見る（12件）'],
  ]) {
    const homeRes = await workerApp.fetch(new Request(`https://takumaru.dev${homePath}`), env);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();

    assert.match(homeHtml, /<details class="archive"><summary(?: lang="en")?>[^<]+<\/summary>/);

    const notesSection = homeHtml.match(/<section class="editorial" id="notes"[\s\S]*?<\/section>/)?.[0] ?? '';
    assert.ok(notesSection.length > 0, `${homePath} should render #notes section`);
    assert.doesNotMatch(notesSection, /<details|<\/summary>|\bnote-body\b|\bnote-permalink-row\b/);

    const homeItems = [...notesSection.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    assert.equal(homeItems.length, 3, `${homePath} should render only the latest 3 notes`);
    const homeSlugs = homeItems.map((itemHtml) => itemHtml.match(/<h3 data-note-title="([^"]+)">/)?.[1] ?? '');
    assert.deepEqual(homeSlugs, expectedSlugs.slice(0, 3));

    assert.ok(
      notesSection.includes(`<p class="notes-more"><a class="work-link" href="${indexPath}">${expectedCountText}</a></p>`),
      `${homePath} should render localized count link to ${indexPath}`
    );

    // Full notes index (/notes and /ja/notes)
    const indexRes = await workerApp.fetch(new Request(`https://takumaru.dev${indexPath}`), env);
    assert.equal(indexRes.status, 200);
    const indexHtml = await indexRes.text();

    assert.ok(indexHtml.includes(`<html lang="${expectedLang}"`));
    assert.match(indexHtml, /<main class="page-content work-detail">/);
    assert.ok(indexHtml.includes(`<nav class="work-detail-nav"><a href="${homePath}#notes">`));
    assert.match(
      indexHtml,
      new RegExp(`<div class="work-detail-header"><h1 tabindex="-1"${expectedLang === 'ja' ? ' lang="en"' : ''}>Notes</h1>`)
    );
    assert.doesNotMatch(indexHtml, /<h1\b[^>]*data-note-title=/, `${indexPath} h1 must not carry data-note-title`);
    assert.doesNotMatch(indexHtml, /<h2[^>]*>Notes<\/h2>/, `${indexPath} must not have nested duplicate Notes heading`);
    assert.match(indexHtml, /<div class="work-detail-header">[\s\S]*?<div class="note-topics" role="group"/, `${indexPath} should show topic filter links`);

    const indexBody = indexHtml.match(/<div id="notes" class="work-detail-body">([\s\S]*?)<\/div><\/div><\/article>/)?.[1] ?? '';
    const items = [...indexBody.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    assert.equal(items.length, expectedSlugs.length, `${indexPath} should list all published notes`);

    const renderedSlugs = [];
    for (const itemHtml of items) {
      assert.match(
        itemHtml,
        /^<time datetime="[^"]+" data-note-date="([^"]+)">[^<]+<\/time><h2 data-note-title="([^"]+)"><a class="work-link" href="([^"]+)">([^<]+)<\/a><\/h2><p class="note-summary">([^<]+)<\/p><div class="note-topics".+<\/div>$/,
        `${indexPath} note item should contain its date, linked title, summary, and topics`
      );
      const dataDateSlug = itemHtml.match(/<time[^>]+data-note-date="([^"]+)">/)?.[1] ?? '';
      const dataSlug = itemHtml.match(/<h2 data-note-title="([^"]+)">/)?.[1] ?? '';
      const href = itemHtml.match(/href="([^"]+)"/)?.[1] ?? '';
      assert.ok(href.startsWith(expectedPrefix), `${href} should start with ${expectedPrefix}`);
      const slug = href.slice(expectedPrefix.length);
      assert.equal(dataDateSlug, slug);
      assert.equal(dataSlug, slug);
      renderedSlugs.push(slug);

      const summary = itemHtml.match(/<p class="note-summary">([\s\S]*?)<\/p>/)?.[1] ?? '';
      assert.ok(summary.length > 20, `${href} summary should be non-empty`);
      if (expectedLang === 'ja') {
        assert.ok(summary.includes(expectedSummaryMark), `${href} summary should be Japanese`);
      }

      const detailRes = await workerApp.fetch(new Request(`https://takumaru.dev${href}`), env);
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.ok(detailHtml.includes(`<nav class="work-detail-nav"><a href="${indexPath}">`), `${href} Back link should point to ${indexPath}`);
      const tags = [...itemHtml.matchAll(/<a rel="tag" href="([^"]+)">([^<]+)<\/a>/g)];
      assert.ok(tags.length > 0);
      for (const [anchor, topicHref, text] of tags) {
        const topicSlug = topicHref.split('/').at(-1);
        const labels = db.prepare('SELECT label, label_ja FROM topics WHERE slug = ?').get(topicSlug);
        assert.equal(text, '#' + (expectedLang === 'ja' ? labels.label_ja : labels.label));
        assert.ok(detailHtml.includes(anchor));
        assert.ok(indexHtml.includes(anchor), `${indexPath} should include topic filter link ${anchor}`);
        assert.ok(topicHref.startsWith(expectedPrefix + 'topics/'));
        const page = await workerApp.fetch(new Request('https://takumaru.dev' + topicHref), env);
        assert.equal(page.status, 200);
        assert.ok((await page.text()).includes(`href="${href}"`));
      }
      assert.ok(detailHtml.includes(`<html lang="${expectedLang}"`));
      assert.ok(detailHtml.includes(`<h1 tabindex="-1" data-note-title="${slug}">`));
      assert.match(detailHtml, new RegExp(`<time datetime="[^"]+" data-note-date="${slug}">[^<]+</time>`));
      assert.match(detailHtml, /<div class="rich-html work-detail-body">[\s\S]{80,}<\/div>/);
    }

    assert.deepEqual(renderedSlugs, expectedSlugs);

    // Search index keeps all 12 notes and all topics
    const searchRes = await workerApp.fetch(new Request(`https://takumaru.dev${expectedLang === 'ja' ? '/ja' : ''}/search-index.json`), env);
    assert.equal(searchRes.status, 200);
    const searchItems = await searchRes.json();
    const searchNoteHrefs = searchItems.filter((item) => item.kind === 'note').map((item) => item.href);
    assert.equal(searchNoteHrefs.length, expectedSlugs.length);
  }
});

test('topic visibility follows editorial status and published translations', async () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.match(styles, /\.work-detail\s+\.editorial\s*\{\s*padding-inline:\s*0;\s*\}/);
  assert.match(styles, /body:has\(\.work-detail\s+h1\[data-note-title\]\):not\(:has\(\.detail-outline,\s*article pre,\s*article img\)\)/);
  assert.match(styles, /\.work-detail\s+\.topic-description\s*\{[^}]*max-width:\s*var\(--reading-width\);/);

  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };
  const load = (path) => workerApp.fetch(new Request('https://takumaru.dev' + path), env);
  for (const slug of ['client-side-development', 'ui-animation', 'developer-tools', 'typography']) {
    for (const prefix of ['', '/ja']) {
      const topicPath = `${prefix}/notes/topics/${slug}`;
      const res = await load(topicPath);
      assert.equal(res.status, 200, topicPath);
      const html = await res.text();
      assert.match(
        html,
        /<main class="page-content work-detail"><nav class="work-detail-nav"><a href="(?:\/ja)?\/notes">[\s\S]*?<\/nav><article><div class="work-detail-header"><h1>[^<]+<\/h1><p class="work-detail-meta topic-description">[^<]+<\/p><\/div><div class="detail-primary"><section class="editorial" id="notes" aria-labelledby="notes-heading">[\s\S]*?<\/section><\/div><\/article><\/main><footer class="site-footer">/,
        `${topicPath} should use DetailPageShell frame and matching sibling footer`
      );
      assert.doesNotMatch(html, /<h1\b[^>]*data-note-title=/, `${topicPath} h1 must not carry data-note-title`);
    }
  }
  const path = '/notes/topics/developer-tools';
  db.exec("UPDATE notes SET published_ja = 0 WHERE id IN (SELECT note_id FROM note_topics WHERE topic_slug = 'developer-tools')");
  assert.equal((await load('/ja' + path)).status, 404);
  const page = await load(path);
  assert.equal(page.status, 200);
  assert.doesNotMatch(await page.text(), /hreflang="ja"/);
  let sitemap = await (await load('/sitemap.xml')).text();
  assert.ok(sitemap.includes('takumaru.dev' + path));
  assert.ok(!sitemap.includes('/ja' + path));
  db.exec("UPDATE topics SET published = 0 WHERE slug = 'developer-tools'");
  for (const hidden of [path, '/notes/topics/unknown']) {
    const response = await load(hidden);
    assert.equal(response.status, 404);
    assert.match(await response.text(), /noindex/);
  }
  sitemap = await (await load('/sitemap.xml')).text();
  assert.ok(!sitemap.includes(path));
  assert.ok(!(await (await load('/')).text()).includes(path));

  db.exec('UPDATE notes SET published_ja = 0');
  assert.equal((await load('/ja/notes')).status, 404);
  const enNotesIndex = await load('/notes');
  assert.equal(enNotesIndex.status, 200);
  const enNotesHtml = await enNotesIndex.text();
  assert.doesNotMatch(enNotesHtml, /hreflang="ja"/);
  sitemap = await (await load('/sitemap.xml')).text();
  assert.ok(sitemap.includes('<loc>https://takumaru.dev/notes</loc>'));
  assert.ok(!sitemap.includes('<loc>https://takumaru.dev/ja/notes</loc>'));
});

test('the outline uses actual body headings and gives duplicate labels distinct stable fragments', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };
  const slug = 'android-chrome-thumbnail-view-transitions';
  const update = db.prepare('UPDATE notes SET body_html = ? WHERE slug = ?');
  const load = async () => (await workerApp.fetch(new Request('https://takumaru.dev/notes/' + slug), env)).text();
  const body = '<h2>API &amp; <em>設定</em></h2><pre><code>&lt;h2&gt;Example&lt;/h2&gt;</code></pre>';
  update.run(body, slug);
  assert.doesNotMatch(await load(), /note-outline|id="section-/);
  update.run(body + '<h3>API &amp; 設定</h3>', slug);
  const html = await load();
  const outline = html.match(/<nav class="detail-outline"[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.match(outline, /aria-labelledby="detail-outline-label"/);
  assert.match(outline, /<ol role="list">/);
  assert.doesNotMatch(outline, /<details|<summary/);
  for (const id of ['section-api-設定', 'section-api-設定-2']) {
    assert.ok(html.includes('href="#' + id + '"'));
    assert.ok(html.includes('id="' + id + '" tabindex="-1"'));
  }
});
