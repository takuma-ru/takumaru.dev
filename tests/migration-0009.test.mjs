import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const NOTE_DATE = '2026-12-22';

const EXPECTED_NOTES = [
  {
    slug: 'webkit-view-transition-startup',
    sortOrder: 1,
    topics: ['client-side-development', 'ui-animation'],
    titleEn: 'Two ways a shared element transition can fail in WebKit',
    titleJa: 'WebKit で View Transitions が動かなかった2つの理由',
    summaryJa:
      'ページ全体はフェードするのに、サムネイルは動かない。遷移元の URL を受け渡せるようにしても、WebKit では別の原因で同じ症状が出ました。',
    hasCodeBlock: true,
    expectedLinksEn: ['/works/takumaru-dev'],
    expectedLinksJa: ['/ja/works/takumaru-dev'],
  },
  {
    slug: 'prefetch-first-transition-frame',
    sortOrder: 2,
    topics: ['client-side-development', 'ui-animation'],
    titleEn: 'How much sooner can a transition start with prefetch?',
    titleJa: 'prefetch でクリック後の待ち時間は何ミリ秒縮まるか',
    summaryJa:
      '先読みの有無を切り替え、クリックから遷移先の描画直前までを各条件で5回ずつ測りました。リンクの上でマウスを止めた時間は計測に含めていません。',
    hasCodeBlock: true,
    expectedLinksEn: ['/works/takumaru-dev', '/notes/android-chrome-thumbnail-view-transitions'],
    expectedLinksJa: ['/ja/works/takumaru-dev', '/ja/notes/android-chrome-thumbnail-view-transitions'],
  },
  {
    slug: 'font-transfer-unicode-range',
    sortOrder: 3,
    topics: ['typography'],
    titleEn: 'Adding a Japanese font cut the transfer by about 800 KB',
    titleJa: '日本語フォントを追加して転送量が約800KB減った理由',
    summaryJa:
      '英語版のフッターにある「日本語」の3文字を表示するために、ブラウザは約952KBのフォントを余分に読み込んでいました。',
    hasCodeBlock: false,
    expectedLinksEn: ['/works/takumaru-dev'],
    expectedLinksJa: ['/ja/works/takumaru-dev'],
  },
  {
    slug: 'allo-japanese-optical-baseline',
    sortOrder: 4,
    topics: ['typography'],
    titleEn: 'Why English still looked too high next to Japanese',
    titleJa: '英字と日本語のベースラインが同じでも下端がずれる理由',
    summaryJa:
      '見出しの「Android Chrome」と「遷」の下端には3pxの差がありました。英字の位置だけを調整し、改行を変えずに差を1pxまで縮めました。',
    hasCodeBlock: false,
    expectedLinksEn: ['/notes/android-chrome-thumbnail-view-transitions'],
    expectedLinksJa: ['/ja/notes/android-chrome-thumbnail-view-transitions'],
  },
  {
    slug: 'hover-between-glyphs',
    sortOrder: 5,
    topics: ['client-side-development', 'ui-animation'],
    titleEn: 'Nine letters under the pointer, with a two-pixel lift at the center',
    titleJa: 'カーソルの周りの9文字に強弱をつけて中央を2px浮かせる',
    summaryJa:
      'A から B へマウスを動かすと、空白で太字が一瞬途切れます。文字の間でも効果が続くように、カーソルに一番近い文字の選び方を変えました。',
    hasCodeBlock: true,
    expectedLinksEn: ['/#work'],
    expectedLinksJa: ['/ja#work'],
  },
  {
    slug: 'banner-reload-flash',
    sortOrder: 6,
    topics: ['ui-animation'],
    titleEn: 'Deleting 23 lines to stop a banner flashing on reload',
    titleJa: 'バナーのちらつきを直すために23行削った',
    summaryJa:
      '途中までスクロールしてリロードすると、画面上端の帯が一瞬消えました。そこで DOM から取得した高さと、画面に映った帯の色を比べました。',
    hasCodeBlock: false,
    expectedLinksEn: [],
    expectedLinksJa: [],
  },
];

