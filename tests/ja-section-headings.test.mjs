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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-ja-section-headings-test-'));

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

test('JA homepage renders EN structural headings with lang=en while preserving JA content, actions, accessibility, search, and SEO', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const res = await workerApp.fetch(new Request('https://takumaru.dev/ja'), env);
  assert.equal(res.status, 200);
  const html = await res.text();

  assert.ok(html.includes('<html lang="ja">'));

  for (const snippet of [
    '<h2 id="work-title" tabindex="-1" lang="en">Selected work</h2>',
    '<h2 id="notes-heading" lang="en">Notes</h2>',
    '<h2 id="about-heading" lang="en">About</h2>',
    '<h3 id="professional-summary-heading" lang="en">Professional summary</h3>',
    '<h3 id="work-experience-heading" lang="en">Work experience</h3>',
    '<h3 id="independent-work-heading" lang="en">Independent work</h3>',
    '<h2 id="skills-heading" lang="en">Skills</h2>',
    '<h3 id="skills-languages-heading" lang="en">Languages</h3>',
    '<h3 id="skills-frontend-heading" lang="en">Frontend libraries and frameworks</h3>',
    '<h3 id="skills-cloud-heading" lang="en">Cloud platforms and services</h3>',
    '<h3 id="skills-workflows-heading" lang="en">Development workflows</h3>',
    '<footer class="site-footer"><div><h2 lang="en">Elsewhere</h2>',
  ]) {
    assert.ok(html.includes(snippet), `Expected JA homepage to include ${snippet}`);
  }

  // Preserved Japanese actions, accessibility, content, search, and SEO
  for (const preserved of [
    '制作実績を見る ↓',
    '<a class="work-link" href="/ja/works">すべての作品を見る（7件）</a>',
    'aria-label="制作実績の操作"',
    'aria-label="前の制作実績"',
    'aria-label="次の制作実績"',
    'aria-label="制作実績"',
    'Android Chrome のページ遷移でサムネイルが切れる原因と修正',
    'Vue が好きな Web エンジニア、takumaru（<span class="nowrap">takuma-ru</span>）です。',
    'チームラボ（teamLab） · フロントエンドスペシャリスト',
    '3年以上5年未満',
    '<time datetime="2026-04-21">2026年4月21日</time>時点の自己申告による経験年数です。',
    'aria-label="公開プロフィール"',
    '<span class="theme-label" id="theme-control-label">テーマ</span>',
    '<a href="#top">先頭へ戻る ↑</a>',
    '<h2 id="search-heading">サイト内検索</h2>',
    'aria-label="サイト内検索"',
    'placeholder="作品、ノート、タグを検索"',
    'rel="canonical" href="https://takumaru.dev/ja"',
    '"inLanguage":"ja"',
  ]) {
    assert.ok(html.includes(preserved), `Expected JA homepage to preserve ${preserved}`);
  }

  assert.doesNotMatch(html, />(?:制作実績|アーカイブ|ノート|自己紹介|職務要約|職務経歴|個人開発・執筆|スキル|外部リンク|言語|フロントエンドライブラリ・フレームワーク|クラウドプラットフォーム・サービス|開発ワークフロー)<\/(?:h2|h3|summary)>/);
});

