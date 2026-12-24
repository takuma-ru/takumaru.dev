import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const contentCliPath = resolve(rootDir, 'scripts/content-cli.mjs');
const wranglerBin = resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');

const PRODUCTION_ORIGIN = 'https://takumaru.dev';
const ACCESS_ISSUER = 'https://takumaru-dev-pages.cloudflareaccess.com';
const ACCESS_JWKS_URL = `${ACCESS_ISSUER}/cdn-cgi/access/certs`;
const TEST_AUD = 'unit-test-access-audience-0123456789abcdef';
const OWNER_EMAIL = 'owner@example.test';
const OTHER_EMAIL = 'other@example.test';

function findPersistedD1Sqlite(persistDir) {
  const d1Dir = join(persistDir, 'v3/d1/miniflare-D1DatabaseObject');
  for (const name of readdirSync(d1Dir)) {
    if (name.endsWith('.sqlite')) {
      return join(d1Dir, name);
    }
  }
  throw new Error(`No D1 SQLite file found under ${d1Dir}`);
}

function wrapSqliteAsD1(sqliteDb, options = {}) {
  function stmt(sql, args = []) {
    return {
      bind(...b) {
        return stmt(sql, b);
      },
      async all() {
        options.onQuery?.(sql, args);
        return { results: sqliteDb.prepare(sql).all(...args) };
      },
      async first() {
        options.onQuery?.(sql, args);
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

function validEnv(db) {
  return {
    DB: db,
    ACCESS_AUD: TEST_AUD,
    ACCESS_ALLOWED_EMAIL: OWNER_EMAIL,
  };
}

function assertPrivateNoStoreAndNoCors(res) {
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  for (const headerName of res.headers.keys()) {
    assert.ok(
      !headerName.toLowerCase().startsWith('access-control-'),
      `Unexpected CORS header ${headerName}`
    );
  }
}

let tempDir;
let persistDir;
let workerApp;
let spyWorkerApp;
let jwksFailWorkerApp;
let renderFailWorkerApp;
let renderContentMod;
let rsaTrustedPrivateKey;
let esTrustedPrivateKey;
let untrustedPrivateKey;
let trustedJwksPayload;
let jwksMode = 'ok';
let originalFetch;

async function signAccessJwt({
  privateKey = rsaTrustedPrivateKey,
  kid = 'rsa-key-1',
  alg = 'RS256',
  iss = ACCESS_ISSUER,
  aud = [TEST_AUD],
  email = OWNER_EMAIL,
  expOffsetSec = 300,
  nbfOffsetSec,
  omitExp = false,
  omitEmail = false,
} = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const claims = {};
  if (!omitEmail && email !== undefined) {
    claims.email = email;
  }
  const builder = new SignJWT(claims).setProtectedHeader({ alg, kid }).setIssuedAt(nowSec);
  if (iss !== undefined) {
    builder.setIssuer(iss);
  }
  if (aud !== undefined) {
    builder.setAudience(aud);
  }
  if (!omitExp) {
    builder.setExpirationTime(nowSec + expOffsetSec);
  }
  if (nbfOffsetSec !== undefined) {
    builder.setNotBefore(nowSec + nbfOffsetSec);
  }
  return builder.sign(privateKey);
}

before(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-production-save-test-'));
  persistDir = join(tempDir, 'd1-persist');

  await execFileAsync(
    process.execPath,
    [wranglerBin, 'd1', 'migrations', 'apply', 'takumaru-dev-content', '--local', '--force', '--persist-to', persistDir],
    { cwd: rootDir, maxBuffer: 16 * 1024 * 1024 }
  );
  await execFileAsync(
    process.execPath,
    [contentCliPath, 'backfill', '--local', '--persist-to', persistDir, '--json'],
    { cwd: rootDir, maxBuffer: 16 * 1024 * 1024 }
  );

  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);

  const plainOut = join(tempDir, 'worker-plain.cjs');
  const spyOut = join(tempDir, 'worker-spy.cjs');
  const jwksFailOut = join(tempDir, 'worker-jwks-fail.cjs');
  const renderFailOut = join(tempDir, 'worker-render-fail.cjs');
  const renderModOut = join(tempDir, 'render-content.cjs');

  await Promise.all([
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: plainOut,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: spyOut,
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
                'export function sanitizeRichHtml(rawHtml: string | null | undefined): string {\n  globalThis.__prodSaveSpy?.sanitize.push(rawHtml);'
              ),
              loader: 'ts',
            }));
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]highlight\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                'export async function highlightRichHtmlCodeBlocks(safeHtml: string): Promise<string> {',
                'export async function highlightRichHtmlCodeBlocks(safeHtml: string): Promise<string> {\n  globalThis.__prodSaveSpy?.highlightRich.push(safeHtml);'
              ),
              loader: 'ts',
            }));
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]render-content\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                'export async function renderContent({',
                'export async function renderContent(opts) {\n  globalThis.__prodSaveSpy?.renderContent.push(opts.format);\n  const {'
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
      outfile: jwksFailOut,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: renderFailOut,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
      plugins: [
        {
          name: 'render-failure-injector',
          setup(build) {
            build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]render-content\.ts$/ }, (args) => ({
              contents: readFileSync(args.path, 'utf8').replace(
                '}: RenderContentOptions): Promise<RenderedContent> {',
                '}: RenderContentOptions): Promise<RenderedContent> {\n  if (source.includes("__TRIGGER_RENDER_ERROR__")) { throw new Error("SENSITIVE_INTERNAL_RENDER_FAILURE_TOKEN"); }'
              ),
              loader: 'ts',
            }));
          },
        },
      ],
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/lib/render-content.ts')],
      outfile: renderModOut,
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
    }),
  ]);

  workerApp = require(plainOut).default;
  spyWorkerApp = require(spyOut).default;
  jwksFailWorkerApp = require(jwksFailOut).default;
  renderFailWorkerApp = require(renderFailOut).default;
  renderContentMod = require(renderModOut);

  const [rsaPair, esPair, untrustedPair] = await Promise.all([
    generateKeyPair('RS256'),
    generateKeyPair('ES256'),
    generateKeyPair('RS256'),
  ]);
  rsaTrustedPrivateKey = rsaPair.privateKey;
  esTrustedPrivateKey = esPair.privateKey;
  untrustedPrivateKey = untrustedPair.privateKey;

  const [rsaJwk, esJwk] = await Promise.all([
    exportJWK(rsaPair.publicKey),
    exportJWK(esPair.publicKey),
  ]);
  trustedJwksPayload = {
    keys: [
      { ...rsaJwk, kid: 'rsa-key-1', use: 'sig', alg: 'RS256' },
      { ...esJwk, kid: 'es-key-1', use: 'sig', alg: 'ES256' },
    ],
  };

  originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === ACCESS_JWKS_URL) {
      if (jwksMode === 'error') {
        return new Response('upstream failure', { status: 500 });
      }
      return new Response(JSON.stringify(trustedJwksPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return originalFetch(input, init);
  };
});