const PRIOR_NOTES = [
  {
    freshSlug: 'android-chrome-thumbnail-view-transitions',
    prodSlug: 'android-chrome-thumbnail-view-transitions',
    publishedDate: '2026-12-11',
    titleEn: 'Android Chrome thumbnail View Transitions',
    polTitleJa: 'Android Chrome のページ遷移でサムネイルの動きが途切れた理由',
    polSummaryJa:
      '「Viewport size changed」で遷移が中断する場合と、初回だけ画像の読み込みが間に合わない場合がありました。それぞれの原因を切り分けた手順を紹介します。',
    hasCodeBlock: true,
    expectedLinksEn: ['/works/takumaru-dev'],
    expectedLinksJa: ['/ja/works/takumaru-dev'],
  },
  {
    freshSlug: 'where-the-server-hands-off-to-the-client',
    prodSlug: 'dathra-server-client-boundary',
    publishedDate: '2026-09-30',
    titleEn: 'Where the server hands off to the client',
    polTitleJa: 'Dathra でサーバーが描いた画面をクライアントに引き継ぐまで',
    polSummaryJa:
      'Dathra の設計案 #260 では、クライアントが起動前に何を確認し、どんな場合にサーバーの描画をそのまま残すかを決めました。',
    hasCodeBlock: false,
    expectedLinksEn: ['/works/dathra', '/works/takumaru-dev'],
    expectedLinksJa: ['/ja/works/dathra', '/ja/works/takumaru-dev'],
  },
  {
    freshSlug: 'running-release-checks-in-parallel',
    prodSlug: 'rlse-parallel-steps',
    publishedDate: '2026-05-21',
    titleEn: 'Running release checks in parallel',
    polTitleJa: 'rlse.ts でリリース前チェックを並列実行する',
    polSummaryJa:
      'rlse.ts の steps.parallel() では、並列で実行したタスクの結果を名前ごとに確認できます。途中で失敗したときは、先に完了したタスクの変更を取り消せます。',
    hasCodeBlock: false,
    expectedLinksEn: ['/works/rlse-ts'],
    expectedLinksJa: ['/ja/works/rlse-ts'],
  },
  {
    freshSlug: 'keeping-a-vue-modal-in-sync-with-escape',
    prodSlug: 'vue-dialog-cancel',
    publishedDate: '2024-05-09',
    titleEn: 'Keeping a Vue modal in sync with Escape',
    polTitleJa: 'Escape キーで閉じた Vue モーダルの v-model が true のまま残る',
    polSummaryJa:
      'vue-swipe-modal で Escape キーを押すと、画面からモーダルが消えても親は開いたままだと判断していました。修正の手がかりは dialog の cancel イベントです。',
    hasCodeBlock: false,
    expectedLinksEn: ['/works/vue-swipe-modal'],
    expectedLinksJa: ['/ja/works/vue-swipe-modal'],
  },
  {
    freshSlug: 'finding-storybook-components-on-windows',
    prodSlug: 'storybook-windows-paths',
    publishedDate: '2024-04-14',
    titleEn: 'Finding Storybook components on Windows',
    polTitleJa: 'Windows で Storybook のストーリー生成時にファイルが見つからない理由',
    polSummaryJa:
      'auto-story-generator で Windows のファイルパスと検索パターンの区切り文字が合わず、ビルド時にコンポーネントが見つからない問題を直しました。',
    hasCodeBlock: false,
    expectedLinksEn: ['/works/auto-story-generator'],
    expectedLinksJa: ['/ja/works/auto-story-generator'],
  },
  {
    freshSlug: 'four-ways-to-animate-a-react-accordion',
    prodSlug: 'animating-a-react-accordion',
    publishedDate: '2023-06-20',
    titleEn: 'Four ways to animate a React accordion',
    polTitleJa: '高さが変わる React アコーディオンの開閉を4通りで比べる',
    polSummaryJa:
      '中身の量で高さが変わるパネルを滑らかに開閉するには、どの時点で高さを測ればよいのでしょうか。同じ React アコーディオンを4通りの方法で実装しました。',
    hasCodeBlock: false,
    expectedLinksEn: [],
    expectedLinksJa: [],
  },
];

const ASSET_CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function loadMigration(name) {
  return readFileSync(resolve(rootDir, 'migrations', name), 'utf8');
}

const MIGRATIONS_0001_0008 = [
  loadMigration('0001_create_content_tables.sql'),
  loadMigration('0002_seed_initial_content.sql'),
  loadMigration('0003_add_work_thumbnails.sql'),
  loadMigration('0004_add_takumaru_dev_work.sql'),
  loadMigration('0005_seo_enrichment_and_ja_localization.sql'),
  loadMigration('0006_fix_work_note_links.sql'),
  loadMigration('0007_add_android_view_transition_note.sql'),
  loadMigration('0008_note_topics.sql'),
];
const MIGRATION_0009 = loadMigration('0009_add_six_engineering_notes.sql');

function createFreshDbThrough0008() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const sql of MIGRATIONS_0001_0008) {
    db.exec(sql);
  }
  return db;
}

