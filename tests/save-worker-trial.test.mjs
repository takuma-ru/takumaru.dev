import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wranglerBin = resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');

const MIGRATION_FILES = [
  '0001_create_content_tables.sql',
  '0002_seed_initial_content.sql',
  '0003_add_work_thumbnails.sql',
  '0004_add_takumaru_dev_work.sql',
  '0005_seo_enrichment_and_ja_localization.sql',
  '0006_fix_work_note_links.sql',
  '0007_add_android_view_transition_note.sql',
  '0008_note_topics.sql',
  '0009_add_six_engineering_notes.sql',
  '0010_add_rendered_content.sql',
];

function createMigratedDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of MIGRATION_FILES) {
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
let trialWorker;
let prodSpyWorker;
let renderContentMod;
let runnerMod;
let cleanupMod;

const VALID_TOKEN = 'trial-secret-token-0123456789abcdef';

function validEnv(db) {
  return {
    DB: db,
    TRIAL_SAVE_TOKEN: VALID_TOKEN,
    TRIAL_MODE: 'scratch',
    TRIAL_DB_NAME: 'takumaru-dev-save-trial-db-unit',
  };
}

before(async () => {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-save-worker-trial-test-'));

  await Promise.all([
    esbuild.build({
      entryPoints: [
        resolve(rootDir, 'src/trial/save-worker.ts'),
        resolve(rootDir, 'src/lib/render-content.ts'),
      ],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      outdir: tempDir,
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: join(tempDir, 'prod-spy.cjs'),
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
      plugins: [
        {
          name: 'render-content-spy',
          setup(build) {
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]render-content\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                'export async function renderContent({',
                'export async function renderContent(opts) {\n  globalThis.__trialRenderSpy?.push(opts.format);\n  const {'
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
  ]);

  trialWorker = require(join(tempDir, 'trial/save-worker.js')).default;
  renderContentMod = require(join(tempDir, 'lib/render-content.js'));
  prodSpyWorker = require(join(tempDir, 'prod-spy.cjs')).default;
  runnerMod = await import(pathToFileURL(resolve(rootDir, 'scripts/trial-save-runner.mjs')).href);
  cleanupMod = await import(pathToFileURL(resolve(rootDir, 'scripts/trial-save-cleanup.mjs')).href);
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('trial save Worker fails closed on missing/short/wrong auth and non-scratch D1 bindings', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);

  try {
    // Missing or too-short secret -> 503
    for (const badToken of [undefined, '', 'short-token']) {
      const res = await trialWorker.fetch(
        new Request('https://trial.example.workers.dev/health'),
        { ...validEnv(d1), TRIAL_SAVE_TOKEN: badToken }
      );
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('cache-control'), 'no-store');
    }

    // Missing / malformed / wrong Bearer token -> 401
    for (const authHeader of [null, 'Basic abc', 'Bearer wrong-token-0123456789']) {
      const headers = authHeader ? { Authorization: authHeader } : {};
      const res = await trialWorker.fetch(
        new Request('https://trial.example.workers.dev/save', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'note', slug: 'banner-reload-flash', format: 'markdown', source: 'hi' }),
        }),
        validEnv(d1)
      );
      assert.equal(res.status, 401);
      const bodyText = await res.text();
      assert.ok(!bodyText.includes(VALID_TOKEN));
    }

    // Non-scratch mode or production DB name -> 503
    for (const badEnv of [
      { ...validEnv(d1), TRIAL_MODE: 'production' },
      { ...validEnv(d1), TRIAL_DB_NAME: 'takumaru-dev-content' },
      { ...validEnv(d1), TRIAL_DB_NAME: 'other-db' },
      { ...validEnv(d1), DB: undefined },
    ]) {
      const res = await trialWorker.fetch(
        new Request('https://trial.example.workers.dev/health', {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        }),
        badEnv
      );
      assert.equal(res.status, 503);
    }

    const okHealth = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/health', {
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      }),
      validEnv(d1)
    );
    assert.equal(okHealth.status, 200);
    const healthJson = await okHealth.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.dbName, 'takumaru-dev-save-trial-db-unit');
  } finally {
    sqliteDb.close();
  }
});

