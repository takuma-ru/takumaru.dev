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

const NOTE_SLUG = 'android-chrome-thumbnail-view-transitions';
const NOTE_DATE = '2026-12-11';
const NOTE_TITLE_EN = 'Android Chrome thumbnail View Transitions';
const NOTE_TITLE_JA = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正';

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

const MIGRATIONS_0001_0006 = [
  loadMigration('0001_create_content_tables.sql'),
  loadMigration('0002_seed_initial_content.sql'),
  loadMigration('0003_add_work_thumbnails.sql'),
  loadMigration('0004_add_takumaru_dev_work.sql'),
  loadMigration('0005_seo_enrichment_and_ja_localization.sql'),
  loadMigration('0006_fix_work_note_links.sql'),
];
const MIGRATION_0007 = loadMigration('0007_add_android_view_transition_note.sql');

function createFreshDbThrough0006() {
  const db = new DatabaseSync(':memory:');
  for (const sql of MIGRATIONS_0001_0006) {
    db.exec(sql);
  }
  return db;
}

function createPopulatedDbThrough0006() {
  const db = new DatabaseSync(':memory:');
  for (const sql of MIGRATIONS_0001_0006.slice(0, 4)) {
    db.exec(sql);
  }
  db.exec(
    "DELETE FROM works WHERE slug IN ('project-1','project-2','project-3','field-index','interval-clock','type-studies')"
  );
  const insertWork = db.prepare(
    'INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
  );
  for (const row of [
    [
      'dathra',
      'selected',
      'Dathra',
      'JavaScript framework',
      '2025',
      '/thumbnails/dathra.webp',
      '<p>A full-stack JavaScript framework project exploring TC39 Signals. Its design work asks which parts of a server-rendered page need client-side reactivity and which can stay as HTML.</p><p><a href="https://github.com/dathra/dathra" rel="noopener noreferrer">View Dathra on GitHub</a></p>',
      1,
    ],
    [
      'rlse-ts',
      'selected',
      'rlse.ts',
      'Release tooling',
      '2024',
      '/thumbnails/rlse-ts.webp',
      '<p>Write an npm release as a sequence of TypeScript steps. Start with the npm preset, add a clean-working-tree check, then run the flow in dry-run mode before publishing.</p><p><a href="https://github.com/takuma-ru/rlse.ts" rel="noopener noreferrer">View rlse.ts on GitHub</a></p>',
      2,
    ],
    [
      'auto-story-generator',
      'selected',
      'auto-story-generator',
      'Storybook tooling',
      '2024',
      '/thumbnails/auto-story-generator.webp',
      '<p>Generates Storybook stories from component source files as they change. In a React project using Vite, a file pattern tells the plugin which components to turn into stories.</p><p><a href="https://github.com/takuma-ru/auto-story-generator" rel="noopener noreferrer">View auto-story-generator on GitHub</a></p>',
      3,
    ],
    [
      'vue-swipe-modal',
      'selected',
      'vue-swipe-modal',
      'Vue component',
      '2021',
      '/thumbnails/vue-swipe-modal.webp',
      '<p>A bottom sheet for Vue that people can dismiss with a swipe. The component exposes its open state through <code>v-model</code>, so a button inside the sheet can close it too.</p><p><a href="https://github.com/takuma-ru/vue-swipe-modal" rel="noopener noreferrer">View vue-swipe-modal on GitHub</a></p>',
      4,
    ],
    [
      'chisk-taskmgt',
      'archive',
      'CHISK',
      'Web app',
      '2020',
      '/thumbnails/chisk-taskmgt.webp',
      '<p>A personal task manager built with Vue and Firebase. Finishing tasks adds creatures to a small planet, making progress visible beyond the to-do list. This is the archived taskMGT edition of CHISK.</p><p><a href="https://github.com/takuma-ru/taskMGT" rel="noopener noreferrer">View CHISK on GitHub</a></p>',
      1,
    ],
    [
      'vue-library-docs',
      'archive',
      'vue-library-docs',
      'Documentation tooling',
      '2023',
      '/thumbnails/vue-library-docs.webp',
      '<p>A Nuxt layer for documenting Vue libraries. A project can extend the layer in its Nuxt configuration to use its documentation templates and components.</p><p><a href="https://github.com/takuma-ru/vue-library-docs" rel="noopener noreferrer">View vue-library-docs on GitHub</a></p>',
      2,
    ],
  ]) {
    insertWork.run(...row);
  }

  db.exec('DELETE FROM notes');
  const insertNote = db.prepare(
    'INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published) VALUES (?, ?, ?, ?, ?, ?, 1)'
  );
  for (const row of [
    [
      'dathra-server-client-boundary',
      '2026-09-30',
      'Sep 30, 2026',
      'Where the server hands off to the client',
      '<p>A Dathra design proposal puts the first render on the server. The client can activate an existing part of the page after checking which interactions it supports. The proposal puts those two jobs in separate packages.</p><p><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">Read the proposal on GitHub</a></p>',
      1,
    ],
    [
      'rlse-parallel-steps',
      '2026-05-21',
      'May 21, 2026',
      'Running release checks in parallel',
      '<p>In rlse.ts, <code>steps.parallel()</code> groups independent tasks into one release step. Its result lists which tasks succeeded, failed or were skipped. If a task fails, the step can roll back the tasks that already finished.</p><p><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">Read the pull request on GitHub</a></p>',
      2,
    ],
    [
      'vue-dialog-cancel',
      '2024-05-09',
      'May 09, 2024',
      'Keeping a Vue modal in sync with Escape',
      '<p>A native dialog can close when someone presses Escape. In a Vue app, the parent component also needs to know that the sheet has closed. In vue-swipe-modal, the dialog’s <code>cancel</code> event now sets <code>v-model</code> to <code>false</code>, so the parent sees the same state as the person using the sheet.</p><p><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">See the event handler in PR #107</a></p>',
      3,
    ],
    [
      'storybook-windows-paths',
      '2024-04-14',
      'Apr 14, 2024',
      'Finding Storybook components on Windows',
      '<p>Auto Story Generator scans component files during a build. On Windows, a project path can contain backslashes while a glob pattern uses forward slashes. The fix normalizes the project root, the search pattern and each matched file path before passing them to the story generator.</p><p><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">See the path handling in PR #76</a></p>',
      4,
    ],
    [
      'animating-a-react-accordion',
      '2023-06-20',
      'Jun 20, 2023',
      'Four ways to animate a React accordion',
      '<p>I compared four versions of the same React accordion: native <code>details</code>, the Web Animations API, Framer Motion and React Spring. The tricky part was animating a panel whose height depends on its contents. In the Framer Motion version I could animate to <code>height: auto</code>; in the Web Animations API version I measured the open panel first.</p><p><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Read the comparison in Japanese</a> · <a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">See the four implementations</a></p>',
      5,
    ],
  ]) {
    insertNote.run(...row);
  }

  db.exec(MIGRATIONS_0001_0006[4]);
  db.exec(MIGRATIONS_0001_0006[5]);
  return db;
}