function createPopulatedDbThrough0008() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const sql of MIGRATIONS_0001_0008.slice(0, 4)) {
    db.exec(sql);
  }
  db.exec(
    "DELETE FROM works WHERE slug IN ('project-1','project-2','project-3','field-index','interval-clock','type-studies')"
  );
  const insertWork = db.prepare(
    'INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
  );
  for (const row of [
    ['dathra', 'selected', 'Dathra', 'JavaScript framework', '2025', '/thumbnails/dathra.webp', '<p>Dathra.</p>', 1],
    ['rlse-ts', 'selected', 'rlse.ts', 'Release tooling', '2024', '/thumbnails/rlse-ts.webp', '<p>rlse.ts.</p>', 2],
    ['auto-story-generator', 'selected', 'auto-story-generator', 'Storybook tooling', '2024', '/thumbnails/auto-story-generator.webp', '<p>ASG.</p>', 3],
    ['vue-swipe-modal', 'selected', 'vue-swipe-modal', 'Vue component', '2021', '/thumbnails/vue-swipe-modal.webp', '<p>VSM.</p>', 4],
    ['chisk-taskmgt', 'archive', 'CHISK', 'Web app', '2020', '/thumbnails/chisk-taskmgt.webp', '<p>CHISK.</p>', 1],
    ['vue-library-docs', 'archive', 'vue-library-docs', 'Documentation tooling', '2023', '/thumbnails/vue-library-docs.webp', '<p>VLD.</p>', 2],
  ]) {
    insertWork.run(...row);
  }

  db.exec('DELETE FROM notes');
  const insertNote = db.prepare(
    'INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published) VALUES (?, ?, ?, ?, ?, ?, 1)'
  );
  for (const row of [
    ['dathra-server-client-boundary', '2026-09-30', 'Sep 30, 2026', 'Where the server hands off to the client', '<p>Dathra note.</p>', 1],
    ['rlse-parallel-steps', '2026-05-21', 'May 21, 2026', 'Running release checks in parallel', '<p>rlse note.</p>', 2],
    ['vue-dialog-cancel', '2024-05-09', 'May 09, 2024', 'Keeping a Vue modal in sync with Escape', '<p>Vue note.</p>', 3],
    ['storybook-windows-paths', '2024-04-14', 'Apr 14, 2024', 'Finding Storybook components on Windows', '<p>Storybook note.</p>', 4],
    ['animating-a-react-accordion', '2023-06-20', 'Jun 20, 2023', 'Four ways to animate a React accordion', '<p>React note.</p>', 5],
  ]) {
    insertNote.run(...row);
  }

  for (const sql of MIGRATIONS_0001_0008.slice(4)) {
    db.exec(sql);
  }
  return db;
}

function wrapSqliteAsD1(sqliteDb) {
  function stmt(sql, boundArgs = []) {
    return {
      bind(...args) {
        return stmt(sql, args);
      },
      async all() {
        return { results: sqliteDb.prepare(sql).all(...boundArgs) };
      },
      async first() {
        return sqliteDb.prepare(sql).get(...boundArgs) ?? null;
      },
    };
  }
  return {
    prepare(sql) {
      return stmt(sql);
    },
    async batch(statements) {
      return Promise.all(statements.map((s) => s.all()));
    },
  };
}

