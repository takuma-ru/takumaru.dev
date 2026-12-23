import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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

const TEAM_DOMAIN = 'https://team-unit.cloudflareaccess.com';
const JWKS_URL = `${TEAM_DOMAIN}/cdn-cgi/access/certs`;
const FAIL_JWKS_TEAM_DOMAIN = 'https://jwks-fail.cloudflareaccess.com';
const FAIL_JWKS_URL = `${FAIL_JWKS_TEAM_DOMAIN}/cdn-cgi/access/certs`;
const TEST_AUD = 'test-access-audience-tag-0123456789abcdef0123456789abcdef';
const OWNER_EMAIL = 'owner@example.test';
const OTHER_EMAIL = 'other@example.test';
const SCRATCH_DB_NAME = 'takumaru-dev-save-trial-db-unit';

function createMigratedDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of MIGRATION_FILES) {
    db.exec(readFileSync(resolve(rootDir, 'migrations', name), 'utf8'));
  }
  db.exec(readFileSync(resolve(rootDir, 'trial/seed-scratch-fixture.sql'), 'utf8'));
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

function validEnv(db) {
  return {
    DB: db,
    TRIAL_MODE: 'scratch',
    TRIAL_DB_NAME: SCRATCH_DB_NAME,
    ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
    ACCESS_AUD: TEST_AUD,
    ACCESS_ALLOWED_EMAIL: OWNER_EMAIL,
  };
}

let tempDir;
let trialWorker;
let renderContentMod;
let trustedPrivateKey;
let untrustedPrivateKey;
let trustedJwksPayload;
let originalFetch;

async function signAccessJwt({
  privateKey = trustedPrivateKey,
  kid = 'access-key-1',
  alg = 'RS256',
  iss = TEAM_DOMAIN,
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
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-save-access-test-'));

  await esbuild.build({
    entryPoints: [
      resolve(rootDir, 'src/trial/save-worker.ts'),
      resolve(rootDir, 'src/lib/render-content.ts'),
    ],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    outdir: tempDir,
  });

  trialWorker = require(join(tempDir, 'trial/save-worker.js')).default;
  renderContentMod = require(join(tempDir, 'lib/render-content.js'));

  const [trustedPair, untrustedPair] = await Promise.all([
    generateKeyPair('RS256'),
    generateKeyPair('RS256'),
  ]);
  trustedPrivateKey = trustedPair.privateKey;
  untrustedPrivateKey = untrustedPair.privateKey;
  const publicJwk = await exportJWK(trustedPair.publicKey);
  trustedJwksPayload = {
    keys: [
      {
        ...publicJwk,
        kid: 'access-key-1',
        use: 'sig',
        alg: 'RS256',
      },
    ],
  };

  originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === JWKS_URL) {
      return new Response(JSON.stringify(trustedJwksPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === FAIL_JWKS_URL) {
      return new Response('upstream unavailable', { status: 500 });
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

test('staging config and probe workflow keep production isolated and free of secrets or writes', () => {
  const trialConfig = JSON.parse(readFileSync(resolve(rootDir, 'trial/wrangler.trial.jsonc'), 'utf8'));
  assert.equal(trialConfig.workers_dev, false);
  assert.equal(trialConfig.preview_urls, false);
  assert.equal(trialConfig.vars.TRIAL_MODE, 'scratch');
  assert.ok(trialConfig.vars.TRIAL_DB_NAME.startsWith('takumaru-dev-save-trial-'));
  assert.notEqual(trialConfig.vars.TRIAL_DB_NAME, 'takumaru-dev-content');
  assert.equal(trialConfig.d1_databases[0].database_name, 'takumaru-dev-save-trial-scratch');
  assert.notEqual(trialConfig.d1_databases[0].database_id, 'c5ec1d7e-225d-409d-82d3-2767c4f15f39');
  assert.equal(trialConfig.vars.ACCESS_TEAM_DOMAIN, undefined);
  assert.equal(trialConfig.vars.ACCESS_AUD, undefined);
  assert.equal(trialConfig.vars.ACCESS_ALLOWED_EMAIL, undefined);

  const workerSrc = readFileSync(resolve(rootDir, 'src/trial/save-worker.ts'), 'utf8');
  assert.ok(!workerSrc.includes('@gmail.com'));
  assert.ok(!workerSrc.includes('@takumaru.dev'));
  assert.ok(!workerSrc.includes('TRIAL_SAVE_TOKEN'));

  const workflowText = readFileSync(resolve(rootDir, '.github/workflows/save-access-check.yml'), 'utf8');
  assert.match(workflowText, /branches:\s*\n\s*-\s*experiment\/save-access-check/);
  assert.ok(!workflowText.includes("method: 'POST'") && !workflowText.includes("method: 'PUT'") && !workflowText.includes("method: 'DELETE'") && !workflowText.includes("method: 'PATCH'"));
  assert.match(workflowText, /google_idp_enabled/);
  assert.match(workflowText, /google_workspace_idp_enabled/);
  assert.match(workflowText, /otp_enabled/);
  assert.match(workflowText, /team_present/);
  assert.match(workflowText, /admin_takumaru_dev_collision/);

  const usesLines = workflowText.match(/uses:\s*\S+/g) ?? [];
  assert.deepEqual(usesLines, ['uses: actions/checkout@v6', 'uses: actions/setup-node@v6']);
});

test('staging save Worker fails closed on missing or invalid Access and scratch configuration', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const validToken = await signAccessJwt();

  try {
    const invalidConfigs = [
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: undefined },
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: '' },
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: 'http://team-unit.cloudflareaccess.com' },
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: 'https://team-unit.cloudflareaccess.com/evil' },
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: 'https://team-unit.cloudflareaccess.com?x=1' },
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: 'https://user:pass@team-unit.cloudflareaccess.com' },
      { ...validEnv(d1), ACCESS_AUD: undefined },
      { ...validEnv(d1), ACCESS_AUD: '   ' },
      { ...validEnv(d1), ACCESS_AUD: 'aud with space' },
      { ...validEnv(d1), ACCESS_ALLOWED_EMAIL: undefined },
      { ...validEnv(d1), ACCESS_ALLOWED_EMAIL: '' },
      { ...validEnv(d1), ACCESS_ALLOWED_EMAIL: 'not-an-email' },
      { ...validEnv(d1), ACCESS_ALLOWED_EMAIL: `${OWNER_EMAIL},${OTHER_EMAIL}` },
      { ...validEnv(d1), ACCESS_ALLOWED_EMAIL: `${OWNER_EMAIL};${OTHER_EMAIL}` },
      { ...validEnv(d1), TRIAL_MODE: 'production' },
      { ...validEnv(d1), TRIAL_DB_NAME: 'takumaru-dev-content' },
      { ...validEnv(d1), TRIAL_DB_NAME: 'other-db' },
      { ...validEnv(d1), DB: undefined },
    ];

    for (const badEnv of invalidConfigs) {
      const res = await trialWorker.fetch(
        new Request('https://admin.example.test/health', {
          headers: { 'Cf-Access-Jwt-Assertion': validToken },
        }),
        badEnv
      );
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const text = await res.text();
      assert.ok(!text.includes(OWNER_EMAIL));
      assert.ok(!text.includes(OTHER_EMAIL));
    }

    // JWKS endpoint failure -> fail closed 503
    const jwksFailToken = await signAccessJwt({ iss: FAIL_JWKS_TEAM_DOMAIN });
    const jwksFailRes = await trialWorker.fetch(
      new Request('https://admin.example.test/health', {
        headers: { 'Cf-Access-Jwt-Assertion': jwksFailToken },
      }),
      { ...validEnv(d1), ACCESS_TEAM_DOMAIN: FAIL_JWKS_TEAM_DOMAIN }
    );
    assert.equal(jwksFailRes.status, 503);
  } finally {
    sqliteDb.close();
  }
});