function wrapSqliteAsD1(sqliteDb) {
  function buildStatement(sql, boundArgs = []) {
    return {
      bind(...args) {
        return buildStatement(sql, args);
      },
      async all() {
        const results = sqliteDb.prepare(sql).all(...boundArgs);
        return { results };
      },
      async first() {
        return sqliteDb.prepare(sql).get(...boundArgs) ?? null;
      },
    };
  }
  return {
    prepare(sql) {
      return buildStatement(sql);
    },
    async batch(statements) {
      return Promise.all(statements.map((stmt) => stmt.all()));
    },
  };
}

function collectInternalLinks(html) {
  return [...String(html || '').matchAll(/href="(\/[^"#?]+)"/g)].map((m) => m[1]);
}

function assertAllLinksResolve(db) {
  const publishedWorks = new Set(
    db
      .prepare("SELECT slug FROM works WHERE published = 1 AND NULLIF(TRIM(COALESCE(body_html, '')), '') IS NOT NULL")
      .all()
      .map((r) => r.slug)
  );
  const publishedWorksJa = new Set(
    db
      .prepare(
        "SELECT slug FROM works WHERE published = 1 AND published_ja = 1 AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NOT NULL"
      )
      .all()
      .map((r) => r.slug)
  );
  const publishedNotes = new Set(
    db
      .prepare("SELECT slug FROM notes WHERE published = 1 AND NULLIF(TRIM(COALESCE(body_html, '')), '') IS NOT NULL")
      .all()
      .map((r) => r.slug)
  );
  const publishedNotesJa = new Set(
    db
      .prepare(
        "SELECT slug FROM notes WHERE published = 1 AND published_ja = 1 AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NOT NULL"
      )
      .all()
      .map((r) => r.slug)
  );

  for (const row of db.prepare('SELECT slug, body_html, body_html_ja FROM works WHERE published = 1').all()) {
    for (const href of collectInternalLinks(row.body_html)) {
      if (href.startsWith('/works/')) {
        assert.ok(publishedWorks.has(href.slice('/works/'.length)), `Broken EN work link ${href} in ${row.slug}`);
      } else if (href.startsWith('/notes/')) {
        assert.ok(publishedNotes.has(href.slice('/notes/'.length)), `Broken EN note link ${href} in ${row.slug}`);
      } else {
        assert.fail(`Unexpected EN href ${href} in work ${row.slug}`);
      }
    }
    for (const href of collectInternalLinks(row.body_html_ja)) {
      if (href.startsWith('/ja/works/')) {
        assert.ok(publishedWorksJa.has(href.slice('/ja/works/'.length)), `Broken JA work link ${href} in ${row.slug}`);
      } else if (href.startsWith('/ja/notes/')) {
        assert.ok(publishedNotesJa.has(href.slice('/ja/notes/'.length)), `Broken JA note link ${href} in ${row.slug}`);
      } else {
        assert.fail(`Unexpected JA href ${href} in work ${row.slug}`);
      }
    }
  }

  for (const row of db.prepare('SELECT slug, body_html, body_html_ja FROM notes WHERE published = 1').all()) {
    for (const href of collectInternalLinks(row.body_html)) {
      assert.ok(
        href.startsWith('/works/') && publishedWorks.has(href.slice('/works/'.length)),
        `Broken EN work link ${href} in note ${row.slug}`
      );
    }
    for (const href of collectInternalLinks(row.body_html_ja)) {
      assert.ok(
        href.startsWith('/ja/works/') && publishedWorksJa.has(href.slice('/ja/works/'.length)),
        `Broken JA work link ${href} in note ${row.slug}`
      );
    }
  }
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
          const ogMatch = /^\/og\/(en|ja)\/(works|notes)\/([^/]+)\.png$/.exec(cleanPath);
          if (ogMatch) {
            const [, ogLocale, ogKind, ogSlug] = ogMatch;
            const table = ogKind === 'works' ? 'works' : 'notes';
            const row = sqliteDb
              .prepare(`SELECT published, published_ja, body_html, body_html_ja FROM ${table} WHERE slug = ?`)
              .get(ogSlug);
            const isPub =
              row &&
              row.published === 1 &&
              (ogLocale === 'ja' ? row.published_ja === 1 && row.body_html_ja : row.body_html);
            if (isPub) {
              const fallbackPng = resolve(assetsDir, `og/${ogLocale}/works/takumaru-dev.png`);
              if (existsSync(fallbackPng)) {
                res.statusCode = 200;
                res.setHeader('Content-Type', 'image/png');
                res.end(readFileSync(fallbackPng));
                return;
              }
            }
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
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-migration-0007-test-'));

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

  const mod = require(join(tempDir, 'worker.cjs'));
  workerApp = mod.default;
});

after(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('0007 inserts bilingual Android VT note on fresh D1 while preserving existing notes and linking takumaru-dev', () => {
  const db = createFreshDbThrough0006();
  const beforeNotes = db
    .prepare('SELECT slug, published_date, title, title_ja, body_html, body_html_ja, published, published_ja FROM notes ORDER BY id')
    .all();

  db.exec(MIGRATION_0007);

  const afterExistingNotes = db
    .prepare('SELECT slug, published_date, title, title_ja, body_html, body_html_ja, published, published_ja FROM notes WHERE slug != ? ORDER BY id')
    .all(NOTE_SLUG);
  assert.deepEqual(afterExistingNotes, beforeNotes);

  const inserted = db.prepare('SELECT * FROM notes WHERE slug = ?').get(NOTE_SLUG);
  assert.ok(inserted);
  assert.equal(inserted.published_date, NOTE_DATE);
  assert.equal(inserted.date_label, 'Dec 11, 2026');
  assert.equal(inserted.date_label_ja, '2026年12月11日');
  assert.equal(inserted.title, NOTE_TITLE_EN);
  assert.equal(inserted.title_ja, NOTE_TITLE_JA);
  assert.equal(inserted.published, 1);
  assert.equal(inserted.published_ja, 1);
  assert.ok(inserted.summary.length > 40 && inserted.summary.length <= 160);
  assert.ok(inserted.summary_ja.length > 30 && inserted.summary_ja.length <= 160);
  assert.match(inserted.body_html, /1c8d4ff/);
  assert.match(inserted.body_html, /f638337/);
  assert.match(inserted.body_html, /fca5533/);
  assert.match(inserted.body_html, /02ce0d9/);
  assert.match(inserted.body_html, /Viewport size changed/);
  assert.match(inserted.body_html, /viewport-fit=cover/);
  assert.match(inserted.body_html, /Explore work/);
  assert.match(inserted.body_html_ja, /Viewport size changed/);
  assert.match(inserted.body_html_ja, /viewport-fit=cover/);
  assert.match(inserted.body_html_ja, /Explore work/);

  const work = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'takumaru-dev'").get();
  assert.match(work.body_html, new RegExp(`href="/notes/${NOTE_SLUG}"`));
  assert.match(work.body_html, /href="\/works\/dathra"/);
  assert.match(work.body_html_ja, new RegExp(`href="/ja/notes/${NOTE_SLUG}"`));
  assert.match(work.body_html_ja, /href="\/ja\/works\/dathra"/);

  assertAllLinksResolve(db);
});

test('0007 runs cleanly on populated D1 and is strictly idempotent', () => {
  const db = createPopulatedDbThrough0006();
  const beforeNotes = db.prepare('SELECT slug, title, body_html, body_html_ja FROM notes ORDER BY id').all();

  db.exec(MIGRATION_0007);

  const afterExistingNotes = db
    .prepare('SELECT slug, title, body_html, body_html_ja FROM notes WHERE slug != ? ORDER BY id')
    .all(NOTE_SLUG);
  assert.deepEqual(afterExistingNotes, beforeNotes);

  const firstRunWork = db.prepare("SELECT body_html, body_html_ja, updated_at FROM works WHERE slug = 'takumaru-dev'").get();
  assert.match(firstRunWork.body_html, new RegExp(`href="/notes/${NOTE_SLUG}"`));
  assert.match(firstRunWork.body_html_ja, new RegExp(`href="/ja/notes/${NOTE_SLUG}"`));

  // Set deterministic timestamp sentinel to confirm second run is a true no-op.
  db.prepare("UPDATE works SET updated_at = '2026-12-11 00:00:00' WHERE slug = 'takumaru-dev'").run();
  db.exec(MIGRATION_0007);

  const count = db.prepare('SELECT COUNT(*) AS c FROM notes WHERE slug = ?').get(NOTE_SLUG).c;
  assert.equal(count, 1);

  const secondRunWork = db.prepare("SELECT body_html, body_html_ja, updated_at FROM works WHERE slug = 'takumaru-dev'").get();
  assert.equal(secondRunWork.body_html, firstRunWork.body_html);
  assert.equal(secondRunWork.body_html_ja, firstRunWork.body_html_ja);
  assert.equal(secondRunWork.updated_at, '2026-12-11 00:00:00');

  assertAllLinksResolve(db);
});

test('0007 preserves custom author edits and resolves pre-existing custom slugs safely', () => {
  // Case A: author completely rewrote takumaru-dev prose without Related work and links list.
  const dbCustom = createPopulatedDbThrough0006();
  const customEn = '<p>Author custom portfolio write-up.</p>';
  const customJa = '<p>著者によるカスタム解説文です。</p>';
  dbCustom
    .prepare("UPDATE works SET body_html = ?, body_html_ja = ? WHERE slug = 'takumaru-dev'")
    .run(customEn, customJa);

  dbCustom.exec(MIGRATION_0007);

  const customWork = dbCustom.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'takumaru-dev'").get();
  assert.equal(customWork.body_html, customEn);
  assert.equal(customWork.body_html_ja, customJa);
  assert.equal(dbCustom.prepare('SELECT COUNT(*) AS c FROM notes WHERE slug = ?').get(NOTE_SLUG).c, 1);

  // Case B: author already created the Dec 11 note under a custom slug (EN published, JA unpublished)
  // and added custom prose before Related work and links.
  const dbCustomSlug = createPopulatedDbThrough0006();
  dbCustomSlug
    .prepare(
      "INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published, published_ja) VALUES ('custom-android-vt', '2026-12-11', 'Dec 11, 2026', ?, '<p>Author draft.</p>', 1, 1, 0)"
    )
    .run(NOTE_TITLE_EN);
  dbCustomSlug
    .prepare("UPDATE works SET body_html = '<p>Custom lead.</p>' || body_html WHERE slug = 'takumaru-dev'")
    .run();

  dbCustomSlug.exec(MIGRATION_0007);

  assert.equal(dbCustomSlug.prepare('SELECT COUNT(*) AS c FROM notes WHERE published_date = ? AND title = ?').get(NOTE_DATE, NOTE_TITLE_EN).c, 1);
  assert.equal(dbCustomSlug.prepare('SELECT COUNT(*) AS c FROM notes WHERE slug = ?').get(NOTE_SLUG).c, 0);

  const linkedWork = dbCustomSlug.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'takumaru-dev'").get();
  assert.match(linkedWork.body_html, /<p>Custom lead\.<\/p>/);
  assert.match(linkedWork.body_html, /href="\/notes\/custom-android-vt"/);
  assert.doesNotMatch(linkedWork.body_html_ja, /\/ja\/notes\/custom-android-vt/);
  assertAllLinksResolve(dbCustomSlug);
});

test('0007 SSR pages, work-to-note links, sitemap, and scripts/check-seo.mjs pass end-to-end', async () => {
  const db = createPopulatedDbThrough0006();
  db.exec(MIGRATION_0007);
  db.exec(loadMigration('0008_note_topics.sql'));

  const { server, baseUrl } = await startWorkerTestServer(workerApp, db);
  try {
    // 1. EN and JA home indexes list the new note first and link to its permalinks.
    for (const [path, expectedHref] of [
      ['/', `/notes/${NOTE_SLUG}`],
      ['/ja', `/ja/notes/${NOTE_SLUG}`],
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes(expectedHref), `${path} should link to ${expectedHref}`);
      const firstNoteLink = html.match(/<ul class="note-index">[\s\S]*?<a class="work-link" href="([^"]+)"/);
      assert.equal(firstNoteLink?.[1], expectedHref, `${path} should list the new note first`);
    }

    // 2. EN and JA work detail pages link to the new note.
    for (const [path, expectedHref] of [
      ['/works/takumaru-dev', `/notes/${NOTE_SLUG}`],
      ['/ja/works/takumaru-dev', `/ja/notes/${NOTE_SLUG}`],
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes(`href="${expectedHref}"`), `${path} should link to ${expectedHref}`);
    }

    // 3. EN and JA note detail pages render SEO metadata, code excerpts, commit links, and no private leaks.
    for (const [path, canonical, altEn, altJa, expectedTitlePrefix, expectedWorkHref] of [
      [
        `/notes/${NOTE_SLUG}`,
        `https://takumaru.dev/notes/${NOTE_SLUG}`,
        `https://takumaru.dev/notes/${NOTE_SLUG}`,
        `https://takumaru.dev/ja/notes/${NOTE_SLUG}`,
        NOTE_TITLE_EN,
        '/works/takumaru-dev',
      ],
      [
        `/ja/notes/${NOTE_SLUG}`,
        `https://takumaru.dev/ja/notes/${NOTE_SLUG}`,
        `https://takumaru.dev/notes/${NOTE_SLUG}`,
        `https://takumaru.dev/ja/notes/${NOTE_SLUG}`,
        NOTE_TITLE_JA,
        '/ja/works/takumaru-dev',
      ],
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes(`<link rel="canonical" href="${canonical}"/>`) || html.includes(`<link rel="canonical" href="${canonical}">`));
      assert.ok(html.includes(`hreflang="en" href="${altEn}"`));
      assert.ok(html.includes(`hreflang="ja" href="${altJa}"`));
      assert.ok(html.includes(`hreflang="x-default" href="${altEn}"`));
      assert.ok(html.includes('"@type":"BlogPosting"'));
      assert.ok(html.includes('"@type":"BreadcrumbList"'));
      assert.ok(html.includes(`<a href="${expectedWorkHref}">`));
      assert.ok(html.includes('https://github.com/takuma-ru/takumaru.dev/commit/1c8d4ffd6f16284acb2573dc3baf36fe39efb7e5'));
      assert.ok(html.includes('https://github.com/takuma-ru/takumaru.dev/commit/f63833717a67c8fc5249fb769ed3231ea4a07a2c'));
      assert.ok(html.includes('https://github.com/takuma-ru/takumaru.dev/commit/fca55330b9c1a0639799c0b95d4a92bdfabbbf35'));
      assert.ok(html.includes('https://github.com/takuma-ru/takumaru.dev/commit/02ce0d96bb56d8565449fcc903974e44aeedc73a'));
      assert.match(html, /<pre\b[^>]*><code>/);
      assert.ok(html.includes('viewport-fit=cover'));
      assert.ok(html.includes('canPairIncomingThumb'));

      const titleMatch = /<title>([^<]+)<\/title>/.exec(html);
      assert.ok(titleMatch?.[1]?.startsWith(expectedTitlePrefix), `${path} title should not be truncated`);
      assert.ok((titleMatch?.[1]?.length ?? 999) <= 70, `${path} title should fit within 70 chars`);

      assert.doesNotMatch(html, /\/home\/|Downloads|session-handoffs|conversation\.md|real-android-|tail9fc5e4|android-vt-note/i);
    }

    // 4. Both locales use the later of publication and the last edit (SQLite UTC).
    const setUpdatedAt = db.prepare('UPDATE notes SET updated_at = ? WHERE slug = ?');
    for (const [updatedAt, expectedLastmod] of [
      ['2026-12-10 12:00:00', NOTE_DATE],
      ['2026-12-11 23:59:59', NOTE_DATE],
      ['2026-12-12 00:00:00', '2026-12-12'],
    ]) {
      setUpdatedAt.run(updatedAt, NOTE_SLUG);
      const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
      assert.equal(sitemapRes.status, 200);
      const sitemapXml = await sitemapRes.text();
      for (const prefix of ['', '/ja']) {
        // Neither homepage has a tracked page-level modification time.
        assert.match(sitemapXml, new RegExp(`<url>\\s*<loc>https://takumaru\\.dev${prefix || '/'}</loc>\\s*</url>`));
        const entry = new RegExp(`<loc>https://takumaru\\.dev${prefix}/notes/${NOTE_SLUG}</loc>\\s*<lastmod>([^<]+)</lastmod>`);
        assert.equal(entry.exec(sitemapXml)?.[1], expectedLastmod, `${prefix}/notes/${NOTE_SLUG} with updated_at ${updatedAt}`);
      }
    }

    // 5. Run scripts/check-seo.mjs end-to-end against the real worker + migrated DB.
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
    assert.ok(report.info.checkedPages.includes(`/notes/${NOTE_SLUG}`));
    assert.ok(report.info.checkedPages.includes(`/ja/notes/${NOTE_SLUG}`));
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