test('trial save Worker matches renderContent/content-cli semantics, enforces revision guard, and roundtrips cleanly with SSR fast-path', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  try {
    const mdSource = [
      '## Architecture',
      '',
      'Markdown with **bold**, <del>inline HTML</del>, and [docs](https://example.com/docs).',
      '',
      '<script>alert(1)</script>',
      '<img src="https://example.com/fig.png" onerror="alert(2)" alt="Fig">',
      '',
      '[bad](javascript:alert(1))',
      '',
      '<h3>Details</h3>',
      '',
      '```ts',
      'const uncachedProbe: string = "trial-unit-unique-001";',
      '```',
    ].join('\n');

    const saveRes = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/trial/unit-md/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: mdSource,
          expectedRevision: 1,
        }),
      }),
      env
    );
    assert.equal(saveRes.status, 200);
    const saveJson = await saveRes.json();
    assert.equal(saveJson.ok, true);
    assert.equal(saveJson.unchanged, false);
    assert.equal(saveJson.contentRevision, 2);

    // Compare metadata directly against renderContent + buildRenderedBodyMeta.
    const expectedRender = await renderContentMod.renderContent({
      source: mdSource,
      format: 'markdown',
    });
    const expectedMeta = renderContentMod.buildRenderedBodyMeta(
      expectedRender,
      { source: mdSource, format: 'markdown' },
      expectedRender.safeHtml
    );
    assert.deepEqual(saveJson.meta, expectedMeta);

    // Saving identical content without force is a no-op (unchanged=true, revision stays 2).
    const noopRes = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: mdSource,
          expectedRevision: 2,
        }),
      }),
      env
    );
    assert.equal(noopRes.status, 200);
    const noopJson = await noopRes.json();
    assert.equal(noopJson.unchanged, true);
    assert.equal(noopJson.contentRevision, 2);

    // Stale expectedRevision -> 409 conflict.
    const conflictRes = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: mdSource,
          expectedRevision: 1,
        }),
      }),
      env
    );
    assert.equal(conflictRes.status, 409);

    // Stale expectedUpdatedAt -> 409 conflict.
    const conflictTsRes = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: mdSource,
          expectedUpdatedAt: '1999-01-01 00:00:00',
        }),
      }),
      env
    );
    assert.equal(conflictTsRes.status, 409);

    // XSS-only body -> 422.
    const xssRes = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: '<script>alert(1)</script><style>body{}</style>',
        }),
      }),
      env
    );
    assert.equal(xssRes.status, 422);

    // Japanese Work HTML with SQL-hostile text and Work outline labels.
    const workJaHtml = `<p>'single' "double" ; -- /* */ \\slash \${tmpl}</p><h3>実装メモ</h3><pre><code class="language-ts">const modalCode: string = "ja-work-001";</code></pre>`;
    const saveWorkRes = await trialWorker.fetch(
      new Request('https://trial.example.workers.dev/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VALID_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'work',
          slug: 'vue-swipe-modal',
          locale: 'ja',
          format: 'html',
          source: workJaHtml,
          expectedRevision: 1,
        }),
      }),
      env
    );
    assert.equal(saveWorkRes.status, 200);
    const saveWorkJson = await saveWorkRes.json();
    assert.deepEqual(saveWorkJson.beforeIds, ['section-ライブデモ', 'section-最小限の-vue-実装例']);
    assert.ok(saveWorkJson.meta.sections.some((s) => s.id === 'section-実装メモ'));

    // Production SSR read uses pre-rendered D1 columns with zero runtime renderContent invocations.
    globalThis.__trialRenderSpy = [];
    const ssrNote = await prodSpyWorker.fetch(
      new Request('https://takumaru.dev/notes/banner-reload-flash'),
      { DB: d1 }
    );
    assert.equal(ssrNote.status, 200);
    const ssrNoteHtml = await ssrNote.text();
    assert.doesNotMatch(ssrNoteHtml, /<script>alert\(1\)<\/script>|onerror=|javascript:/);
    assert.match(ssrNoteHtml, /id="section-architecture"/);
    assert.match(ssrNoteHtml, /data-lang="typescript"/);
    assert.equal(globalThis.__trialRenderSpy.length, 0);
  } finally {
    delete globalThis.__trialRenderSpy;
    sqliteDb.close();
  }
});