after(() => {
  if (originalFetch) {
    globalThis.fetch = originalFetch;
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('deploy workflow, wrangler config, and docs follow secret-file and privacy rules', () => {
  const wranglerConfig = JSON.parse(readFileSync(resolve(rootDir, 'wrangler.jsonc'), 'utf8'));
  assert.equal(wranglerConfig.workers_dev, false);
  assert.equal(wranglerConfig.preview_urls, false);
  assert.equal(wranglerConfig.vars, undefined);

  const workflow = readFileSync(resolve(rootDir, '.github/workflows/deploy.yml'), 'utf8');
  const verifyIdx = workflow.indexOf('- name: Verify required secrets');
  const migrateIdx = workflow.indexOf('- name: Apply D1 migrations');
  const deployIdx = workflow.indexOf('- name: Deploy Worker');
  assert.ok(verifyIdx > 0 && migrateIdx > verifyIdx && deployIdx > migrateIdx);

  assert.match(workflow, /secrets\.ACCESS_AUD/);
  assert.match(workflow, /secrets\.ACCESS_ALLOWED_EMAIL/);
  assert.match(workflow, /umask 077/);
  assert.match(workflow, /chmod 600/);
  assert.match(workflow, /trap 'rm -rf "\$\{SECRETS_DIR\}"' EXIT/);
  assert.match(workflow, /wrangler deploy --secrets-file "\$\{SECRETS_FILE\}"/);
  assert.ok(!/echo.*\$\{\{\s*secrets\./.test(workflow));
  assert.ok(!/console\.log.*process\.env\.ACCESS_/.test(workflow));

  const adminSrc = readFileSync(resolve(rootDir, 'src/lib/admin-save.ts'), 'utf8');
  const docSrc = readFileSync(resolve(rootDir, 'docs/production-save-api.md'), 'utf8');
  for (const content of [workflow, adminSrc, docSrc]) {
    assert.ok(!content.includes('@gmail.com'));
    assert.ok(!content.includes('TRIAL_MODE'));
    assert.ok(!content.includes('TRIAL_SAVE_TOKEN'));
  }
  assert.match(docSrc, /fetch\(/);
  assert.match(docSrc, /\/api\/admin\//);
});

test('missing or invalid Access/DB configuration fails closed with 503 before touching DB', async () => {
  const token = await signAccessJwt();
  let dbQueried = false;
  const spyDb = {
    prepare() {
      dbQueried = true;
      throw new Error('DB should not be queried when config is invalid');
    },
  };

  const invalidEnvs = [
    { DB: spyDb, ACCESS_AUD: undefined, ACCESS_ALLOWED_EMAIL: OWNER_EMAIL },
    { DB: spyDb, ACCESS_AUD: '   ', ACCESS_ALLOWED_EMAIL: OWNER_EMAIL },
    { DB: spyDb, ACCESS_AUD: 'aud with space', ACCESS_ALLOWED_EMAIL: OWNER_EMAIL },
    { DB: spyDb, ACCESS_AUD: TEST_AUD, ACCESS_ALLOWED_EMAIL: undefined },
    { DB: spyDb, ACCESS_AUD: TEST_AUD, ACCESS_ALLOWED_EMAIL: '' },
    { DB: spyDb, ACCESS_AUD: TEST_AUD, ACCESS_ALLOWED_EMAIL: 'not-an-email' },
    { DB: spyDb, ACCESS_AUD: TEST_AUD, ACCESS_ALLOWED_EMAIL: `${OWNER_EMAIL},${OTHER_EMAIL}` },
    { DB: spyDb, ACCESS_AUD: TEST_AUD, ACCESS_ALLOWED_EMAIL: `${OWNER_EMAIL};${OTHER_EMAIL}` },
    { DB: undefined, ACCESS_AUD: TEST_AUD, ACCESS_ALLOWED_EMAIL: OWNER_EMAIL },
  ];

  for (const badEnv of invalidEnvs) {
    const res = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': token },
      }),
      badEnv
    );
    assert.equal(res.status, 503);
    assertPrivateNoStoreAndNoCors(res);
    const body = await res.text();
    assert.ok(!body.includes(OWNER_EMAIL));
    assert.ok(!body.includes(TEST_AUD));
  }
  assert.equal(dbQueried, false);

  // JWKS endpoint failure also fails closed with 503 before touching DB
  jwksMode = 'error';
  try {
    const res = await jwksFailWorkerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': token },
      }),
      validEnv(spyDb)
    );
    assert.equal(res.status, 503);
    assertPrivateNoStoreAndNoCors(res);
    assert.equal(dbQueried, false);
  } finally {
    jwksMode = 'ok';
  }
});

test('Access JWT validation rejects missing/Bearer/cookie/forged/wrong-issuer/wrong-aud/expired/other-user and accepts RS256 + ES256', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const sqliteDb = new DatabaseSync(sqlitePath);
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  const logs = [];
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.warn = (...args) => logs.push(args.join(' '));
  console.error = (...args) => logs.push(args.join(' '));

  try {
    const validRsaJwt = await signAccessJwt();

    for (const headers of [
      {},
      { Authorization: `Bearer ${validRsaJwt}` },
      { Cookie: `CF_Authorization=${validRsaJwt}` },
      { 'Cf-Access-Jwt-Assertion': '' },
      { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' },
      { 'Cf-Access-Jwt-Assertion': `${validRsaJwt} extra` },
    ]) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, { headers }),
        env
      );
      assert.equal(res.status, 401);
      assertPrivateNoStoreAndNoCors(res);
    }

    const hsToken = await new SignJWT({ email: OWNER_EMAIL })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(ACCESS_ISSUER)
      .setAudience(TEST_AUD)
      .setExpirationTime(Math.floor(Date.now() / 1000) + 300)
      .sign(new TextEncoder().encode('shared-secret-key-0123456789abcdef'));

    const badJwts = [
      hsToken,
      ...(await Promise.all([
        signAccessJwt({ privateKey: untrustedPrivateKey }),
        signAccessJwt({ iss: 'https://other-team.cloudflareaccess.com' }),
        signAccessJwt({ aud: 'wrong-aud' }),
        signAccessJwt({ expOffsetSec: -5 }),
        signAccessJwt({ nbfOffsetSec: 60 }),
        signAccessJwt({ omitExp: true }),
        signAccessJwt({ omitEmail: true }),
        signAccessJwt({ email: `${OWNER_EMAIL},${OTHER_EMAIL}` }),
      ])),
    ];

    for (const badJwt of badJwts) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
          method: 'PUT',
          headers: {
            Origin: PRODUCTION_ORIGIN,
            'Content-Type': 'application/json',
            'Cf-Access-Jwt-Assertion': badJwt,
          },
          body: JSON.stringify({ source: 'blocked', format: 'markdown', expectedRevision: 1 }),
        }),
        env
      );
      assert.equal(res.status, 401);
      assertPrivateNoStoreAndNoCors(res);
      const bodyText = await res.text();
      assert.ok(!bodyText.includes(OWNER_EMAIL));
      assert.ok(!bodyText.includes(TEST_AUD));
    }

    const otherUserJwt = await signAccessJwt({ email: OTHER_EMAIL });
    const forbiddenRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': otherUserJwt },
      }),
      env
    );
    assert.equal(forbiddenRes.status, 403);
    assertPrivateNoStoreAndNoCors(forbiddenRes);

    // ES256 signed token with mixed-case email and string aud succeeds
    const esOwnerJwt = await signAccessJwt({
      privateKey: esTrustedPrivateKey,
      kid: 'es-key-1',
      alg: 'ES256',
      aud: TEST_AUD,
      email: 'Owner@Example.Test',
    });
    const okRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': esOwnerJwt },
      }),
      env
    );
    assert.equal(okRes.status, 200);
    assertPrivateNoStoreAndNoCors(okRes);

    const combinedLogs = logs.join('\n');
    assert.equal(combinedLogs.includes(OWNER_EMAIL), false);
    assert.equal(combinedLogs.includes(OTHER_EMAIL), false);
    assert.equal(combinedLogs.includes(TEST_AUD), false);
  } finally {
    console.log = origLog;
    console.warn = origWarn;
    console.error = origError;
    sqliteDb.close();
  }
});

