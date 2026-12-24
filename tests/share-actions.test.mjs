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
    const metaActionsIdx = html.indexOf('<div class="note-meta-actions">');
    const shareIdx = html.indexOf('<section class="share-actions"');
    assert.ok(bodyIdx > 0 && shareIdx > bodyIdx, `${tc.path} places ShareActions after .work-detail-body`);
    if (tc.path.includes('/notes/')) {
      assert.ok(metaActionsIdx > bodyIdx && shareIdx > metaActionsIdx, `${tc.path} wraps Note ShareActions inside .note-meta-actions`);
    }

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
  assert.doesNotMatch(stylesCss, /\.note-author-bio\b/);
  assert.match(stylesCss, /\.note-meta-actions\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;[^}]*justify-content:\s*space-between;/);
  assert.match(stylesCss, /\.note-meta-actions\s+\.share-actions\s*\{[^}]*margin-block-start:\s*0;[^}]*margin-inline-start:\s*auto;/);

  const shareJs = readFileSync(resolve(rootDir, 'src/client/share-actions.js'), 'utf8');
  assert.match(shareJs, /navigator\.clipboard\?\.writeText/);
  assert.match(shareJs, /navigator\.share/);
  assert.match(shareJs, /AbortError/);
  assert.match(shareJs, /リンクをコピーしました/);
  assert.match(shareJs, /Link copied/);
  assert.doesNotMatch(shareJs, /createElement\(['"`]button['"`]\)|<button/i);
});

test('Note and Work detail reading order preserves dates, topics, author JSON-LD, exclusions, and places byline/share/related sections correctly in EN and JA', async () => {
  const db = createSyntheticDb();
  db.exec(`
    INSERT INTO notes (
      slug, published_date, date_label, date_label_ja, title, summary, body_html,
      title_ja, summary_ja, body_html_ja, published, published_en, published_ja,
      publish_at, publish_at_ja, deleted_at
    ) VALUES
    (
      'synthetic-note-primary',
      '2026-06-10',
      'June 10, 2026',
      '2026年6月10日',
      'Synthetic Primary Note',
      'Primary note summary.',
      '<p>Links <a href="/notes/synthetic-note-related">related note</a> and <a href="/works/synthetic-work-related">related work</a> and <a href="/notes/synthetic-note-draft">draft</a>.</p>',
      '合成プライマリノート',
      'プライマリノートの要約です。',
      '<p><a href="/ja/notes/synthetic-note-related">関連ノート</a>と<a href="/ja/works/synthetic-work-related">関連作品</a>へのリンクです。</p>',
      1, 1, 1, NULL, NULL, NULL
    ),
    (
      'synthetic-note-related',
      '2026-06-05',
      'June 5, 2026',
      '2026年6月5日',
      'Synthetic Related Note',
      'Related note summary.',
      '<p>Connects to <a href="/works/rlse-ts">rlse-ts</a> and <a href="/works/vue-swipe-modal">vue-swipe-modal</a>.</p>',
      '合成関連ノート',
      '関連ノートの要約です。',
      '<p><a href="/ja/works/rlse-ts">rlse-ts</a>と<a href="/ja/works/vue-swipe-modal">vue-swipe-modal</a>に関連します。</p>',
      1, 1, 1, NULL, NULL, NULL
    ),
    (
      'synthetic-note-draft',
      '2026-06-08',
      'June 8, 2026',
      '2026年6月8日',
      'Synthetic Draft Note',
      'Draft summary.',
      '<p>Draft note referencing <a href="/notes/synthetic-note-primary">primary</a> and <a href="/works/rlse-ts">rlse-ts</a>.</p>',
      '合成下書きノート',
      '下書き要約です。',
      '<p>下書き本文です。</p>',
      0, 0, 0, NULL, NULL, NULL
    ),
    (
      'synthetic-note-scheduled',
      '2026-06-09',
      'June 9, 2026',
      '2026年6月9日',
      'Synthetic Scheduled Note',
      'Scheduled summary.',
      '<p>Scheduled note referencing <a href="/notes/synthetic-note-primary">primary</a> and <a href="/works/rlse-ts">rlse-ts</a>.</p>',
      '合成予約ノート',
      '予約要約です。',
      '<p>予約本文です。</p>',
      1, 1, 1, '2099-01-01T00:00:00Z', '2099-01-01T00:00:00Z', NULL
    ),
    (
      'synthetic-note-deleted',
      '2026-06-07',
      'June 7, 2026',
      '2026年6月7日',
      'Synthetic Deleted Note',
      'Deleted summary.',
      '<p>Deleted note referencing <a href="/notes/synthetic-note-primary">primary</a> and <a href="/works/rlse-ts">rlse-ts</a>.</p>',
      '合成削除済みノート',
      '削除済み要約です。',
      '<p>削除済み本文です。</p>',
      1, 1, 1, NULL, NULL, '2026-06-08 00:00:00'
    );

    INSERT INTO works (
      slug, kind, title, discipline, year, summary, body_html,
      title_ja, discipline_ja, summary_ja, body_html_ja,
      sort_order, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at
    ) VALUES
    (
      'vue-swipe-modal',
      'selected',
      'Synthetic Swipe Modal',
      'UI component',
      '2026',
      'Synthetic demo work summary.',
      '<p>Synthetic demo work body.</p>',
      '合成スワイプモーダル',
      'UI コンポーネント',
      'デモ作品の要約です。',
      '<p>デモ作品の本文です。</p>',
      0, 1, 1, 1, NULL, NULL, NULL
    ),
    (
      'synthetic-work-related',
      'selected',
      'Synthetic Related Work',
      'Web app',
      '2026',
      'Related work summary.',
      '<p>Work linked from <a href="/notes/synthetic-note-primary">primary note</a>.</p>',
      '合成関連作品',
      'Web アプリ',
      '関連作品の要約です。',
      '<p><a href="/ja/notes/synthetic-note-primary">プライマリノート</a>からリンクされた作品です。</p>',
      3, 1, 1, 1, NULL, NULL, NULL
    ),
    (
      'synthetic-work-draft',
      'selected',
      'Synthetic Draft Work',
      'Web app',
      '2026',
      'Draft work summary.',
      '<p>Links <a href="/notes/synthetic-note-primary">primary note</a>.</p>',
      '合成下書き作品',
      'Web アプリ',
      '下書き作品要約です。',
      '<p>下書き作品です。</p>',
      4, 0, 0, 0, NULL, NULL, NULL
    );
  `);

  const primaryNoteId = db.prepare("SELECT id FROM notes WHERE slug = 'synthetic-note-primary'").get().id;
  const relatedNoteId = db.prepare("SELECT id FROM notes WHERE slug = 'synthetic-note-related'").get().id;
  db.prepare("INSERT INTO note_topics (note_id, topic_slug) VALUES (?, 'synthetic-topic')").run(primaryNoteId);
  db.prepare("INSERT INTO note_topics (note_id, topic_slug) VALUES (?, 'synthetic-topic')").run(relatedNoteId);

  const env = { DB: wrapSqliteAsD1(db) };

  try {
    for (const tc of [
      {
        locale: 'en',
        path: '/notes/synthetic-note-primary',
        expectedDate: 'June 10, 2026',
        expectedByline: 'Written by takuma-ru',
        expectedAuthorHref: '/about',
        expectedAuthorUrl: 'https://takumaru.dev/about',
        expectedTopic: '#Synthetic Topic',
      },
      {
        locale: 'ja',
        path: '/ja/notes/synthetic-note-primary',
        expectedDate: '2026年6月10日',
        expectedByline: '著者 takuma-ru',
        expectedAuthorHref: '/ja/about',
        expectedAuthorUrl: 'https://takumaru.dev/ja/about',
        expectedTopic: '#合成トピック',
      },
    ]) {
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${tc.path}`), env);
      assert.equal(res.status, 200, tc.path);
      const html = await res.text();
      const doc = parseDocument(html);

      // Header preserves date and topics, removes separator + byline.
      const headerEl = collectElements(doc, (el) => el.name === 'div' && el.attribs?.class === 'work-detail-header')[0];
      assert.ok(headerEl);
      const headerMeta = collectElements(headerEl, (el) => el.name === 'p' && el.attribs?.class === 'work-detail-meta')[0];
      assert.ok(headerMeta);
      const headerMetaAuthors = collectElements(headerMeta, (el) => el.name === 'a' && el.attribs?.rel === 'author');
      assert.equal(headerMetaAuthors.length, 0, `${tc.path} header must not contain rel=author link`);
      assert.match(html, new RegExp(`<time datetime="2026-06-10"[^>]*>${tc.expectedDate}</time>`));
      assert.ok(html.includes(tc.expectedTopic), `${tc.path} header preserves topics`);
      const headerMetaStart = html.indexOf('<p class="work-detail-meta">');
      const headerMetaEnd = html.indexOf('</p>', headerMetaStart);
      assert.doesNotMatch(html.slice(headerMetaStart, headerMetaEnd), /·/, `${tc.path} header removes date separator`);

      // Entire bio/social block is removed.
      assert.doesNotMatch(html, /note-author-bio/, `${tc.path} removes note-author-bio block`);
      assert.doesNotMatch(html, /About the author|著者について/, `${tc.path} removes author bio aside`);

      // Compact localized byline + ShareActions row directly below note body, then Related notes, then Related work.
      const bodyEndIdx = html.indexOf('<div class="note-meta-actions">');
      const bodyIdx = html.indexOf('<div class="rich-html work-detail-body">');
      assert.ok(bodyIdx > 0 && bodyEndIdx > bodyIdx, `${tc.path} places .note-meta-actions after .work-detail-body`);
      const betweenBodyAndRow = html.slice(bodyIdx, bodyEndIdx);
      assert.ok(betweenBodyAndRow.endsWith('</div>'), `${tc.path} places .note-meta-actions directly below note body`);

      const rowEl = collectElements(doc, (el) => el.name === 'div' && el.attribs?.class === 'note-meta-actions')[0];
      assert.ok(rowEl);
      const bylineP = collectElements(rowEl, (el) => el.name === 'p' && el.attribs?.class === 'note-author-byline')[0];
      assert.ok(bylineP);
      const bylineText = collectElements(bylineP, () => true)
        .flatMap((n) => n.children ?? [])
        .filter((c) => c.type === 'text')
        .map((c) => c.data)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      assert.equal(bylineText, tc.expectedByline);

      const authorLink = collectElements(bylineP, (el) => el.name === 'a' && el.attribs?.rel === 'author')[0];
      assert.ok(authorLink);
      assert.equal(authorLink.attribs.href, tc.expectedAuthorHref);
      assert.equal(authorLink.children?.[0]?.data?.trim(), 'takuma-ru');

      const rowShare = collectElements(rowEl, (el) => el.name === 'section' && el.attribs?.class === 'share-actions')[0];
      assert.ok(rowShare, `${tc.path} includes ShareActions inside .note-meta-actions`);

      const rowShareIdx = html.indexOf('<section class="share-actions"', bodyEndIdx);
      const relatedNotesIdx = html.indexOf('id="related-notes-heading"');
      const relatedWorksIdx = html.indexOf('id="related-works-heading"');
      assert.ok(bodyEndIdx < rowShareIdx && rowShareIdx < relatedNotesIdx && relatedNotesIdx < relatedWorksIdx,
        `${tc.path} reading order: body -> byline + ShareActions -> Related notes -> Related work`);

      // Exclusions: draft, scheduled, deleted never appear in related sections.
      assert.doesNotMatch(html, /Synthetic (?:Draft|Scheduled|Deleted)|合成(?:下書き|予約|削除済み)/);

      // Author JSON-LD and meta preserved.
      assert.ok(html.includes(`property="article:author" content="${tc.expectedAuthorUrl}"`));
      const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
      assert.ok(ldMatch);
      const graph = JSON.parse(ldMatch[1])['@graph'];
      const post = graph.find((n) => n['@type'] === 'BlogPosting');
      assert.ok(post);
      assert.equal(post.author.name, 'takuma-ru');
      assert.equal(post.author.url, tc.expectedAuthorUrl);
    }

    // Work detail order: content/demos -> ShareActions -> Related notes -> Next work
    for (const tc of [
      { path: '/works/vue-swipe-modal', locale: 'en', hasDemo: true, hasExamples: false },
      { path: '/ja/works/vue-swipe-modal', locale: 'ja', hasDemo: true, hasExamples: false },
      { path: '/works/rlse-ts', locale: 'en', hasDemo: false, hasExamples: true },
      { path: '/ja/works/rlse-ts', locale: 'ja', hasDemo: false, hasExamples: true },
    ]) {
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${tc.path}`), env);
      assert.equal(res.status, 200, tc.path);
      const html = await res.text();

      const bodyIdx = html.indexOf('<div class="rich-html work-detail-body">');
      const shareIdx = html.indexOf('<section class="share-actions"');
      const relatedNotesIdx = html.indexOf('id="related-notes-heading"');
      const nextWorkIdx = html.indexOf('<a class="next-work"');

      assert.ok(bodyIdx > 0 && shareIdx > bodyIdx, `${tc.path} places ShareActions after body`);
      if (tc.hasDemo) {
        const demoIdx = html.indexOf('<section class="work-demo"');
        assert.ok(demoIdx > 0 && demoIdx < bodyIdx && bodyIdx < shareIdx, `${tc.path} places ShareActions after demo and body`);
      }
      if (tc.hasExamples) {
        const examplesHeading = tc.locale === 'ja' ? 'リリース設定の実例' : 'A release configuration';
        const examplesIdx = html.indexOf(examplesHeading, bodyIdx);
        assert.ok(examplesIdx > bodyIdx && shareIdx > examplesIdx, `${tc.path} places ShareActions after WorkExamples`);
      }
      assert.ok(relatedNotesIdx > shareIdx, `${tc.path} places Related notes after ShareActions`);
      const betweenShareAndRelated = html.slice(shareIdx, relatedNotesIdx);
      assert.match(betweenShareAndRelated, /<\/section><section class="related-content" aria-labelledby="related-notes-heading">/);
      assert.ok(nextWorkIdx > relatedNotesIdx, `${tc.path} places Next work after Related notes`);
      assert.doesNotMatch(html, /Synthetic (?:Draft|Scheduled|Deleted)|合成(?:下書き|予約|削除済み)/);
    }

    // Excluded items return 404 directly
    for (const hidden of ['/notes/synthetic-note-draft', '/notes/synthetic-note-scheduled', '/notes/synthetic-note-deleted', '/works/synthetic-work-draft']) {
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${hidden}`), env);
      assert.equal(res.status, 404, `${hidden} must remain 404`);
    }
  } finally {
    db.close();
  }
});