test('trial-save-runner executes full probe suite against local HTTP Worker server and records separate first/warm timings', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const url = `http://127.0.0.1${req.url ?? '/'}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
    }
    const workerReq = new Request(url, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const workerRes = await trialWorker.fetch(workerReq, env);
    res.writeHead(workerRes.status, Object.fromEntries(workerRes.headers.entries()));
    res.end(Buffer.from(await workerRes.arrayBuffer()));
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const secretsPath = join(tempDir, 'runner-secrets.json');
  const summaryPath = join(tempDir, 'runner-summary.json');
  writeFileSync(secretsPath, JSON.stringify({ TRIAL_SAVE_TOKEN: VALID_TOKEN }), 'utf8');

  try {
    await runnerMod.main([
      '--base-url',
      baseUrl,
      '--worker-name',
      'takumaru-dev-save-trial-unit',
      '--db-name',
      'takumaru-dev-save-trial-db-unit',
      '--token-file',
      secretsPath,
      '--summary-out',
      summaryPath,
      '--skip-telemetry',
    ]);

    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    assert.equal(summary.ok, true);
    assert.equal(summary.cpuLimitErrorCount, 0);
    assert.equal(summary.cases.length, 10);
    assert.equal(summary.cases[0].phase, 'first');
    assert.equal(summary.cases[1].phase, 'warm');
    assert.ok(summary.cases.every((c) => typeof c.httpDurationMs === 'number' && c.httpDurationMs >= 0));
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
    sqliteDb.close();
  }
});

test('telemetry scoping, CPU-limit detection, cleanup guardrails, and workflow isolation constraints hold', () => {
  assert.equal(
    runnerMod.classifyCpuLimitError({
      status: 503,
      contentType: 'text/html',
      bodyText: '<html>Cloudflare Error 1102: Worker exceeded CPU time limit.</html>',
    }),
    true
  );
  assert.equal(
    runnerMod.classifyCpuLimitError({
      status: 401,
      contentType: 'application/json',
      bodyText: '{"ok":false}',
    }),
    false
  );

  const matched = runnerMod.summarizeScopedTelemetryEvents(
    [
      {
        $metadata: { service: 'takumaru-dev', outcome: 'ok' },
        $workers: { cpuTimeMs: 99, event: { request: { path: '/trial/01-md-first/save' } } },
      },
      {
        $metadata: { service: 'takumaru-dev-save-trial-42-1', outcome: 'ok' },
        $workers: { cpuTimeMs: 0, wallTimeMs: 12, event: { request: { path: '/trial/01-md-first/save' }, response: { status: 200 }, rayId: 'abc123' } },
      },
      {
        '$metadata.service': 'takumaru-dev-save-trial-42-1',
        '$metadata.outcome': 'exceededCpu',
        '$workers.cpuTimeMs': 11,
        '$workers.event.request.url': 'https://x.workers.dev/trial/03-md-warm-multi-shiki/save',
        '$workers.event.response.status': 503,
      },
    ],
    {
      workerName: 'takumaru-dev-save-trial-42-1',
      allowedPaths: new Set(['/trial/01-md-first/save', '/trial/03-md-warm-multi-shiki/save']),
      rayIds: new Set(['abc123']),
    }
  );
  assert.equal(matched.length, 2);
  assert.equal(matched[0].cpuTimeMs, 0);
  assert.equal(matched[1].outcome, 'exceededCpu');
  assert.equal(matched[1].cpuTimeMs, 11);

  assert.throws(() => cleanupMod.assertSafeTrialResourceNames({ workerName: 'takumaru-dev' }));
  assert.throws(() => cleanupMod.assertSafeTrialResourceNames({ dbName: 'takumaru-dev-content' }));
  assert.throws(() => cleanupMod.assertSafeTrialResourceNames({ dbName: 'c5ec1d7e-225d-409d-82d3-2767c4f15f39' }));
  cleanupMod.assertSafeTrialResourceNames({
    workerName: 'takumaru-dev-save-trial-123-1',
    dbName: 'takumaru-dev-save-trial-db-123-1',
  });

  const workflow = readFileSync(resolve(rootDir, '.github/workflows/save-worker-trial.yml'), 'utf8');
  assert.match(workflow, /branches:\s*\n\s*-\s*experiment\/save-worker-cpu/);
  assert.doesNotMatch(workflow, /-\s*main\b/);
  assert.match(workflow, /if:\s*always\(\)/);
  assert.match(workflow, /takumaru-dev-save-trial-51230649714-1/);
  assert.match(workflow, /trial\/seed-scratch-fixture\.sql/);
  assert.match(workflow, /--skip-tail/);
  assert.doesNotMatch(workflow, /wrangler\s+d1\s+(?:migrations\s+apply|execute|delete|info)\s+[^\n]*takumaru-dev-content/);
  assert.doesNotMatch(workflow, /database_name:\s*["']takumaru-dev-content["']/);
  assert.doesNotMatch(workflow, /database_id:\s*["']c5ec1d7e-225d-409d-82d3-2767c4f15f39["']/);

  const trialConfig = readFileSync(resolve(rootDir, 'trial/wrangler.trial.jsonc'), 'utf8');
  assert.doesNotMatch(trialConfig, /c5ec1d7e-225d-409d-82d3-2767c4f15f39/);
  assert.doesNotMatch(trialConfig, /takumaru-dev-content/);
  assert.match(trialConfig, /"head_sampling_rate":\s*1/);
});

test('real Wrangler fresh D1 migrations + scratch fixture + runner pass end-to-end', async () => {
  const persistDir = join(tempDir, 'real-d1-persist');
  const trialConfigPath = resolve(rootDir, 'trial/wrangler.trial.jsonc');
  const fixturePath = resolve(rootDir, 'trial/seed-scratch-fixture.sql');

  await execFileAsync(
    process.execPath,
    [
      wranglerBin,
      'd1',
      'migrations',
      'apply',
      'takumaru-dev-save-trial-scratch',
      '--config',
      trialConfigPath,
      '--local',
      '--force',
      '--persist-to',
      persistDir,
    ],
    { cwd: rootDir, maxBuffer: 16 * 1024 * 1024 }
  );

  await execFileAsync(
    process.execPath,
    [
      wranglerBin,
      'd1',
      'execute',
      'takumaru-dev-save-trial-scratch',
      '--config',
      trialConfigPath,
      '--local',
      '--yes',
      '--persist-to',
      persistDir,
      '--file',
      fixturePath,
    ],
    { cwd: rootDir, maxBuffer: 16 * 1024 * 1024 }
  );

  const d1Dir = join(persistDir, 'v3/d1/miniflare-D1DatabaseObject');
  const sqliteFile = readdirSync(d1Dir).find((name) => name.endsWith('.sqlite'));
  assert.ok(sqliteFile, 'Expected persisted Wrangler D1 SQLite file');

  const sqliteDb = new DatabaseSync(join(d1Dir, sqliteFile));
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
    }
    const workerReq = new Request(`http://127.0.0.1${req.url ?? '/'}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const workerRes = await trialWorker.fetch(workerReq, env);
    res.writeHead(workerRes.status, Object.fromEntries(workerRes.headers.entries()));
    res.end(Buffer.from(await workerRes.arrayBuffer()));
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const secretsPath = join(tempDir, 'real-d1-secrets.json');
  const summaryPath = join(tempDir, 'real-d1-summary.json');
  writeFileSync(secretsPath, JSON.stringify({ TRIAL_SAVE_TOKEN: VALID_TOKEN }), 'utf8');

  try {
    await runnerMod.main([
      '--base-url',
      baseUrl,
      '--worker-name',
      'takumaru-dev-save-trial-real-d1',
      '--db-name',
      'takumaru-dev-save-trial-db-real-d1',
      '--token-file',
      secretsPath,
      '--summary-out',
      summaryPath,
      '--skip-telemetry',
      '--skip-tail',
    ]);
    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    assert.equal(summary.ok, true);
    assert.equal(summary.cases.length, 10);
    assert.equal(summary.telemetry.tail.reason, 'skipped_by_flag');
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
    sqliteDb.close();
  }
});