test('staging save Worker rejects missing assertion, Bearer fallback, invalid/expired JWTs, and non-owner email', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  const logs = [];
  const origLog = console.log;
  const origError = console.error;
  const origWarn = console.warn;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => logs.push(args.join(' '));
  console.warn = (...args) => logs.push(args.join(' '));

  try {
    const validToken = await signAccessJwt();

    // Missing assertion and Bearer fallback must both fail with 401
    for (const headers of [
      {},
      { Authorization: `Bearer ${validToken}` },
      { Authorization: 'Bearer some-long-legacy-bearer-token-0123456789' },
      { 'Cf-Access-Jwt-Assertion': '' },
      { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' },
    ]) {
      const res = await trialWorker.fetch(
        new Request('https://admin.example.test/health', { headers }),
        env
      );
      assert.equal(res.status, 401);
    }

    // Symmetric HS256 confusion attempt -> 401
    const hsToken = await new SignJWT({ email: OWNER_EMAIL })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(TEAM_DOMAIN)
      .setAudience(TEST_AUD)
      .setExpirationTime(Math.floor(Date.now() / 1000) + 300)
      .sign(new TextEncoder().encode('shared-secret-key-0123456789abcdef'));

    const rejectedJwtPromises = [
      signAccessJwt({ privateKey: untrustedPrivateKey }),
      signAccessJwt({ iss: 'https://other-team.cloudflareaccess.com' }),
      signAccessJwt({ aud: 'wrong-audience-tag' }),
      signAccessJwt({ expOffsetSec: -1 }),
      signAccessJwt({ nbfOffsetSec: 60 }),
      signAccessJwt({ omitExp: true }),
      signAccessJwt({ omitEmail: true }),
      signAccessJwt({ email: `${OWNER_EMAIL},${OTHER_EMAIL}` }),
    ];

    for (const badJwt of [hsToken, ...(await Promise.all(rejectedJwtPromises))]) {
      const res = await trialWorker.fetch(
        new Request('https://admin.example.test/save', {
          method: 'POST',
          headers: {
            'Cf-Access-Jwt-Assertion': badJwt,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'note',
            slug: 'banner-reload-flash',
            format: 'markdown',
            source: 'blocked',
          }),
        }),
        env
      );
      assert.equal(res.status, 401);
      const bodyText = await res.text();
      assert.ok(!bodyText.includes(OWNER_EMAIL));
      assert.ok(!bodyText.includes(TEST_AUD));
    }

    // Valid Cloudflare Access JWT for another user -> 403 Forbidden
    const otherUserJwt = await signAccessJwt({ email: OTHER_EMAIL });
    const forbiddenRes = await trialWorker.fetch(
      new Request('https://admin.example.test/health', {
        headers: { 'Cf-Access-Jwt-Assertion': otherUserJwt },
      }),
      env
    );
    assert.equal(forbiddenRes.status, 403);
    const forbiddenText = await forbiddenRes.text();
    assert.ok(!forbiddenText.includes(OWNER_EMAIL));
    assert.ok(!forbiddenText.includes(OTHER_EMAIL));

    assert.equal(logs.join('\n').includes(OWNER_EMAIL), false);
    assert.equal(logs.join('\n').includes(OTHER_EMAIL), false);
  } finally {
    console.log = origLog;
    console.error = origError;
    console.warn = origWarn;
    sqliteDb.close();
  }
});