test('same-origin takumaru.dev, JSON PUT, no CORS, and absence of admin HTML or trial endpoints are enforced', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const sqliteDb = new DatabaseSync(sqlitePath);
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);
  const ownerJwt = await signAccessJwt();

  try {
    // Non-production host/scheme requests to /api/admin/* must fail with 403 (never 308 redirect)
    for (const url of [
      'http://takumaru.dev/api/admin/notes/banner-reload-flash?locale=en',
      'https://www.takumaru.dev/api/admin/notes/banner-reload-flash?locale=en',
      'https://takumaru-dev.workers.dev/api/admin/notes/banner-reload-flash?locale=en',
      'http://127.0.0.1:8787/api/admin/notes/banner-reload-flash?locale=en',
    ]) {
      const res = await workerApp.fetch(
        new Request(url, { headers: { 'Cf-Access-Jwt-Assertion': ownerJwt } }),
        env
      );
      assert.equal(res.status, 403, `Expected 403 for ${url}`);
      assertPrivateNoStoreAndNoCors(res);
    }

    // GET with bad Origin or cross-site Sec-Fetch-Site -> 403; GET with matching Origin -> 200
    for (const badHeaders of [
      { Origin: 'https://evil.example' },
      { Origin: 'http://takumaru.dev' },
      { Origin: 'https://www.takumaru.dev' },
      { Origin: 'null' },
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': 'same-site' },
    ]) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
          headers: { 'Cf-Access-Jwt-Assertion': ownerJwt, ...badHeaders },
        }),
        env
      );
      assert.equal(res.status, 403);
      assertPrivateNoStoreAndNoCors(res);
    }

    const getWithOrigin = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Sec-Fetch-Site': 'same-origin',
        },
      }),
      env
    );
    assert.equal(getWithOrigin.status, 200);
    assertPrivateNoStoreAndNoCors(getWithOrigin);

    // PUT requires exact Origin: https://takumaru.dev and Sec-Fetch-Site != cross-site
    const putMissingOrigin = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ source: 'hi', format: 'markdown', expectedRevision: 1 }),
      }),
      env
    );
    assert.equal(putMissingOrigin.status, 403);
    assertPrivateNoStoreAndNoCors(putMissingOrigin);

    const putWrongOrigin = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ source: 'hi', format: 'markdown', expectedRevision: 1 }),
      }),
      env
    );
    assert.equal(putWrongOrigin.status, 403);
    assertPrivateNoStoreAndNoCors(putWrongOrigin);

    // PUT requires application/json Content-Type
    for (const badContentType of ['text/plain', 'application/x-www-form-urlencoded', null]) {
      const headers = {
        'Cf-Access-Jwt-Assertion': ownerJwt,
        Origin: PRODUCTION_ORIGIN,
      };
      if (badContentType !== null) {
        headers['Content-Type'] = badContentType;
      }
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ source: 'hi', format: 'markdown', expectedRevision: 1 }),
        }),
        env
      );
      assert.equal(res.status, 415);
      assertPrivateNoStoreAndNoCors(res);
    }

    // Disallowed methods (OPTIONS, POST, DELETE, PATCH) -> 405 with zero CORS headers
    for (const method of ['OPTIONS', 'POST', 'DELETE', 'PATCH']) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
          method,
          headers: {
            'Cf-Access-Jwt-Assertion': ownerJwt,
            Origin: PRODUCTION_ORIGIN,
          },
        }),
        env
      );
      assert.equal(res.status, 405);
      assertPrivateNoStoreAndNoCors(res);
    }

    // Unknown /api/admin paths return JSON 404 (never HTML); no admin HTML or trial endpoints exist
    for (const adminPath of ['/api/admin', '/api/admin/unknown/slug', '/api/admin/notes/banner-reload-flash/']) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}${adminPath}`, {
          headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
        }),
        env
      );
      assert.equal(res.status, 404);
      assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
      assertPrivateNoStoreAndNoCors(res);
    }

    for (const absentPath of ['/admin', '/trial/case1/save', '/health', '/save', '/read']) {
      const res = await workerApp.fetch(new Request(`${PRODUCTION_ORIGIN}${absentPath}`), env);
      assert.equal(res.status, 404);
    }
  } finally {
    sqliteDb.close();
  }
});

test('seeded D1 write/read-back on frontend, XSS stripping, work outlines, no-op, CAS conflicts, and EN/JA isolation', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const sqliteDb = new DatabaseSync(sqlitePath);
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);
  const ownerJwt = await signAccessJwt();

  try {
    // 1. Existing localized bodies only: bodyless work or missing JA body must return 404
    const bodylessWorkGet = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/works/project-1?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(bodylessWorkGet.status, 404);

    const missingJaGet = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/one-image-two-windows?locale=ja`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(missingJaGet.status, 404);

    const missingJaPut = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/one-image-two-windows?locale=ja`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ source: '<p>New JA</p>', format: 'html', expectedRevision: 1 }),
      }),
      env
    );
    assert.equal(missingJaPut.status, 404);

    // Missing/invalid ?locale= -> 400
    const missingLocale = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(missingLocale.status, 400);

    // 2. GET canonical EN note source + revision
    const noteGet = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(noteGet.status, 200);
    const noteBefore = await noteGet.json();
    assert.equal(noteBefore.ok, true);
    assert.equal(noteBefore.type, 'notes');
    assert.equal(noteBefore.slug, 'banner-reload-flash');
    assert.equal(noteBefore.locale, 'en');
    assert.equal(noteBefore.format, 'html');
    assert.equal(typeof noteBefore.contentRevision, 'number');
    assert.ok(noteBefore.source.includes('563 px'));

    const beforeMetaRow = sqliteDb
      .prepare('SELECT title, title_ja, published, published_ja, body_html_ja FROM notes WHERE slug = ?')
      .get('banner-reload-flash');

    // 3. Reject missing expectedRevision, unsupported fields (title/published), and blank/XSS-only bodies
    for (const badBody of [
      { source: '## Missing rev', format: 'markdown' },
      { source: '## Zero rev', format: 'markdown', expectedRevision: 0 },
      { source: '## Float rev', format: 'markdown', expectedRevision: 1.5 },
      { source: '## Hacked title', format: 'markdown', expectedRevision: noteBefore.contentRevision, title: 'Pwned' },
      { source: '## Hacked pub', format: 'markdown', expectedRevision: noteBefore.contentRevision, published: 0 },
      { source: '## Hacked pub ja', format: 'markdown', expectedRevision: noteBefore.contentRevision, published_ja: 0 },
      { source: '## Force', format: 'markdown', expectedRevision: noteBefore.contentRevision, force: true },
    ]) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
          method: 'PUT',
          headers: {
            'Cf-Access-Jwt-Assertion': ownerJwt,
            Origin: PRODUCTION_ORIGIN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(badBody),
        }),
        env
      );
      assert.equal(res.status, 400);
    }

    for (const blankSource of ['', '   \n\t  ', '<p>   </p>', '<script>alert(1)</script><style>body{}</style>']) {
      const res = await workerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
          method: 'PUT',
          headers: {
            'Cf-Access-Jwt-Assertion': ownerJwt,
            Origin: PRODUCTION_ORIGIN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            source: blankSource,
            format: 'html',
            expectedRevision: noteBefore.contentRevision,
          }),
        }),
        env
      );
      assert.equal(res.status, 422);
    }

    // 4. PUT valid EN Markdown with XSS payload + Shiki TS block
    const updatedEnMd = [
      '## Production Save Heading',
      '',
      'Saved directly to **production D1** with <script>alert("xss")</script> stripped.',
      '',
      '### Detail Subheading',
      '',
      '<img src="https://example.com/diagram.png" onerror="alert(1)" alt="Diagram">',
      '',
      '[bad](javascript:alert(1)) [safe](https://example.com/docs)',
      '',
      '```ts',
      'const savedInProduction: boolean = true;',
      '```',
    ].join('\n');

    const putRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: updatedEnMd,
          format: 'markdown',
          expectedRevision: noteBefore.contentRevision,
          expectedUpdatedAt: noteBefore.updatedAt,
        }),
      }),
      env
    );
    assert.equal(putRes.status, 200);
    assertPrivateNoStoreAndNoCors(putRes);
    const putJson = await putRes.json();
    assert.equal(putJson.ok, true);
    assert.equal(putJson.unchanged, false);
    assert.equal(putJson.format, 'markdown');
    assert.equal(putJson.contentRevision, noteBefore.contentRevision + 1);
    assert.equal(putJson.sectionCount, 2);

    // 5. No-op PUT with identical source/format returns unchanged=true and does not bump revision
    const noopRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: updatedEnMd,
          format: 'markdown',
          expectedRevision: putJson.contentRevision,
          expectedUpdatedAt: putJson.updatedAt,
        }),
      }),
      env
    );
    assert.equal(noopRes.status, 200);
    const noopJson = await noopRes.json();
    assert.equal(noopJson.ok, true);
    assert.equal(noopJson.unchanged, true);
    assert.equal(noopJson.contentRevision, putJson.contentRevision);
    assert.equal(noopJson.updatedAt, putJson.updatedAt);

    // 6. Stale expectedRevision or expectedUpdatedAt -> 409 Conflict
    const staleRevRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: '## Stale',
          format: 'markdown',
          expectedRevision: noteBefore.contentRevision,
        }),
      }),
      env
    );
    assert.equal(staleRevRes.status, 409);
    const staleRevJson = await staleRevRes.json();
    assert.equal(staleRevJson.currentRevision, putJson.contentRevision);

    const staleTsRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/banner-reload-flash?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: '## Stale TS',
          format: 'markdown',
          expectedRevision: putJson.contentRevision,
          expectedUpdatedAt: '1999-01-01 00:00:00',
        }),
      }),
      env
    );
    assert.equal(staleTsRes.status, 409);

    // 7. Read back EN & JA frontend pages with spy verifying pre-rendered fast-path (no runtime Shiki/sanitize)
    globalThis.__prodSaveSpy = { sanitize: [], highlightRich: [], renderContent: [] };
    try {
      const frontendEnRes = await spyWorkerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/notes/banner-reload-flash`),
        { DB: d1 }
      );
      assert.equal(frontendEnRes.status, 200);
      const frontendEnHtml = await frontendEnRes.text();
      assert.match(frontendEnHtml, /id="section-production-save-heading"/);
      assert.match(frontendEnHtml, /<strong>production D1<\/strong>/);
      assert.match(frontendEnHtml, /data-lang="typescript"/);
      assert.match(frontendEnHtml, /<a href="https:\/\/example\.com\/docs" target="_blank" rel="noopener noreferrer">safe<\/a>/);
      assert.doesNotMatch(frontendEnHtml, /<script>alert\("xss"\)<\/script>|onerror=|javascript:/);

      const frontendJaRes = await spyWorkerApp.fetch(
        new Request(`${PRODUCTION_ORIGIN}/ja/notes/banner-reload-flash`),
        { DB: d1 }
      );
      assert.equal(frontendJaRes.status, 200);
      const frontendJaHtml = await frontendJaRes.text();
      assert.ok(frontendJaHtml.includes('バナー'));

      assert.deepEqual(globalThis.__prodSaveSpy.sanitize, []);
      assert.deepEqual(globalThis.__prodSaveSpy.highlightRich, []);
      assert.deepEqual(globalThis.__prodSaveSpy.renderContent, []);
    } finally {
      delete globalThis.__prodSaveSpy;
    }

    // Verify title, title_ja, published, published_ja, and JA body were never altered
    const afterMetaRow = sqliteDb
      .prepare('SELECT title, title_ja, published, published_ja, body_html_ja FROM notes WHERE slug = ?')
      .get('banner-reload-flash');
    assert.deepEqual(afterMetaRow, beforeMetaRow);

    // 8. Edit Japanese Work (vue-swipe-modal?locale=ja) and verify work-outline + frontend read-back
    const workJaGetRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/works/vue-swipe-modal?locale=ja`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(workJaGetRes.status, 200);
    const workJaBefore = await workJaGetRes.json();

    const updatedWorkJaMd = [
      '## 日本語アップデート',
      '',
      '本番 API から **Markdown** で更新しました。',
      '',
      '```ts',
      'const swipeOk: boolean = true;',
      '```',
    ].join('\n');

    const workJaPutRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/works/vue-swipe-modal?locale=ja`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: updatedWorkJaMd,
          format: 'markdown',
          expectedRevision: workJaBefore.contentRevision,
          expectedUpdatedAt: workJaBefore.updatedAt,
        }),
      }),
      env
    );
    assert.equal(workJaPutRes.status, 200);
    const workJaPutJson = await workJaPutRes.json();
    assert.deepEqual(workJaPutJson.beforeIds, ['section-ライブデモ', 'section-最小限の-vue-実装例']);

    const workJaFrontendRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/ja/works/vue-swipe-modal`),
      { DB: d1 }
    );
    assert.equal(workJaFrontendRes.status, 200);
    const workJaFrontendHtml = await workJaFrontendRes.text();
    assert.match(workJaFrontendHtml, /id="section-ライブデモ"/);
    assert.match(workJaFrontendHtml, /id="section-日本語アップデート"/);
    assert.match(workJaFrontendHtml, /data-lang="typescript"/);

    // 9. GET returns updated canonical markdown source and new revision
    const workJaAfterGetRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/works/vue-swipe-modal?locale=ja`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(workJaAfterGetRes.status, 200);
    const workJaAfter = await workJaAfterGetRes.json();
    assert.equal(workJaAfter.source, updatedWorkJaMd);
    assert.equal(workJaAfter.format, 'markdown');
    assert.equal(workJaAfter.contentRevision, workJaPutJson.contentRevision);
  } finally {
    sqliteDb.close();
  }
});

test('request size bound, D1 row budget bound, failed render, and raw exception safety never write or leak', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const sqliteDb = new DatabaseSync(sqlitePath);
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);
  const ownerJwt = await signAccessJwt();

  try {
    const getRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/font-transfer-unicode-range?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    const beforeNote = await getRes.json();

    // 1. Oversized request body (> 512 KiB) via streaming without Content-Length -> 413
    const hugeBody = JSON.stringify({
      source: 'x'.repeat(550 * 1024),
      format: 'markdown',
      expectedRevision: beforeNote.contentRevision,
    });
    const streamReq = new Request(
      `${PRODUCTION_ORIGIN}/api/admin/notes/font-transfer-unicode-range?locale=en`,
      {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(hugeBody));
            controller.close();
          },
        }),
        duplex: 'half',
      }
    );
    const oversizedRes = await workerApp.fetch(streamReq, env);
    assert.equal(oversizedRes.status, 413);
    assertPrivateNoStoreAndNoCors(oversizedRes);

    // 2. Oversized rendered D1 row (> 900,000 bytes) -> 413 and no write
    const codeBlock = [
      '```ts',
      ...Array.from({ length: 45 }, (_, i) => `const item_${i}: number = ${i};`),
      '```',
    ].join('\n');
    const largeMd = Array.from({ length: 120 }, () => codeBlock).join('\n\n');
    const rowBudgetRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/font-transfer-unicode-range?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: largeMd,
          format: 'markdown',
          expectedRevision: beforeNote.contentRevision,
        }),
      }),
      env
    );
    assert.equal(rowBudgetRes.status, 413);

    // 3. Render failure writes nothing and leaks zero raw exception details
    const renderFailRes = await renderFailWorkerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/font-transfer-unicode-range?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: '__TRIGGER_RENDER_ERROR__',
          format: 'markdown',
          expectedRevision: beforeNote.contentRevision,
        }),
      }),
      env
    );
    assert.equal(renderFailRes.status, 500);
    assertPrivateNoStoreAndNoCors(renderFailRes);
    const renderFailText = await renderFailRes.text();
    assert.ok(!renderFailText.includes('SENSITIVE_INTERNAL_RENDER_FAILURE_TOKEN'));

    // 4. D1 exception during query leaks zero raw exception details
    const throwingDb = {
      prepare() {
        return {
          bind() {
            return {
              async first() {
                throw new Error('SECRET_SQLITE_INTERNAL_DIAGNOSTIC');
              },
            };
          },
        };
      },
    };
    const dbErrRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/font-transfer-unicode-range?locale=en`, {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      validEnv(throwingDb)
    );
    assert.equal(dbErrRes.status, 500);
    assertPrivateNoStoreAndNoCors(dbErrRes);
    const dbErrText = await dbErrRes.text();
    assert.ok(!dbErrText.includes('SECRET_SQLITE_INTERNAL_DIAGNOSTIC'));

    // 5. Concurrent modification between SELECT and CAS UPDATE -> 409 and no overwrite
    let bumpedOnce = false;
    const racingDb = wrapSqliteAsD1(sqliteDb, {
      onQuery(sql) {
        if (!bumpedOnce && sql.startsWith('UPDATE notes')) {
          bumpedOnce = true;
          sqliteDb
            .prepare("UPDATE notes SET content_revision = content_revision + 1 WHERE slug = 'font-transfer-unicode-range'")
            .run();
        }
      },
    });
    const raceRes = await workerApp.fetch(
      new Request(`${PRODUCTION_ORIGIN}/api/admin/notes/font-transfer-unicode-range?locale=en`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          Origin: PRODUCTION_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: '## Lost Race',
          format: 'markdown',
          expectedRevision: beforeNote.contentRevision,
        }),
      }),
      validEnv(racingDb)
    );
    assert.equal(raceRes.status, 409);

    const rowCheck = sqliteDb
      .prepare('SELECT body_source FROM notes WHERE slug = ?')
      .get('font-transfer-unicode-range');
    assert.notEqual(rowCheck.body_source, '## Lost Race');
    assert.notEqual(rowCheck.body_source, '__TRIGGER_RENDER_ERROR__');
  } finally {
    sqliteDb.close();
  }
});

test('ordinary public routes work without Access headers and without running admin checks', async () => {
  const sqlitePath = findPersistedD1Sqlite(persistDir);
  const sqliteDb = new DatabaseSync(sqlitePath);
  const d1 = wrapSqliteAsD1(sqliteDb);

  try {
    for (const path of ['/', '/ja', '/works', '/ja/works', '/notes', '/ja/notes', '/robots.txt', '/sitemap.xml']) {
      const res = await workerApp.fetch(new Request(`${PRODUCTION_ORIGIN}${path}`), { DB: d1 });
      assert.equal(res.status, 200, `Expected 200 on ${path}`);
    }
  } finally {
    sqliteDb.close();
  }
});
