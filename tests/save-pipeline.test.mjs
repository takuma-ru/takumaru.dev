import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { seedSyntheticContent } from './helpers/d1-fixtures.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wranglerBin = resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');
const contentCliPath = resolve(rootDir, 'scripts/content-cli.mjs');

function findPersistedD1Sqlite(persistDir) {
  const d1Dir = join(persistDir, 'v3/d1/miniflare-D1DatabaseObject');
  for (const name of readdirSync(d1Dir)) {
    if (name.endsWith('.sqlite')) {
      return join(d1Dir, name);
    }
  }
  throw new Error(`No D1 SQLite file found under ${d1Dir}`);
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

async function runWrangler(args) {
  return execFileAsync(process.execPath, [wranglerBin, ...args], {
    cwd: rootDir,
    maxBuffer: 16 * 1024 * 1024,
  });
}

async function runContentCli(args) {
  return execFileAsync(process.execPath, [contentCliPath, ...args], {
    cwd: rootDir,
    maxBuffer: 16 * 1024 * 1024,
  });
}

let tempDir;
let persistDir;
let spyWorkerApp;
let plainWorkerApp;
let cliMod;

before(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-save-pipeline-test-'));
  persistDir = join(tempDir, 'd1-persist');

  // Test applying local Wrangler D1 migrations twice cleanly.
  await runWrangler([
    'd1',
    'migrations',
    'apply',
    'takumaru-dev-content',
    '--local',
    '--force',
    '--persist-to',
    persistDir,
  ]);
  await runWrangler([
    'd1',
    'migrations',
    'apply',
    'takumaru-dev-content',
    '--local',
    '--force',
    '--persist-to',
    persistDir,
  ]);
  const localDb = new DatabaseSync(findPersistedD1Sqlite(persistDir));
  try {
    seedSyntheticContent(localDb);
  } finally {
    localDb.close();
  }

  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  const spyBundlePath = join(tempDir, 'worker-spy.cjs');
  const plainBundlePath = join(tempDir, 'worker-plain.cjs');

  await Promise.all([
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: spyBundlePath,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
      plugins: [
        {
          name: 'pipeline-spies',
          setup(build) {
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]html\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                'export function sanitizeRichHtml(rawHtml: string | null | undefined): string {',
                'export function sanitizeRichHtml(rawHtml: string | null | undefined): string {\n  globalThis.__pipelineSpy?.sanitize.push(rawHtml);'
              ),
              loader: 'ts',
            }));
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]highlight\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                'export async function highlightRichHtmlCodeBlocks(safeHtml: string): Promise<string> {',
                'export async function highlightRichHtmlCodeBlocks(safeHtml: string): Promise<string> {\n  globalThis.__pipelineSpy?.highlightRich.push(safeHtml);'
              ),
              loader: 'ts',
            }));
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]render-content\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                'export async function renderContent({',
                'export async function renderContent(opts) {\n  globalThis.__pipelineSpy?.renderContent.push(opts.format);\n  const {'
              ).replace(
                '}: RenderContentOptions): Promise<RenderedContent> {',
                '} = opts;'
              ),
              loader: 'ts',
            }));
          },
        },
      ],
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: plainBundlePath,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
    }),
  ]);

  spyWorkerApp = require(spyBundlePath).default;
  plainWorkerApp = require(plainBundlePath).default;
  cliMod = await import(pathToFileURL(contentCliPath).href);
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('local backfill is idempotent, preserves custom edits and timestamps, and normal migrated reads skip rendering/Shiki/sanitation with exact parity', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const customTimestamp = '2026-10-01 12:34:56';
  const customBody = '<p>Custom edit preserved during backfill.</p><h2>Custom section</h2><p>Details.</p>';

  {
    const db = new DatabaseSync(sqlitePath);
    db.prepare(
      "UPDATE works SET body_html = ?, updated_at = ? WHERE slug = 'fixture-work-alpha'"
    ).run(customBody, customTimestamp);
    db.close();
  }

  // Snapshot fallback SSR outputs before backfill for exact parity comparison.
  const preBackfillResponses = new Map();
  {
    const db = new DatabaseSync(sqlitePath);
    const d1 = wrapSqliteAsD1(db);
    for (const path of [
      '/',
      '/ja',
      '/works',
      '/ja/works',
      '/notes',
      '/ja/notes',
      '/notes/topics/fixture-topic',
      '/search-index.json',
      '/sitemap.xml',
      '/works/fixture-work-alpha',
      '/works/vue-swipe-modal',
      '/ja/works/vue-swipe-modal',
      '/works/rlse-ts',
      '/ja/works/auto-story-generator',
      '/notes/fixture-note-alpha',
      '/ja/notes/fixture-note-alpha',
      '/notes/fixture-note-alpha',
    ]) {
      const res = await plainWorkerApp.fetch(new Request(`https://takumaru.dev${path}`), { DB: d1 });
      assert.equal(res.status, 200);
      preBackfillResponses.set(path, await res.text());
    }
    db.close();
  }

  // First backfill run.
  const firstRun = await runContentCli([
    'backfill',
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  const firstSummary = JSON.parse(firstRun.stdout);
  assert.equal(firstSummary.ok, true);
  assert.equal(firstSummary.updated, 22);
  assert.equal(firstSummary.skipped, 0);

  // Verify custom edit and updated_at were preserved, and Work outline IDs were stored.
  {
    const db = new DatabaseSync(sqlitePath);
    const fixtureWorkAlpha = db
      .prepare('SELECT body_html, body_source, body_format, body_rendered_meta, updated_at FROM works WHERE slug = ?')
      .get('fixture-work-alpha');
    assert.equal(fixtureWorkAlpha.body_html, customBody);
    assert.equal(fixtureWorkAlpha.body_source, customBody);
    assert.equal(fixtureWorkAlpha.body_format, 'html');
    assert.equal(fixtureWorkAlpha.updated_at, customTimestamp);
    const fixtureWorkAlphaMeta = JSON.parse(fixtureWorkAlpha.body_rendered_meta);
    assert.equal(fixtureWorkAlphaMeta.hasBody, true);

    const swipeWork = db
      .prepare('SELECT body_rendered_meta, body_rendered_meta_ja FROM works WHERE slug = ?')
      .get('vue-swipe-modal');
    const enMeta = JSON.parse(swipeWork.body_rendered_meta);
    const jaMeta = JSON.parse(swipeWork.body_rendered_meta_ja);
    assert.deepEqual(enMeta.beforeIds, ['section-live-demo', 'section-minimal-vue-example']);
    assert.deepEqual(jaMeta.beforeIds, ['section-ライブデモ', 'section-最小限の-vue-実装例']);
    db.close();
  }

  // Second backfill run must be a strict no-op.
  const secondRun = await runContentCli([
    'backfill',
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  const secondSummary = JSON.parse(secondRun.stdout);
  assert.equal(secondSummary.ok, true);
  assert.equal(secondSummary.updated, 0);
  assert.equal(secondSummary.skipped, 22);

  // Normal migrated reads across all routes must skip renderContent, highlightRichHtmlCodeBlocks, and sanitizeRichHtml,
  // while matching pre-backfill SSR output byte-for-byte.
  {
    const db = new DatabaseSync(sqlitePath);
    const d1 = wrapSqliteAsD1(db);
    globalThis.__pipelineSpy = { sanitize: [], highlightRich: [], renderContent: [] };
    try {
      for (const [path, expectedBody] of preBackfillResponses.entries()) {
        const res = await spyWorkerApp.fetch(new Request(`https://takumaru.dev${path}`), { DB: d1 });
        assert.equal(res.status, 200);
        const actualBody = await res.text();
        assert.equal(actualBody, expectedBody, `Migrated fast-path parity mismatch on ${path}`);
      }
      assert.deepEqual(globalThis.__pipelineSpy.sanitize, []);
      assert.deepEqual(globalThis.__pipelineSpy.highlightRich, []);
      assert.deepEqual(globalThis.__pipelineSpy.renderContent, []);
    } finally {
      delete globalThis.__pipelineSpy;
      db.close();
    }
  }
});

test('save CLI supports editing existing Work/Note EN/JA in Markdown and HTML with XSS filtering, safe SQL encoding, concurrency guard, and D1 chunking', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const exportedPath = join(tempDir, 'exported-note.html');

  // 1. Export existing published EN note.
  const getRes = await runContentCli([
    'get',
    '--type',
    'note',
    '--slug',
    'fixture-note-alpha',
    '--locale',
    'en',
    '--out',
    exportedPath,
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  const exportedInfo = JSON.parse(getRes.stdout);
  assert.equal(exportedInfo.ok, true);
  assert.equal(exportedInfo.format, 'html');
  assert.ok(readFileSync(exportedPath, 'utf8').includes('Synthetic note body for local tests.'));

  // 2. Save Markdown with embedded HTML, headings, Shiki code block, and XSS payloads.
  const mdPath = join(tempDir, 'edited-note.md');
  const mdSource = [
    '## Gradient structure',
    '',
    'Edited in Markdown with **safe emphasis** and <del>legacy note</del>.',
    '',
    '<script>alert("xss")</script>',
    '<img src="https://example.com/ok.png" onerror="alert(1)" alt="Diagram">',
    '',
    '[bad](javascript:alert(1)) and [external](https://example.com/ref)',
    '',
    '<h3>Inline HTML subheading</h3>',
    '',
    '```ts',
    'const ratio: number = 2;',
    '```',
  ].join('\n');
  writeFileSync(mdPath, mdSource, 'utf8');

  const saveMdRes = await runContentCli([
    'save',
    '--type',
    'note',
    '--slug',
    'fixture-note-alpha',
    '--locale',
    'en',
    '--format',
    'markdown',
    '--file',
    mdPath,
    '--expected-revision',
    String(exportedInfo.contentRevision),
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  const saveMdInfo = JSON.parse(saveMdRes.stdout);
  assert.equal(saveMdInfo.ok, true);
  assert.equal(saveMdInfo.unchanged, false);
  assert.equal(saveMdInfo.contentRevision, exportedInfo.contentRevision + 1);
  assert.equal(saveMdInfo.sectionCount, 2);

  // Concurrency guard: reusing stale expected-revision must fail.
  await assert.rejects(
    () =>
      runContentCli([
        'save',
        '--type',
        'note',
        '--slug',
        'fixture-note-alpha',
        '--locale',
        'en',
        '--format',
        'markdown',
        '--file',
        mdPath,
        '--expected-revision',
        String(exportedInfo.contentRevision),
        '--local',
        '--persist-to',
        persistDir,
        '--json',
      ]),
    /Concurrency conflict/
  );

  // XSS-only payload must be rejected before touching D1.
  const xssOnlyPath = join(tempDir, 'xss-only.md');
  writeFileSync(xssOnlyPath, '<script>alert(1)</script><style>body{}</style>', 'utf8');
  await assert.rejects(
    () =>
      runContentCli([
        'save',
        '--type',
        'note',
        '--slug',
        'fixture-note-alpha',
        '--locale',
        'en',
        '--format',
        'markdown',
        '--file',
        xssOnlyPath,
        '--local',
        '--persist-to',
        persistDir,
        '--json',
      ]),
    /sanitized body is empty/
  );

  // Backfill after saving Markdown must be a no-op and must not overwrite Markdown source.
  const afterMdBackfill = await runContentCli([
    'backfill',
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  assert.equal(JSON.parse(afterMdBackfill.stdout).updated, 0);

  // 3. Save HTML with SQL-hostile characters to Japanese Work (`vue-swipe-modal` ja) to test encoding + Work outline IDs.
  const workGet = await runContentCli([
    'get',
    '--type',
    'work',
    '--slug',
    'vue-swipe-modal',
    '--locale',
    'ja',
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  const workInfo = JSON.parse(workGet.stdout);
  const hostileHtmlPath = join(tempDir, 'work-ja.html');
  const hostileHtml = `<p>SQL テスト: 'single' "double" ; -- /* */ \\slash \${tmpl}</p><h3>実装メモ</h3><pre><code class="language-ts">const s: string = "ok";</code></pre>`;
  writeFileSync(hostileHtmlPath, hostileHtml, 'utf8');

  const saveWorkJa = await runContentCli([
    'save',
    '--type',
    'work',
    '--slug',
    'vue-swipe-modal',
    '--locale',
    'ja',
    '--format',
    'html',
    '--file',
    hostileHtmlPath,
    '--expected-revision',
    String(workInfo.contentRevision),
    '--expected-updated-at',
    workInfo.updatedAt,
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  assert.equal(JSON.parse(saveWorkJa.stdout).ok, true);

  // Verify SSR fast-path for both saved Note (Markdown) and saved Work JA (HTML) with zero runtime sanitization/Shiki.
  {
    const db = new DatabaseSync(sqlitePath);
    const d1 = wrapSqliteAsD1(db);
    globalThis.__pipelineSpy = { sanitize: [], highlightRich: [], renderContent: [] };
    try {
      const noteRes = await spyWorkerApp.fetch(
        new Request('https://takumaru.dev/notes/fixture-note-alpha'),
        { DB: d1 }
      );
      assert.equal(noteRes.status, 200);
      const noteHtml = await noteRes.text();
      assert.doesNotMatch(noteHtml, /<script>alert\("xss"\)<\/script>|onerror=|javascript:/);
      assert.match(noteHtml, /<h2 id="section-gradient-structure" tabindex="-1">Gradient structure<\/h2>/);
      assert.match(noteHtml, /<h3 id="section-inline-html-subheading" tabindex="-1">Inline HTML subheading<\/h3>/);
      assert.match(noteHtml, /data-lang="typescript"/);
      assert.match(noteHtml, /<a href="https:\/\/example\.com\/ref" target="_blank" rel="noopener noreferrer">external<\/a>/);

      const workJaRes = await spyWorkerApp.fetch(
        new Request('https://takumaru.dev/ja/works/vue-swipe-modal'),
        { DB: d1 }
      );
      assert.equal(workJaRes.status, 200);
      const workJaHtml = await workJaRes.text();
      assert.ok(workJaHtml.includes(`'single' &quot;double&quot; ; -- /* */ \\slash \${tmpl}`) || workJaHtml.includes(`'single' "double" ; -- /* */ \\slash \${tmpl}`));
      assert.match(workJaHtml, /id="section-実装メモ"/);
      assert.match(workJaHtml, /id="section-ライブデモ"/);
      assert.match(workJaHtml, /data-lang="typescript"/);

      assert.deepEqual(globalThis.__pipelineSpy.sanitize, []);
      assert.deepEqual(globalThis.__pipelineSpy.highlightRich, []);
      assert.deepEqual(globalThis.__pipelineSpy.renderContent, []);

      // Verify no public write endpoints exist.
      const postRes = await spyWorkerApp.fetch(
        new Request('https://takumaru.dev/notes/fixture-note-alpha', { method: 'POST' }),
        { DB: d1 }
      );
      assert.equal(postRes.status, 404);
    } finally {
      delete globalThis.__pipelineSpy;
      db.close();
    }
  }

  // 4. Verify SQL chunking path (> 95 KB rendered HTML) works end-to-end against local D1.
  const hugeMdPath = join(tempDir, 'huge-note.md');
  const codeBlock = ['```ts', ...Array.from({ length: 40 }, (_, i) => `const value_${i}: number = ${i};`), '```'].join('\n');
  const hugeMd = ['## Huge Shiki Section', '', ...Array.from({ length: 14 }, () => codeBlock)].join('\n\n');
  writeFileSync(hugeMdPath, hugeMd, 'utf8');

  const hugeSaveRes = await runContentCli([
    'save',
    '--type',
    'note',
    '--slug',
    'fixture-note-beta',
    '--locale',
    'en',
    '--format',
    'markdown',
    '--file',
    hugeMdPath,
    '--local',
    '--persist-to',
    persistDir,
    '--json',
  ]);
  const hugeInfo = JSON.parse(hugeSaveRes.stdout);
  assert.equal(hugeInfo.ok, true);
  assert.ok(hugeInfo.renderedBytes > 95_000, `Expected >95KB rendered HTML, got ${hugeInfo.renderedBytes}`);

  {
    const db = new DatabaseSync(sqlitePath);
    const d1 = wrapSqliteAsD1(db);
    globalThis.__pipelineSpy = { sanitize: [], highlightRich: [], renderContent: [] };
    try {
      const hugeRes = await spyWorkerApp.fetch(
        new Request('https://takumaru.dev/notes/fixture-note-beta'),
        { DB: d1 }
      );
      assert.equal(hugeRes.status, 200);
      const hugeHtml = await hugeRes.text();
      assert.match(hugeHtml.replace(/<[^>]+>/g, ''), /const value_39: number = 39;/);
      assert.deepEqual(globalThis.__pipelineSpy.renderContent, []);
    } finally {
      delete globalThis.__pipelineSpy;
      db.close();
    }
  }

  // Verify chunking helper preserves emoji surrogate pairs and SQL quotes cleanly.
  const emojiText = `'hello' 🎉 ${'a'.repeat(40)} 'world'`;
  const chunks = cliMod.chunkStringBySqlBytes(emojiText, 24);
  assert.equal(chunks.join(''), emojiText);
  for (const c of chunks) {
    assert.ok(Buffer.byteLength(cliMod.encodeSqlString(c), 'utf8') <= 24);
  }
});

test('stale or missing stored render safely falls back to renderContent on Worker reads', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const db = new DatabaseSync(sqlitePath);
  try {
    const d1 = wrapSqliteAsD1(db);

    // Case 1: missing render (NULL body_rendered_html) on Markdown note.
    db.prepare(
      "UPDATE notes SET body_rendered_html = NULL WHERE slug = 'fixture-note-alpha'"
    ).run();

    globalThis.__pipelineSpy = { sanitize: [], highlightRich: [], renderContent: [] };
    const missingRes = await spyWorkerApp.fetch(
      new Request('https://takumaru.dev/notes/fixture-note-alpha'),
      { DB: d1 }
    );
    assert.equal(missingRes.status, 200);
    const missingHtml = await missingRes.text();
    assert.match(missingHtml, /id="section-gradient-structure"/);
    assert.equal(globalThis.__pipelineSpy.renderContent.length, 1);
    assert.equal(globalThis.__pipelineSpy.renderContent[0], 'markdown');

    // Case 2: out-of-band SQL edit to body_html on HTML-backed work triggers stale detection.
    db.prepare(
      "UPDATE works SET body_html = '<p>Out-of-band SQL fix.</p><h2>Updated section</h2><p>Body.</p>' WHERE slug = 'fixture-work-alpha'"
    ).run();

    globalThis.__pipelineSpy = { sanitize: [], highlightRich: [], renderContent: [] };
    const staleRes = await spyWorkerApp.fetch(
      new Request('https://takumaru.dev/works/fixture-work-alpha'),
      { DB: d1 }
    );
    assert.equal(staleRes.status, 200);
    const staleHtml = await staleRes.text();
    assert.match(staleHtml, /Out-of-band SQL fix\./);
    assert.match(staleHtml, /Updated section/);
    assert.equal(globalThis.__pipelineSpy.renderContent.length, 1);
    assert.equal(globalThis.__pipelineSpy.renderContent[0], 'html');
  } finally {
    delete globalThis.__pipelineSpy;
    db.close();
  }
});