test('All JA footers reuse Elsewhere with lang=en while preserving JA editorial headings, breadcrumbs, actions, and search', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const routes = [
    {
      path: '/ja/works',
      status: 200,
      expected: [
        '<a href="/ja#work">← ポートフォリオに戻る</a>',
        '<h1 tabindex="-1" lang="en">Works</h1>',
        '<h2 id="selected-work-heading" lang="en">Selected work</h2>',
        '<h2 id="archive-work-heading" lang="en">Archive</h2>',
        'aria-label="パンくずリスト"',
        '<a class="work-link" href="/" lang="en">Home</a>',
        '<a class="work-link" href="/ja">日本語</a>',
        '<span aria-current="page">制作実績</span>',
      ],
    },
    {
      path: '/ja/works/vue-swipe-modal',
      status: 200,
      expected: [
        '<a href="/ja/works">← 制作実績に戻る</a>',
        'ライブデモ',
        '最小限の Vue 実装例',
        'aria-label="パンくずリスト"',
        '<a class="work-link" href="/" lang="en">Home</a>',
        '<a class="work-link" href="/ja">日本語</a>',
        '<a class="work-link" href="/ja/works">制作実績</a>',
      ],
    },
    {
      path: '/ja/works/rlse-ts',
      status: 200,
      expected: ['リリース設定の実例', 'aria-label="パンくずリスト"'],
    },
    {
      path: '/ja/works/auto-story-generator',
      status: 200,
      expected: ['React コンポーネントからストーリーを生成する', '入力 · <code>TestA.tsx</code>'],
    },
    {
      path: '/ja/notes',
      status: 200,
      expected: [
        '<a href="/ja#notes">← ポートフォリオに戻る</a>',
        '<h1 tabindex="-1" lang="en">Notes</h1>',
        'aria-label="パンくずリスト"',
        '<a class="work-link" href="/" lang="en">Home</a>',
        '<a class="work-link" href="/ja">日本語</a>',
        '<span aria-current="page">ノート</span>',
      ],
    },
    {
      path: '/ja/notes/android-chrome-thumbnail-view-transitions',
      status: 200,
      expected: [
        '<a href="/ja/notes">← ノート一覧に戻る</a>',
        '公開日',
        '<strong>目次</strong>',
        'aria-label="パンくずリスト"',
        '<a class="work-link" href="/" lang="en">Home</a>',
        '<a class="work-link" href="/ja">日本語</a>',
        '<a class="work-link" href="/ja/notes">ノート</a>',
      ],
    },
    {
      path: '/ja/notes/topics/developer-tools',
      status: 200,
      expected: [
        '<a href="/ja/notes">← ノート一覧に戻る</a>',
        '<h1>開発ツール</h1>',
        '<h2 id="notes-heading" lang="en">Notes</h2>',
        'aria-label="パンくずリスト"',
        '<a class="work-link" href="/" lang="en">Home</a>',
        '<a class="work-link" href="/ja">日本語</a>',
        '<a class="work-link" href="/ja/notes">ノート</a>',
        '<span>トピック</span>',
        '<span aria-current="page">開発ツール</span>',
      ],
    },
    {
      path: '/ja/missing-page',
      status: 404,
      expected: ['<h1 tabindex="-1">ページが見つかりません</h1>', '← ポートフォリオに戻る'],
    },
  ];

  for (const route of routes) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${route.path}`), env);
    assert.equal(res.status, route.status, route.path);
    const html = await res.text();
    assert.ok(html.includes('<html lang="ja">'), `${route.path} keeps <html lang="ja">`);
    assert.ok(
      /<footer class="site-footer">[\s\S]*<h2 lang="en">Elsewhere<\/h2>/.test(html),
      `${route.path} footer should render <h2 lang="en">Elsewhere</h2>`
    );
    assert.ok(
      html.includes('<h2 id="search-heading">サイト内検索</h2>'),
      `${route.path} search dialog heading should remain Japanese`
    );
    for (const snippet of route.expected) {
      assert.ok(html.includes(snippet), `${route.path} should preserve ${snippet}`);
    }
  }
});

test('EN pages omit redundant lang=en on structural headings', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const path of ['/', '/works', '/notes', '/works/takumaru-dev', '/notes/topics/developer-tools', '/missing-page']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    const html = await res.text();
    assert.ok(html.includes('<html lang="en">'));
    assert.doesNotMatch(html, /<(?:h1|h2|h3|summary)\b[^>]*\blang="en"/, `${path} should not add redundant lang="en" to headings`);
  }
});