test('runner emits summary and records CPU-limit errors even when a probe fails, and cleanup verifies REST Worker absence', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  const server = createServer(async (req, res) => {
    const urlPath = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (urlPath === '/trial/03-md-warm-multi-shiki/save') {
      res.writeHead(503, { 'content-type': 'text/html', 'cf-ray': 'ray1102cpu-NRT' });
      res.end('<html>Cloudflare Error 1102: Worker exceeded CPU time limit.</html>');
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
    }
    const workerReq = new Request(`http://127.0.0.1${req.url ?? '/'}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const workerRes = await trialWorker.fetch(workerReq, env);
    res.writeHead(workerRes.status, Object.fromEntries(workerRes.headers.entries()));
    res.end(Buffer.from(await workerRes.arrayBuffer()));
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const secretsPath = join(tempDir, 'cpu-limit-secrets.json');
  const summaryPath = join(tempDir, 'cpu-limit-summary.json');
  writeFileSync(secretsPath, JSON.stringify({ TRIAL_SAVE_TOKEN: VALID_TOKEN }), 'utf8');

  try {
    await runnerMod.main([
      '--base-url',
      baseUrl,
      '--worker-name',
      'takumaru-dev-save-trial-cpu-limit',
      '--db-name',
      'takumaru-dev-save-trial-db-cpu-limit',
      '--token-file',
      secretsPath,
      '--summary-out',
      summaryPath,
      '--skip-telemetry',
      '--skip-tail',
    ]);
    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    assert.equal(summary.cpuLimitErrorCount, 1);
    const c3 = summary.cases.find((c) => c.id === '03-md-warm-multi-shiki');
    assert.equal(c3.cpuLimitError, true);
    assert.equal(c3.status, 503);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
    sqliteDb.close();
  }

  // Verify scoped REST Worker delete + verified 404 absence and token scrubbing.
  let scriptPresent = true;
  const cfMockServer = createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/client/v4/accounts/acct-1/workers/scripts/takumaru-dev-save-trial-51230649714-1') {
      if (req.method === 'DELETE') {
        if (!scriptPresent) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ success: false, errors: [{ code: 10007, message: 'workers.api.error.script_not_found' }] }));
          return;
        }
        scriptPresent = false;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ success: true, result: null }));
        return;
      }
      if (req.method === 'GET') {
        if (!scriptPresent) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ success: false, errors: [{ code: 10007, message: 'workers.api.error.script_not_found' }] }));
          return;
        }
        res.writeHead(200, { 'content-type': 'application/javascript' });
        res.end('export default {};');
        return;
      }
    }
    res.writeHead(403, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ success: false, errors: [{ code: 9109, message: 'Unauthorized Bearer secret-should-scrub' }] }));
  });

  await new Promise((resolveListen) => cfMockServer.listen(0, '127.0.0.1', resolveListen));
  const cfApiBase = `http://127.0.0.1:${cfMockServer.address().port}/client/v4`;
  try {
    const firstDelete = await cleanupMod.deleteAndVerifyWorkerScript({
      accountId: 'acct-1',
      apiToken: 'mock-cf-token',
      workerName: 'takumaru-dev-save-trial-51230649714-1',
      apiBaseUrl: cfApiBase,
      verifyDelayMs: 10,
    });
    assert.equal(firstDelete.ok, true);
    assert.equal(firstDelete.alreadyAbsent, false);
    assert.equal(firstDelete.verifiedAbsent, true);

    const secondDelete = await cleanupMod.deleteAndVerifyWorkerScript({
      accountId: 'acct-1',
      apiToken: 'mock-cf-token',
      workerName: 'takumaru-dev-save-trial-51230649714-1',
      apiBaseUrl: cfApiBase,
      verifyDelayMs: 10,
    });
    assert.equal(secondDelete.ok, true);
    assert.equal(secondDelete.alreadyAbsent, true);
    assert.equal(secondDelete.verifiedAbsent, true);

    const scrubRes = cleanupMod.scrubErrorText('Authorization: Bearer super-secret-token CLOUDFLARE_API_TOKEN=abc123');
    assert.doesNotMatch(scrubRes, /super-secret-token|abc123/);
  } finally {
    await new Promise((resolveClose) => cfMockServer.close(resolveClose));
  }
});