function collectInternalPaths(html) {
  return [...String(html || '').matchAll(/href="(\/[^"#?]+)(?:#[^"]*)?"/g)].map((m) => m[1]);
}

function assertAllNoteLinksResolve(db) {
  const publishedWorks = new Set(
    db.prepare("SELECT slug FROM works WHERE published = 1 AND NULLIF(TRIM(COALESCE(body_html, '')), '') IS NOT NULL").all().map((r) => r.slug)
  );
  const publishedWorksJa = new Set(
    db
      .prepare("SELECT slug FROM works WHERE published = 1 AND published_ja = 1 AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NOT NULL")
      .all()
      .map((r) => r.slug)
  );
  const publishedNotes = new Set(
    db.prepare("SELECT slug FROM notes WHERE published = 1 AND NULLIF(TRIM(COALESCE(body_html, '')), '') IS NOT NULL").all().map((r) => r.slug)
  );
  const publishedNotesJa = new Set(
    db
      .prepare("SELECT slug FROM notes WHERE published = 1 AND published_ja = 1 AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NOT NULL")
      .all()
      .map((r) => r.slug)
  );

  for (const row of db.prepare('SELECT slug, body_html, body_html_ja FROM notes WHERE published = 1').all()) {
    for (const path of collectInternalPaths(row.body_html)) {
      if (path === '/') continue;
      if (path.startsWith('/works/')) {
        assert.ok(publishedWorks.has(path.slice('/works/'.length)), `Broken EN work link ${path} in note ${row.slug}`);
      } else if (path.startsWith('/notes/')) {
        assert.ok(publishedNotes.has(path.slice('/notes/'.length)), `Broken EN note link ${path} in note ${row.slug}`);
      } else {
        assert.fail(`Unexpected EN href path ${path} in note ${row.slug}`);
      }
    }
    for (const path of collectInternalPaths(row.body_html_ja)) {
      if (path === '/ja') continue;
      if (path.startsWith('/ja/works/')) {
        assert.ok(publishedWorksJa.has(path.slice('/ja/works/'.length)), `Broken JA work link ${path} in note ${row.slug}`);
      } else if (path.startsWith('/ja/notes/')) {
        assert.ok(publishedNotesJa.has(path.slice('/ja/notes/'.length)), `Broken JA note link ${path} in note ${row.slug}`);
      } else {
        assert.fail(`Unexpected JA href path ${path} in note ${row.slug}`);
      }
    }
  }
}

function getMetaAttr(html, attrName, attrValue) {
  const re = new RegExp(`<meta\\b[^>]*${attrName}=["']${attrValue}["'][^>]*>`, 'i');
  const tag = re.exec(html)?.[0];
  if (!tag) return null;
  const contentMatch = /\bcontent=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  return contentMatch ? (contentMatch[1] ?? contentMatch[2] ?? '') : null;
}

function startWorkerTestServer(workerApp, sqliteDb) {
  const assetsDir = resolve(rootDir, 'dist/assets');
  const env = { DB: wrapSqliteAsD1(sqliteDb) };

  return new Promise((resolveServer) => {
    const server = http.createServer(async (req, res) => {
      try {
        const host = req.headers.host || '127.0.0.1';
        const reqUrl = new URL(`http://${host}${req.url || '/'}`);
        const cleanPath = decodeURIComponent(reqUrl.pathname);

        if (cleanPath !== '/' && !cleanPath.includes('..')) {
          const candidateAsset = resolve(assetsDir, `.${cleanPath}`);
          if (candidateAsset.startsWith(assetsDir) && existsSync(candidateAsset) && statSync(candidateAsset).isFile()) {
            const ext = extname(candidateAsset).toLowerCase();
            res.statusCode = 200;
            res.setHeader('Content-Type', ASSET_CONTENT_TYPES[ext] || 'application/octet-stream');
            res.end(readFileSync(candidateAsset));
            return;
          }
        }

        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else if (v !== undefined) {
            headers.set(k, v);
          }
        }
        const webReq = new Request(reqUrl.toString(), { method: req.method, headers });
        const webRes = await workerApp.fetch(webReq, env);
        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        res.end(Buffer.from(await webRes.arrayBuffer()));
      } catch (error) {
        res.statusCode = 500;
        res.end(String(error));
      }
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolveServer({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

let tempDir;
let workerApp;

before(async () => {
  await execFileAsync(process.execPath, [resolve(rootDir, 'scripts/build-assets.mjs')]);

  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-migration-0009-test-'));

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

after(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('0009 inserts typography topic and 6 bilingual notes and updates 6 prior JA notes on fresh D1 while preserving English and existing rows', () => {
  const db = createFreshDbThrough0008();
  const beforePriorNotes = db
    .prepare('SELECT slug, published_date, date_label, date_label_ja, title, summary, body_html, sort_order, published, published_ja FROM notes ORDER BY id')
    .all();
  const beforeTopics = db.prepare('SELECT * FROM topics ORDER BY slug').all();
  const beforeNoteTopics = db.prepare('SELECT note_id, topic_slug FROM note_topics ORDER BY note_id, topic_slug').all();

  db.exec(MIGRATION_0009);

  // English fields and publication flags of all 6 prior notes remain identical.
  const newSlugSet = new Set(EXPECTED_NOTES.map((n) => n.slug));
  const afterPriorInvariant = db
    .prepare('SELECT slug, published_date, date_label, date_label_ja, title, summary, body_html, sort_order, published, published_ja FROM notes ORDER BY id')
    .all()
    .filter((row) => !newSlugSet.has(row.slug));
  assert.deepEqual(afterPriorInvariant, beforePriorNotes);

  // Prior notes received polished JA title, summary, and body_html.
  for (const spec of PRIOR_NOTES) {
    const row = db.prepare('SELECT * FROM notes WHERE slug = ?').get(spec.freshSlug);
    assert.ok(row, `Expected prior note ${spec.freshSlug}`);
    assert.equal(row.title, spec.titleEn);
    assert.equal(row.title_ja, spec.polTitleJa);
    assert.equal(row.summary_ja, spec.polSummaryJa);
    assert.ok(row.body_html_ja && row.body_html_ja.length > 50);
  }

  const afterExistingTopics = db.prepare("SELECT * FROM topics WHERE slug != 'typography' ORDER BY slug").all();
  assert.deepEqual(afterExistingTopics, beforeTopics);

  const typography = db.prepare("SELECT * FROM topics WHERE slug = 'typography'").get();
  assert.ok(typography);
  assert.equal(typography.label, 'Typography');
  assert.equal(typography.label_ja, 'タイポグラフィ');
  assert.ok(typography.description.length > 20);
  assert.ok(typography.description_ja.length > 20);
  assert.equal(typography.published, 1);

  const afterExistingNoteTopics = db
    .prepare("SELECT note_id, topic_slug FROM note_topics WHERE topic_slug != 'typography' AND note_id IN (SELECT id FROM notes WHERE published_date != ?) ORDER BY note_id, topic_slug")
    .all(NOTE_DATE);
  assert.deepEqual(afterExistingNoteTopics, beforeNoteTopics);

  const getTopicsForNote = db.prepare('SELECT topic_slug FROM note_topics WHERE note_id = ? ORDER BY topic_slug');
  for (const spec of EXPECTED_NOTES) {
    const row = db.prepare('SELECT * FROM notes WHERE slug = ?').get(spec.slug);
    assert.ok(row, `Expected note ${spec.slug}`);
    assert.equal(row.published_date, NOTE_DATE);
    assert.equal(row.date_label, 'Dec 22, 2026');
    assert.equal(row.date_label_ja, '2026年12月22日');
    assert.equal(row.title, spec.titleEn);
    assert.equal(row.title_ja, spec.titleJa);
    assert.equal(row.summary_ja, spec.summaryJa);
    assert.equal(row.sort_order, spec.sortOrder);
    assert.equal(row.published, 1);
    assert.equal(row.published_ja, 1);
    assert.ok(row.summary && row.summary.length > 20 && row.summary.length <= 160);
    assert.ok(row.summary_ja && row.summary_ja.length > 20 && row.summary_ja.length <= 160);
    assert.ok(row.body_html && row.body_html.includes('<h2>'));
    assert.ok(row.body_html_ja && row.body_html_ja.includes('<h2>'));

    const assigned = getTopicsForNote.all(row.id).map((r) => r.topic_slug);
    assert.deepEqual(assigned, spec.topics, `Topics mismatch for ${spec.slug}`);
  }

  assertAllNoteLinksResolve(db);
});

test('0009 updates production slug variants cleanly and is strictly idempotent', () => {
  const db = createPopulatedDbThrough0008();
  const beforeNoteCount = db.prepare('SELECT COUNT(*) AS c FROM notes').get().c;

  db.exec(MIGRATION_0009);

  for (const spec of PRIOR_NOTES) {
    const row = db.prepare('SELECT * FROM notes WHERE slug = ?').get(spec.prodSlug);
    assert.ok(row, `Expected prod slug ${spec.prodSlug}`);
    assert.equal(row.title_ja, spec.polTitleJa);
    assert.equal(row.summary_ja, spec.polSummaryJa);
  }

  // Sentinel timestamps prove a second run is a strict 0-row no-op on both new and prior notes.
  db.exec("UPDATE notes SET updated_at = '2026-12-22 00:00:00'");
  const firstRunNotes = db.prepare('SELECT * FROM notes ORDER BY id').all();
  const firstRunTopics = db.prepare('SELECT * FROM topics ORDER BY slug').all();
  const firstRunAssignments = db.prepare('SELECT * FROM note_topics ORDER BY note_id, topic_slug').all();
  assert.equal(firstRunNotes.length, beforeNoteCount + 6);

  db.exec(MIGRATION_0009);

  assert.deepEqual(db.prepare('SELECT * FROM notes ORDER BY id').all(), firstRunNotes);
  assert.deepEqual(db.prepare('SELECT * FROM topics ORDER BY slug').all(), firstRunTopics);
  assert.deepEqual(db.prepare('SELECT * FROM note_topics ORDER BY note_id, topic_slug').all(), firstRunAssignments);
  assertAllNoteLinksResolve(db);
});

test('0009 handles alternate slugs and preserves custom edits on new notes, prior JA notes, topics, and ambiguous rows', () => {
  const db = createPopulatedDbThrough0008();

  // Case A: author customized typography topic before 0009.
  db.prepare(
    "INSERT INTO topics (slug, label, label_ja, description, description_ja, published) VALUES ('typography', 'Custom Type', 'カスタム組版', 'Custom EN desc', 'カスタム JA 説明', 0)"
  ).run();

  // Case B: alternate slug for a prior note with unmodified original EN/JA fields -> should update JA cleanly.
  db.prepare("UPDATE notes SET slug = 'custom-alt-dathra-slug' WHERE slug = 'dathra-server-client-boundary'").run();

  // Case C: prior note with custom JA summary edit -> must NOT be overwritten.
  db.prepare("UPDATE notes SET summary_ja = 'Custom edited JA summary.' WHERE slug = 'rlse-parallel-steps'").run();

  // Case D: prior note with custom JA body edit -> must NOT be overwritten.
  db.prepare("UPDATE notes SET body_html_ja = '<p>Custom edited JA body.</p>' WHERE slug = 'vue-dialog-cancel'").run();

  // Case E: prior note unpublished in JA -> must NOT be overwritten.
  db.prepare("UPDATE notes SET published_ja = 0 WHERE slug = 'storybook-windows-paths'").run();

  // Case F: ambiguous duplicate prior row -> both rows skipped safely.
  const reactRow = db.prepare("SELECT * FROM notes WHERE slug = 'animating-a-react-accordion'").get();
  db.prepare(
    'INSERT INTO notes (slug, published_date, date_label, title, summary, body_html, date_label_ja, title_ja, summary_ja, body_html_ja, sort_order, published, published_ja) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    'animating-a-react-accordion-dup',
    reactRow.published_date,
    reactRow.date_label,
    reactRow.title,
    reactRow.summary,
    reactRow.body_html,
    reactRow.date_label_ja,
    reactRow.title_ja,
    reactRow.summary_ja,
    reactRow.body_html_ja,
    99,
    1,
    1
  );

  // Case G: author customized one new canonical-slug note and one custom-slug Dec 22 note.
  db.prepare(
    "INSERT INTO notes (slug, published_date, date_label, title, summary, body_html, sort_order, published, published_ja) VALUES ('banner-reload-flash', '2026-12-22', 'Dec 22, 2026', 'Custom Banner Title', 'Custom summary', '<p>Custom body.</p>', 9, 1, 0)"
  ).run();
  const customCanonicalId = db.prepare("SELECT id FROM notes WHERE slug = 'banner-reload-flash'").get().id;
  db.prepare("INSERT INTO note_topics (note_id, topic_slug) VALUES (?, 'developer-tools')").run(customCanonicalId);

  db.prepare(
    "INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published, published_ja) VALUES ('custom-hover-note', '2026-12-22', 'Dec 22, 2026', ?, '<p>Custom hover draft.</p>', 5, 1, 0)"
  ).run('Nine letters under the pointer, with a two-pixel lift at the center');
  const customSlugId = db.prepare("SELECT id FROM notes WHERE slug = 'custom-hover-note'").get().id;
  db.prepare("INSERT INTO note_topics (note_id, topic_slug) VALUES (?, 'ui-animation')").run(customSlugId);

  db.exec(MIGRATION_0009);

  // Verify custom topic preserved.
  const customTopic = db.prepare("SELECT * FROM topics WHERE slug = 'typography'").get();
  assert.equal(customTopic.label, 'Custom Type');
  assert.equal(customTopic.published, 0);

  // Verify alternate slug updated to polished JA.
  const altDathra = db.prepare("SELECT * FROM notes WHERE slug = 'custom-alt-dathra-slug'").get();
  assert.equal(altDathra.title_ja, PRIOR_NOTES[1].polTitleJa);
  assert.equal(altDathra.summary_ja, PRIOR_NOTES[1].polSummaryJa);

  // Verify custom JA edits and unpublished JA preserved.
  const rlseNote = db.prepare("SELECT * FROM notes WHERE slug = 'rlse-parallel-steps'").get();
  assert.equal(rlseNote.summary_ja, 'Custom edited JA summary.');

  const vueNote = db.prepare("SELECT * FROM notes WHERE slug = 'vue-dialog-cancel'").get();
  assert.equal(vueNote.body_html_ja, '<p>Custom edited JA body.</p>');

  const sbNote = db.prepare("SELECT * FROM notes WHERE slug = 'storybook-windows-paths'").get();
  assert.equal(sbNote.published_ja, 0);
  assert.equal(sbNote.title_ja, 'Windows 環境で Storybook 用コンポーネントを正しく検出する');

  // Verify ambiguous duplicate rows were skipped.
  assert.equal(
    db.prepare("SELECT title_ja FROM notes WHERE slug = 'animating-a-react-accordion'").get().title_ja,
    reactRow.title_ja
  );
  assert.equal(
    db.prepare("SELECT title_ja FROM notes WHERE slug = 'animating-a-react-accordion-dup'").get().title_ja,
    reactRow.title_ja
  );

  // Verify custom new notes preserved.
  const preservedBanner = db.prepare("SELECT * FROM notes WHERE slug = 'banner-reload-flash'").get();
  assert.equal(preservedBanner.title, 'Custom Banner Title');
  assert.equal(preservedBanner.published_ja, 0);
  assert.deepEqual(
    db.prepare('SELECT topic_slug FROM note_topics WHERE note_id = ?').all(customCanonicalId).map((r) => r.topic_slug),
    ['developer-tools']
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM notes WHERE slug = 'hover-between-glyphs'").get().c, 0);
  assert.deepEqual(
    db.prepare('SELECT topic_slug FROM note_topics WHERE note_id = ?').all(customSlugId).map((r) => r.topic_slug),
    ['ui-animation']
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM notes WHERE published_date = ?').get(NOTE_DATE).c, 6);
});

test('0009 verifies all 12 notes (24 EN/JA URLs), OG cards and titles, sitemap, Shiki highlights, links, tags, search index, and check-seo.mjs', async () => {
  const db = createFreshDbThrough0008();
  db.exec(MIGRATION_0009);
  db.prepare("UPDATE notes SET updated_at = ? WHERE published_date = ?").run(`${NOTE_DATE} 00:00:00`, NOTE_DATE);

  const { server, baseUrl } = await startWorkerTestServer(workerApp, db);
  try {
    // 1. EN and JA homepages list latest 3 notes + localized count link, while /notes and /ja/notes list all 12.
    for (const [homePath, indexPath, prefix, expectedCountLabel] of [
      ['/', '/notes', '/notes/', 'View all 12 notes'],
      ['/ja', '/ja/notes', '/ja/notes/', 'すべてのノートを見る（12件）'],
    ]) {
      const res = await fetch(`${baseUrl}${homePath}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      const notesSection = html.match(/<section class="editorial" id="notes"[\s\S]*?<\/section>/)?.[0] ?? '';
      const noteLinks = [...notesSection.matchAll(new RegExp(`<h3 data-note-title="[^"]+"><a class="work-link" href="(${prefix}[^"]+)">`, 'g'))]
        .map((m) => m[1].slice(prefix.length));
      assert.deepEqual(
        noteLinks,
        EXPECTED_NOTES.slice(0, 3).map((n) => n.slug),
        `${homePath} should list the latest 3 new notes in order`
      );
      assert.ok(notesSection.includes(`<a class="work-link" href="${indexPath}">${expectedCountLabel}</a>`));

      const indexRes = await fetch(`${baseUrl}${indexPath}`);
      assert.equal(indexRes.status, 200);
      const indexHtml = await indexRes.text();
      const allIndexSlugs = [...indexHtml.matchAll(new RegExp(`<h2 data-note-title="[^"]+"><a class="work-link" href="(${prefix}[^"]+)">`, 'g'))]
        .map((m) => m[1].slice(prefix.length));
      assert.deepEqual(
        allIndexSlugs.slice(0, 6),
        EXPECTED_NOTES.map((n) => n.slug),
        `${indexPath} should list the 6 new notes first in order`
      );
      assert.equal(allIndexSlugs.length, 12, `${indexPath} should list all 12 notes`);
    }

    // 2. Verify all 12 EN + 12 JA note pages (both new 6 and prior 6).
    const topicLabels = new Map(
      db.prepare('SELECT slug, label, label_ja FROM topics').all().map((r) => [r.slug, r])
    );
    const allNotes = [
      ...EXPECTED_NOTES.map((n) => ({ ...n, isNew: true })),
      ...PRIOR_NOTES.map((n) => ({
        slug: n.freshSlug,
        topics: null,
        titleEn: n.titleEn,
        titleJa: n.polTitleJa,
        hasCodeBlock: n.hasCodeBlock,
        expectedLinksEn: n.expectedLinksEn,
        expectedLinksJa: n.expectedLinksJa,
        isNew: false,
      })),
    ];

    for (const spec of allNotes) {
      for (const locale of ['en', 'ja']) {
        const path = locale === 'ja' ? `/ja/notes/${spec.slug}` : `/notes/${spec.slug}`;
        const enUrl = `https://takumaru.dev/notes/${spec.slug}`;
        const jaUrl = `https://takumaru.dev/ja/notes/${spec.slug}`;
        const canonical = locale === 'ja' ? jaUrl : enUrl;
        const expectedTitle = locale === 'ja' ? spec.titleJa : spec.titleEn;
        const expectedOg = `https://takumaru.dev/og/${locale}/notes/${spec.slug}.png`;

        const res = await fetch(`${baseUrl}${path}`);
        assert.equal(res.status, 200, path);
        const html = await res.text();

        assert.ok(html.includes(`<html lang="${locale}">`), `${path} html lang`);
        assert.ok(html.includes(`<h1 tabindex="-1" data-note-title="${spec.slug}">${expectedTitle}</h1>`), `${path} h1 title`);
        assert.ok(html.includes(`<link rel="canonical" href="${canonical}"/>`) || html.includes(`<link rel="canonical" href="${canonical}">`), `${path} canonical`);
        assert.ok(html.includes(`hreflang="en" href="${enUrl}"`), `${path} hreflang en`);
        assert.ok(html.includes(`hreflang="ja" href="${jaUrl}"`), `${path} hreflang ja`);
        assert.ok(html.includes(`hreflang="x-default" href="${enUrl}"`), `${path} hreflang x-default`);

        assert.equal(getMetaAttr(html, 'property', 'og:image'), expectedOg);
        assert.equal(getMetaAttr(html, 'property', 'og:image:width'), '1200');
        assert.equal(getMetaAttr(html, 'property', 'og:image:height'), '630');
        assert.equal(getMetaAttr(html, 'name', 'twitter:card'), 'summary_large_image');
        assert.equal(getMetaAttr(html, 'name', 'twitter:image'), expectedOg);
        const ogAlt = getMetaAttr(html, 'property', 'og:image:alt');
        assert.ok(ogAlt && ogAlt.includes(expectedTitle), `${path} og:image:alt should carry updated title`);
        assert.equal(getMetaAttr(html, 'name', 'twitter:image:alt'), ogAlt);
        assert.ok(html.includes('"@type":"BlogPosting"'));
        assert.ok(html.includes('"@type":"BreadcrumbList"'));

        if (spec.isNew) {
          const outlineMatch = html.match(/<nav class="detail-outline"[\s\S]*?<\/nav>/)?.[0] ?? '';
          assert.ok(outlineMatch.length > 0, `${path} should render detail outline`);
          assert.equal([...outlineMatch.matchAll(/<a href="#section-/g)].length, 3, `${path} outline should have 3 items`);
        }

        if (spec.hasCodeBlock) {
          assert.match(html, /<pre class="shiki shiki-themes github-light-high-contrast github-dark-default"/, `${path} should highlight code block with Shiki`);
        } else {
          assert.doesNotMatch(html, /<pre\b/, `${path} should not contain pre block`);
        }

        const expectedLinks = locale === 'ja' ? spec.expectedLinksJa : spec.expectedLinksEn;
        for (const href of expectedLinks) {
          assert.ok(html.includes(`href="${href}"`), `${path} should link to ${href}`);
        }

        if (spec.topics) {
          for (const topicSlug of spec.topics) {
            const t = topicLabels.get(topicSlug);
            const expectedTopicHref = `${locale === 'ja' ? '/ja' : ''}/notes/topics/${topicSlug}`;
            const expectedTagText = `#${locale === 'ja' ? t.label_ja : t.label}`;
            assert.ok(
              html.includes(`<a rel="tag" href="${expectedTopicHref}">${expectedTagText}</a>`),
              `${path} should render tag ${expectedTagText}`
            );
          }
        }

        const otherPath = locale === 'ja' ? `/notes/${spec.slug}` : `/ja/notes/${spec.slug}`;
        assert.ok(html.includes(`href="${otherPath}"`), `${path} should link to alternate ${otherPath}`);

        const ogRes = await fetch(`${baseUrl}/og/${locale}/notes/${spec.slug}.png`);
        assert.equal(ogRes.status, 200);
        assert.equal(ogRes.headers.get('content-type'), 'image/png');
      }
    }

    // 3. Verify EN & JA /notes/topics/typography pages.
    for (const [topicPath, locale, heading, expectedNotePrefix] of [
      ['/notes/topics/typography', 'en', '<h1>Typography</h1>', '/notes/'],
      ['/ja/notes/topics/typography', 'ja', '<h1>タイポグラフィ</h1>', '/ja/notes/'],
    ]) {
      const res = await fetch(`${baseUrl}${topicPath}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes(`<html lang="${locale}">`));
      assert.ok(html.includes(heading));
      assert.ok(html.includes(`href="${expectedNotePrefix}font-transfer-unicode-range"`));
      assert.ok(html.includes(`href="${expectedNotePrefix}allo-japanese-optical-baseline"`));
      assert.doesNotMatch(html, /hover-between-glyphs/);
    }

    // 4. Verify sitemap.xml includes /notes, /ja/notes, all 12 new note URLs and both typography topic URLs.
    const sitemapXml = await (await fetch(`${baseUrl}/sitemap.xml`)).text();
    assert.ok(sitemapXml.includes('<loc>https://takumaru.dev/notes</loc>'));
    assert.ok(sitemapXml.includes('<loc>https://takumaru.dev/ja/notes</loc>'));
    for (const spec of EXPECTED_NOTES) {
      for (const prefix of ['', '/ja']) {
        assert.match(
          sitemapXml,
          new RegExp(`<loc>https://takumaru\\.dev${prefix}/notes/${spec.slug}</loc>\\s*<lastmod>${NOTE_DATE}</lastmod>`),
          `sitemap should include ${prefix}/notes/${spec.slug} with lastmod ${NOTE_DATE}`
        );
      }
    }
    assert.ok(sitemapXml.includes('<loc>https://takumaru.dev/notes/topics/typography</loc>'));
    assert.ok(sitemapXml.includes('<loc>https://takumaru.dev/ja/notes/topics/typography</loc>'));

    // 5. Verify localized search indexes include new notes, updated prior JA titles, and typography topic.
    for (const [searchPath, expectedTagTitle, expectedTitles] of [
      [
        '/search-index.json',
        'Typography',
        ['Adding a Japanese font cut the transfer by about 800 KB', 'Android Chrome thumbnail View Transitions'],
      ],
      [
        '/ja/search-index.json',
        'タイポグラフィ',
        [
          '日本語フォントを追加して転送量が約800KB減った理由',
          'Android Chrome のページ遷移でサムネイルの動きが途切れた理由',
          'Dathra でサーバーが描いた画面をクライアントに引き継ぐまで',
        ],
      ],
    ]) {
      const entries = await (await fetch(`${baseUrl}${searchPath}`)).json();
      assert.ok(entries.some((e) => e.kind === 'tag' && e.title === expectedTagTitle));
      for (const title of expectedTitles) {
        assert.ok(entries.some((e) => e.kind === 'note' && e.title === title), `${searchPath} missing ${title}`);
      }
    }

    // 6. Run scripts/check-seo.mjs end-to-end.
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        resolve(rootDir, 'scripts/check-seo.mjs'),
        '--base-url',
        baseUrl,
        '--canonical-origin',
        'https://takumaru.dev',
        '--require-ja',
        '--require-notes',
        '--json',
      ],
      { cwd: rootDir }
    );
    const report = JSON.parse(stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(report.failures, []);
    for (const spec of EXPECTED_NOTES) {
      assert.ok(report.info.checkedPages.includes(`/notes/${spec.slug}`));
      assert.ok(report.info.checkedPages.includes(`/ja/notes/${spec.slug}`));
      assert.ok(report.info.checkedAssets.includes(`/og/en/notes/${spec.slug}.png`));
      assert.ok(report.info.checkedAssets.includes(`/og/ja/notes/${spec.slug}.png`));
    }
    assert.ok(report.info.checkedPages.includes('/notes/topics/typography'));
    assert.ok(report.info.checkedPages.includes('/ja/notes/topics/typography'));
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
