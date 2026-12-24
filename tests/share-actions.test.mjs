import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDocument } from 'htmlparser2';

const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function createSyntheticDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE works (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('selected', 'archive')),
      title TEXT NOT NULL,
      discipline TEXT,
      year TEXT NOT NULL,
      thumbnail_path TEXT,
      thumbnail_alt TEXT,
      summary TEXT,
      body_html TEXT,
      body_source TEXT,
      body_format TEXT,
      body_rendered_html TEXT,
      body_rendered_meta TEXT,
      title_ja TEXT,
      discipline_ja TEXT,
      thumbnail_alt_ja TEXT,
      summary_ja TEXT,
      body_html_ja TEXT,
      body_source_ja TEXT,
      body_format_ja TEXT,
      body_rendered_html_ja TEXT,
      body_rendered_meta_ja TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      published_en INTEGER NOT NULL DEFAULT 1,
      published_ja INTEGER NOT NULL DEFAULT 0,
      publish_at TEXT,
      publish_at_ja TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
    CREATE TABLE notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      published_date TEXT NOT NULL,
      date_label TEXT,
      date_label_ja TEXT,
      title TEXT NOT NULL,
      summary TEXT,
      body_html TEXT NOT NULL,
      body_source TEXT,
      body_format TEXT,
      body_rendered_html TEXT,
      body_rendered_meta TEXT,
      title_ja TEXT,
      summary_ja TEXT,
      body_html_ja TEXT,
      body_source_ja TEXT,
      body_format_ja TEXT,
      body_rendered_html_ja TEXT,
      body_rendered_meta_ja TEXT,
      thumbnail_path TEXT,
      thumbnail_alt TEXT,
      thumbnail_alt_ja TEXT,
      mutation_token TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      published_en INTEGER NOT NULL DEFAULT 1,
      published_ja INTEGER NOT NULL DEFAULT 0,
      publish_at TEXT,
      publish_at_ja TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
    CREATE TABLE topics (
      slug TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      label_ja TEXT NOT NULL,
      description TEXT NOT NULL,
      description_ja TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE note_topics (
      note_id INTEGER NOT NULL,
      topic_slug TEXT NOT NULL,
      PRIMARY KEY (note_id, topic_slug)
    );
  `);

  db.prepare(`
    INSERT INTO topics (slug, label, label_ja, description, description_ja, published)
    VALUES ('synthetic-topic', 'Synthetic Topic', '合成トピック', 'Synthetic topic description.', '合成トピックの説明です。', 1)
  `).run();

  db.prepare(`
    INSERT INTO notes (
      slug, published_date, date_label, date_label_ja, title, summary, body_html,
      title_ja, summary_ja, body_html_ja, published, published_en, published_ja
    ) VALUES (
      'synthetic-note-alpha',
      '2026-06-01',
      'June 1, 2026',
      '2026年6月1日',
      'Synthetic Note: Testing & Sharing?',
      'Synthetic note summary for testing share controls.',
      '<p>Synthetic English note body for testing share buttons.</p>',
      '合成ノート：共有とテスト？',
      '共有ボタン検証用の合成ノート要約です。',
      '<p>共有ボタンのテスト用日本語本文です。</p>',
      1, 1, 1
    )
  `).run();

  const noteId = db.prepare("SELECT id FROM notes WHERE slug = 'synthetic-note-alpha'").get().id;
  db.prepare("INSERT INTO note_topics (note_id, topic_slug) VALUES (?, 'synthetic-topic')").run(noteId);

  // Two works: the first uses slug 'rlse-ts' to exercise WorkExamples -> ShareActions -> Next work ordering,
  // and the second has no nextWork to verify ShareActions still renders when nextWork is null.
  db.prepare(`
    INSERT INTO works (
      slug, kind, title, discipline, year, summary, body_html,
      title_ja, discipline_ja, summary_ja, body_html_ja,
      sort_order, published, published_en, published_ja
    ) VALUES
    (
      'rlse-ts',
      'selected',
      'Synthetic Work One & Examples',
      'Developer tool',
      '2026',
      'Synthetic work one summary.',
      '<p>Synthetic work one body before examples.</p>',
      '合成作品1・実例付き',
      '開発ツール',
      '合成作品1の要約です。',
      '<p>実例の前に配置される合成作品1の日本語本文です。</p>',
      1, 1, 1, 1
    ),
    (
      'synthetic-work-last',
      'selected',
      'Synthetic Last Work',
      'UI component',
      '2026',
      'Synthetic last work summary.',
      '<p>Synthetic last work body without a next work.</p>',
      '合成作品・最後',
      'UI コンポーネント',
      '次の作品がない合成作品の要約です。',
      '<p>次の作品リンクが存在しない合成作品の日本語本文です。</p>',
      2, 1, 1, 1
    )
  `).run();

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

function collectElements(node, predicate, out = []) {
  if (!node) return out;
  if (node.type === 'tag' && predicate(node)) {
    out.push(node);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectElements(child, predicate, out);
    }
  }
  return out;
}

let tempDir;
let workerApp;
let shareMod;
let buttonCore;

before(async () => {
  const esbuildPath = require.resolve('esbuild', { paths: [rootDir] });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-share-actions-test-'));

  await esbuild.build({
    entryPoints: [
      resolve(rootDir, 'src/index.tsx'),
      resolve(rootDir, 'src/lib/share.ts'),
      resolve(rootDir, 'src/components/button-core.ts'),
    ],
    outdir: tempDir,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    jsx: 'automatic',
    jsxImportSource: 'hono/jsx',
  });

  workerApp = require(join(tempDir, 'index.js')).default;
  shareMod = require(join(tempDir, 'lib/share.js'));
  buttonCore = require(join(tempDir, 'components/button-core.js'));
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('share helper strips query/hash, enforces canonical origin, and builds encoded HTTPS intent URLs without tracking', () => {
  assert.equal(
    shareMod.resolveCanonicalShareUrl('https://takumaru.dev/notes/synthetic-note/?utm_source=x#heading-1'),
    'https://takumaru.dev/notes/synthetic-note',
  );
  assert.equal(
    shareMod.resolveCanonicalShareUrl('/ja/works/synthetic-work/?ref=nav#top'),
    'https://takumaru.dev/ja/works/synthetic-work',
  );
  assert.equal(shareMod.resolveCanonicalShareUrl('https://evil.example/notes/foo'), null);
  assert.equal(shareMod.resolveCanonicalShareUrl('javascript:alert(1)'), null);

  const model = shareMod.buildShareActionsModel({
    url: '/ja/notes/synthetic-note-alpha/?foo=bar#sec',
    title: '合成ノート：\n  共有とテスト & Q?',
    locale: 'ja',
  });
  assert.ok(model);
  assert.equal(model.label, '共有');
  assert.equal(model.canonicalUrl, 'https://takumaru.dev/ja/notes/synthetic-note-alpha');
  assert.equal(model.title, '合成ノート： 共有とテスト & Q?');

  const byId = Object.fromEntries(model.intents.map((i) => [i.id, i]));
  const xUrl = new URL(byId.x.href);
  assert.equal(`${xUrl.origin}${xUrl.pathname}`, 'https://x.com/intent/tweet');
  assert.equal(xUrl.searchParams.get('url'), model.canonicalUrl);
  assert.equal(xUrl.searchParams.get('text'), model.title);
  assert.deepEqual([...xUrl.searchParams.keys()].sort(), ['text', 'url']);

  const bskyUrl = new URL(byId.bluesky.href);
  assert.equal(`${bskyUrl.origin}${bskyUrl.pathname}`, 'https://bsky.app/intent/compose');
  assert.equal(bskyUrl.searchParams.get('text'), `${model.title}\n${model.canonicalUrl}`);
  assert.deepEqual([...bskyUrl.searchParams.keys()], ['text']);

  const redditUrl = new URL(byId.reddit.href);
  assert.equal(`${redditUrl.origin}${redditUrl.pathname}`, 'https://www.reddit.com/submit');
  assert.equal(redditUrl.searchParams.get('url'), model.canonicalUrl);
  assert.equal(redditUrl.searchParams.get('title'), model.title);
  assert.deepEqual([...redditUrl.searchParams.keys()].sort(), ['title', 'url']);
});

test('button-core centralizes button-accent tone and deduplicates reserved classes', () => {
  assert.equal(
    buttonCore.getButtonClasses({ variant: 'icon', tone: 'accent' }),
    'button button-icon button-accent',
  );
  assert.equal(
    buttonCore.getButtonClasses({
      variant: 'icon',
      tone: 'accent',
      extraClass: ['button', 'button-icon', 'button-accent', 'custom-hook'],
    }),
    'button button-icon button-accent custom-hook',
  );
});

test('ShareActions renders on EN/JA Note and Work detail pages in exact positions using canonical Button/Link classes and synthetic data', async () => {
  const db = createSyntheticDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const detailCases = [
    {
      path: '/notes/synthetic-note-alpha',
      locale: 'en',
      expectedLabel: 'Share',
      expectedTitle: 'Synthetic Note: Testing & Sharing?',
      expectedUrl: 'https://takumaru.dev/notes/synthetic-note-alpha',
      hasExamples: false,
      hasNext: false,
    },
    {
      path: '/ja/notes/synthetic-note-alpha',
      locale: 'ja',
      expectedLabel: '共有',
      expectedTitle: '合成ノート：共有とテスト？',
      expectedUrl: 'https://takumaru.dev/ja/notes/synthetic-note-alpha',
      hasExamples: false,
      hasNext: false,
    },
    {
      path: '/works/rlse-ts',
      locale: 'en',
      expectedLabel: 'Share',
      expectedTitle: 'Synthetic Work One & Examples',
      expectedUrl: 'https://takumaru.dev/works/rlse-ts',
      hasExamples: true,
      hasNext: true,
    },
    {
      path: '/ja/works/rlse-ts',
      locale: 'ja',
      expectedLabel: '共有',
      expectedTitle: '合成作品1・実例付き',
      expectedUrl: 'https://takumaru.dev/ja/works/rlse-ts',
      hasExamples: true,
      hasNext: true,
    },
    {
      path: '/works/synthetic-work-last',
      locale: 'en',
      expectedLabel: 'Share',
      expectedTitle: 'Synthetic Last Work',
      expectedUrl: 'https://takumaru.dev/works/synthetic-work-last',
      hasExamples: false,
      hasNext: false,
      singleWorkOnly: true,
    },
    {
      path: '/ja/works/synthetic-work-last',
      locale: 'ja',
      expectedLabel: '共有',
      expectedTitle: '合成作品・最後',
      expectedUrl: 'https://takumaru.dev/ja/works/synthetic-work-last',
      hasExamples: false,
      hasNext: false,
      singleWorkOnly: true,
    },
  ];

  for (const tc of detailCases) {
    const activeDb = tc.singleWorkOnly ? createSyntheticDb() : db;
    if (tc.singleWorkOnly) {
      activeDb.exec("DELETE FROM works WHERE slug = 'rlse-ts'");
    }
    try {
      const activeEnv = { DB: wrapSqliteAsD1(activeDb) };
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${tc.path}?utm=1`), activeEnv);
    assert.equal(res.status, 200, tc.path);
    const html = await res.text();
    const doc = parseDocument(html);

    assert.ok(html.includes('<script type="module" src="/share-actions.js"></script>'), `${tc.path} loads share-actions.js`);

    const shareSections = collectElements(
      doc,
      (el) => el.name === 'section' && el.attribs?.class?.split(/\s+/).includes('share-actions'),
    );
    assert.equal(shareSections.length, 1, `${tc.path} renders exactly one ShareActions section`);
    const shareSection = shareSections[0];
    assert.equal(shareSection.attribs['data-share-url'], tc.expectedUrl);
    assert.equal(shareSection.attribs['data-share-title'], tc.expectedTitle);

    // Ordering check inside .detail-primary
    const bodyMarker = '<div class="rich-html work-detail-body">';
    const bodyIdx = html.indexOf(bodyMarker);
    const shareIdx = html.indexOf('<section class="share-actions"');
    assert.ok(bodyIdx > 0 && shareIdx > bodyIdx, `${tc.path} places ShareActions after .work-detail-body`);

    if (tc.hasExamples) {
      const examplesHeading = tc.locale === 'ja' ? 'リリース設定の実例' : 'A release configuration';
      const examplesIdx = html.indexOf(examplesHeading, bodyIdx);
      assert.ok(examplesIdx > bodyIdx && shareIdx > examplesIdx, `${tc.path} places ShareActions after WorkExamples`);
    }

    if (tc.hasNext) {
      const nextIdx = html.indexOf('<a class="next-work"');
      assert.ok(nextIdx > shareIdx, `${tc.path} places ShareActions immediately before .next-work`);
      const between = html.slice(shareIdx, nextIdx);
      assert.ok(between.endsWith('</section>'), `${tc.path} has nothing between ShareActions and .next-work`);
    } else {
      assert.doesNotMatch(html, /class="next-work"/);
    }

    const labelEl = collectElements(shareSection, (el) => el.attribs?.id === 'share-actions-label')[0];
    assert.ok(labelEl);
    assert.equal(labelEl.children[0]?.data?.trim(), tc.expectedLabel);

    const intentLinks = collectElements(shareSection, (el) => el.name === 'a');
    assert.deepEqual(
      intentLinks.map((a) => a.attribs['data-share-intent']),
      ['x', 'bluesky', 'reddit'],
    );
    for (const a of intentLinks) {
      assert.equal(a.attribs.class, 'button button-icon button-accent');
      assert.equal(a.attribs.target, '_blank');
      assert.equal(a.attribs.rel, 'noopener noreferrer');
      assert.ok(a.attribs['aria-label']?.length > 0);
      assert.equal(collectElements(a, (el) => el.name === 'svg').length, 1);
    }

    const copyBtn = collectElements(shareSection, (el) => el.name === 'button' && 'data-share-copy' in (el.attribs ?? {}))[0];
    assert.ok(copyBtn);
    assert.equal(copyBtn.attribs.class, 'button button-icon button-accent');
    assert.equal(copyBtn.attribs.type, 'button');
    assert.equal(copyBtn.attribs.hidden, undefined);
    assert.equal(collectElements(copyBtn, (el) => el.name === 'svg').length, 2);

    const nativeBtn = collectElements(shareSection, (el) => el.name === 'button' && 'data-share-native' in (el.attribs ?? {}))[0];
    assert.ok(nativeBtn);
    assert.equal(nativeBtn.attribs.class, 'button button-icon button-accent');
    assert.equal(nativeBtn.attribs.type, 'button');
    assert.ok('hidden' in nativeBtn.attribs, 'native share button must be hidden until JS confirms support');
    assert.equal(collectElements(nativeBtn, (el) => el.name === 'svg').length, 1);

      const statusEl = collectElements(shareSection, (el) => el.attribs?.role === 'status')[0];
      assert.ok(statusEl);
      assert.equal(statusEl.attribs['aria-live'], 'polite');
    } finally {
      if (tc.singleWorkOnly) {
        activeDb.close();
      }
    }
  }

  // Non-detail routes must not render ShareActions or load share-actions.js
  for (const nonDetailPath of ['/', '/ja', '/works', '/ja/works', '/notes', '/ja/notes', '/notes/topics/synthetic-topic', '/missing']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${nonDetailPath}`), env);
    const html = await res.text();
    assert.doesNotMatch(html, /share-actions/, `${nonDetailPath} must not render ShareActions or load share-actions.js`);
  }
  db.close();
});

test('CSS and client script contracts enforce centralized Button styling, no raw buttons, and localized graceful fallback', () => {
  const stylesCss = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.match(stylesCss, /\.button-accent\s*\{[^}]*background:\s*transparent;[^}]*border:\s*0;/);
  assert.match(stylesCss, /:is\(a\.button,\s*button\.button:enabled\)\.button-accent:hover\s*\{[^}]*background:\s*transparent;[^}]*color:\s*var\(--color-accent\);/);
  assert.match(stylesCss, /\.share-actions\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;/);

  const shareJs = readFileSync(resolve(rootDir, 'src/client/share-actions.js'), 'utf8');
  assert.match(shareJs, /navigator\.clipboard\?\.writeText/);
  assert.match(shareJs, /navigator\.share/);
  assert.match(shareJs, /AbortError/);
  assert.match(shareJs, /リンクをコピーしました/);
  assert.match(shareJs, /Link copied/);
  assert.doesNotMatch(shareJs, /createElement\(['"`]button['"`]\)|<button/i);
});