test('authenticated owner Cf-Access-Jwt-Assertion runs real save, read, and conflict checks on scratch D1', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = validEnv(d1);

  try {
    // String aud + mixed-case email claim should authenticate cleanly
    const ownerJwt = await signAccessJwt({
      aud: TEST_AUD,
      email: 'Owner@Example.Test',
    });

    const healthRes = await trialWorker.fetch(
      new Request('https://admin.example.test/health', {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.mode, 'scratch');
    assert.equal(healthJson.dbName, SCRATCH_DB_NAME);

    // Trailing slash in ACCESS_TEAM_DOMAIN normalizes to exact issuer origin
    const trailingSlashRes = await trialWorker.fetch(
      new Request('https://admin.example.test/health', {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      { ...env, ACCESS_TEAM_DOMAIN: `${TEAM_DOMAIN}/` }
    );
    assert.equal(trailingSlashRes.status, 200);

    const mdSource = [
      '## Staging Access Save',
      '',
      'Markdown with **bold** and <script>alert(1)</script> removed.',
      '',
      '```ts',
      'const verifiedAccessSave = true;',
      '```',
    ].join('\n');

    const saveRes = await trialWorker.fetch(
      new Request('https://admin.example.test/save', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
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

    const expectedRender = await renderContentMod.renderContent({
      source: mdSource,
      format: 'markdown',
      beforeLabels: [],
      afterLabels: [],
    });
    const readRes = await trialWorker.fetch(
      new Request('https://admin.example.test/read?type=note&slug=banner-reload-flash&locale=en', {
        headers: { 'Cf-Access-Jwt-Assertion': ownerJwt },
      }),
      env
    );
    assert.equal(readRes.status, 200);
    const readJson = await readRes.json();
    assert.equal(readJson.ok, true);
    assert.equal(readJson.raw.contentRevision, 2);
    assert.equal(readJson.raw.bodyRenderedHtml, expectedRender.html);
    assert.ok(!readJson.raw.bodyHtml.includes('<script>'));

    // Stale expectedRevision -> 409
    const conflictRes = await trialWorker.fetch(
      new Request('https://admin.example.test/save', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: 'stale edit',
          expectedRevision: 1,
        }),
      }),
      env
    );
    assert.equal(conflictRes.status, 409);

    // Empty sanitized body -> 422
    const emptyBodyRes = await trialWorker.fetch(
      new Request('https://admin.example.test/save', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': ownerJwt,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'html',
          source: '<script>alert(1)</script>',
        }),
      }),
      env
    );
    assert.equal(emptyBodyRes.status, 422);
  } finally {
    sqliteDb.close();
  }
});

test('wrangler dry-run bundles staging Worker without production DB binding', async () => {
  const { stdout, stderr } = await execFileAsync(
    process.execPath,
    [resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js'), 'deploy', '--config', 'trial/wrangler.trial.jsonc', '--dry-run'],
    { cwd: rootDir, maxBuffer: 16 * 1024 * 1024 }
  );
  const output = `${stdout}\n${stderr}`;
  assert.match(output, /takumaru-dev-save-trial/);
  assert.ok(!output.includes('takumaru-dev-content'));
});
