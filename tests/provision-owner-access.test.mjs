import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { EXPECTED_DESTINATIONS, provisionOwnerAccess } from '../scripts/provision-owner-access.mjs';

const execFileAsync = promisify(execFile);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ACCOUNT_ID = 'acct-secret-id-0123456789abcdef';
const API_TOKEN = 'cf-api-secret-token-0123456789abcdef';
const OWNER_EMAIL = 'owner@example.test';
const OTHER_EMAIL = 'other@example.test';
const GOOGLE_IDP_ID = '11111111-1111-4111-8111-111111111111';
const OTP_IDP_ID = '22222222-2222-4222-8222-222222222222';
const ZONE_ID = 'zone-secret-id-0123456789abcdef';
const APP_ID = 'app-secret-id-0123456789abcdef';
const POLICY_ID = 'policy-secret-id-0123456789abcdef';

function assertNoSensitiveLeaks(result) {
  const serialized = JSON.stringify(result);
  for (const sensitive of [
    ACCOUNT_ID,
    API_TOKEN,
    OWNER_EMAIL,
    OTHER_EMAIL,
    GOOGLE_IDP_ID,
    OTP_IDP_ID,
    ZONE_ID,
    APP_ID,
    POLICY_ID,
    'SECRET_MESSAGE_SHOULD_NOT_LEAK',
  ]) {
    assert.equal(serialized.includes(sensitive), false, `Output leaked sensitive value: ${sensitive}`);
  }
}

function makeMockFetch({
  orgDomain = 'takumaru-dev-pages.cloudflareaccess.com',
  zones = [{ id: ZONE_ID, name: 'takumaru.dev', status: 'active', account: { id: ACCOUNT_ID } }],
  idps = [
    { id: GOOGLE_IDP_ID, type: 'google', name: 'Google' },
    { id: OTP_IDP_ID, type: 'onetimepin', name: 'OTP' },
  ],
  apps = [],
  createdAppId = APP_ID,
  createResponse,
  readBackApp,
  readBackPolicies,
  omitInlinePoliciesOnReadBack = false,
} = {}) {
  const calls = [];
  let createdApp = null;

  async function fetchImpl(url, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const parsedUrl = new URL(url);
    const pathWithQuery = `${parsedUrl.pathname}${parsedUrl.search}`;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: parsedUrl.pathname, query: parsedUrl.search, body });

    const jsonRes = (payload, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (method === 'GET' && parsedUrl.pathname === `/client/v4/accounts/${ACCOUNT_ID}/access/organizations`) {
      return jsonRes({ success: true, result: { auth_domain: orgDomain, name: 'takumaru-dev-pages' } });
    }

    if (method === 'GET' && parsedUrl.pathname === '/client/v4/zones') {
      return jsonRes({ success: true, result: zones, result_info: { total_pages: 1 } });
    }

    if (method === 'GET' && parsedUrl.pathname === `/client/v4/accounts/${ACCOUNT_ID}/access/identity_providers`) {
      return jsonRes({ success: true, result: idps, result_info: { total_pages: 1 } });
    }

    if (method === 'GET' && parsedUrl.pathname === `/client/v4/accounts/${ACCOUNT_ID}/access/apps`) {
      const list = createdApp ? [...apps, createdApp] : apps;
      return jsonRes({ success: true, result: list, result_info: { total_pages: 1 } });
    }

    if (method === 'POST' && parsedUrl.pathname === `/client/v4/accounts/${ACCOUNT_ID}/access/apps`) {
      if (createResponse) {
        return jsonRes(createResponse.body, createResponse.status);
      }
      createdApp = {
        id: createdAppId,
        ...body,
        policies: (body.policies || []).map((p) => ({ id: POLICY_ID, ...p })),
      };
      return jsonRes({ success: true, result: createdApp }, 201);
    }

    if (method === 'GET' && parsedUrl.pathname.startsWith(`/client/v4/accounts/${ACCOUNT_ID}/access/apps/`) && !parsedUrl.pathname.endsWith('/policies')) {
      const appObj = readBackApp ?? createdApp ?? apps[0];
      if (omitInlinePoliciesOnReadBack && appObj) {
        const { policies: _omitted, ...rest } = appObj;
        return jsonRes({
          success: true,
          result: { ...rest, policies: [{ id: POLICY_ID, precedence: 1 }] },
        });
      }
      return jsonRes({ success: true, result: appObj });
    }

    if (method === 'GET' && parsedUrl.pathname.endsWith('/policies')) {
      const policies = readBackPolicies ?? createdApp?.policies ?? apps[0]?.policies ?? [];
      return jsonRes({ success: true, result: policies, result_info: { total_pages: 1 } });
    }

    throw new Error(`Unexpected mock request: ${method} ${pathWithQuery}`);
  }

  return { fetchImpl, calls };
}

function buildValidMatchingApp({
  email = OWNER_EMAIL,
  googleIdpId = GOOGLE_IDP_ID,
  destinations = EXPECTED_DESTINATIONS.map((d) => ({ ...d })),
  allowedIdps = [googleIdpId],
  sessionDuration = '24h',
  policies,
} = {}) {
  return {
    id: APP_ID,
    name: 'takumaru-dev-admin',
    domain: 'takumaru.dev/admin',
    type: 'self_hosted',
    destinations,
    allowed_idps: allowedIdps,
    auto_redirect_to_identity: true,
    session_duration: sessionDuration,
    policies:
      policies ?? [
        {
          id: POLICY_ID,
          name: 'Allow owner via Google',
          decision: 'allow',
          precedence: 1,
          include: [{ email: { email } }],
          exclude: [],
          require: [{ login_method: { id: googleIdpId } }],
        },
      ],
  };
}

test('workflow and script enforce branch guard, secrets guard, and no update/delete verbs', () => {
  const workflowText = readFileSync(resolve(rootDir, '.github/workflows/provision-owner-access.yml'), 'utf8');
  assert.match(workflowText, /branches:\s*\n\s*-\s*experiment\/provision-owner-access/);
  assert.match(workflowText, /secrets\.ACCESS_OWNER_EMAIL/);
  assert.match(workflowText, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(workflowText, /secrets\.CLOUDFLARE_API_TOKEN/);
  const usesLines = workflowText.match(/uses:\s*\S+/g) ?? [];
  assert.deepEqual(usesLines, ['uses: actions/checkout@v6', 'uses: actions/setup-node@v6']);

  const scriptText = readFileSync(resolve(rootDir, 'scripts/provision-owner-access.mjs'), 'utf8');
  assert.equal(/\b(PUT|PATCH|DELETE)\b/.test(scriptText), false);
  assert.equal(scriptText.includes('@gmail.com'), false);
  assert.equal(scriptText.includes('@takumaru.dev'), false);
});

test('fails closed on missing or invalid required secrets without calling Cloudflare API', async () => {
  const { fetchImpl, calls } = makeMockFetch();
  for (const badArgs of [
    { accountId: '', apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL },
    { accountId: ACCOUNT_ID, apiToken: '', ownerEmail: OWNER_EMAIL },
    { accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: '' },
    { accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: 'not-an-email' },
    { accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: `${OWNER_EMAIL},${OTHER_EMAIL}` },
  ]) {
    const res = await provisionOwnerAccess({ ...badArgs, fetchImpl });
    assert.equal(res.ok, false);
    assert.equal(res.action, 'blocked');
    assert.equal(res.stage, 'validate_env');
    assertNoSensitiveLeaks(res);
  }
  assert.equal(calls.length, 0);
});

test('fails closed on unexpected organization, missing zone, or non-unique Google IdP', async () => {
  // Wrong org domain
  {
    const { fetchImpl, calls } = makeMockFetch({ orgDomain: 'other-team.cloudflareaccess.com' });
    const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'unexpected_org_domain');
    assert.equal(calls.some((c) => c.method !== 'GET'), false);
    assertNoSensitiveLeaks(res);
  }

  // Missing zone
  {
    const { fetchImpl, calls } = makeMockFetch({ zones: [] });
    const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'zone_not_found_or_inactive');
    assert.equal(calls.some((c) => c.method !== 'GET'), false);
    assertNoSensitiveLeaks(res);
  }

  // Only google-apps or OTP IdPs (no type: 'google')
  {
    const { fetchImpl, calls } = makeMockFetch({
      idps: [
        { id: GOOGLE_IDP_ID, type: 'google-apps', name: 'Workspace' },
        { id: OTP_IDP_ID, type: 'onetimepin', name: 'OTP' },
      ],
    });
    const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'google_idp_missing');
    assert.equal(calls.some((c) => c.method !== 'GET'), false);
    assertNoSensitiveLeaks(res);
  }

  // Multiple type: 'google' IdPs
  {
    const { fetchImpl, calls } = makeMockFetch({
      idps: [
        { id: GOOGLE_IDP_ID, type: 'google', name: 'Google 1' },
        { id: '33333333-3333-4333-8333-333333333333', type: 'google', name: 'Google 2' },
      ],
    });
    const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'google_idp_not_unique');
    assert.equal(calls.some((c) => c.method !== 'GET'), false);
    assertNoSensitiveLeaks(res);
  }
});

test('stops without updating when unrelated or mismatched existing Access app is present', async () => {
  const conflictingApps = [
    // Unrelated app on another domain
    [{ id: APP_ID, name: 'other-app', domain: 'other.example.com', type: 'self_hosted' }],
    // Existing app on takumaru.dev/admin allowing OTP too
    [buildValidMatchingApp({ allowedIdps: [GOOGLE_IDP_ID, OTP_IDP_ID] })],
    // Existing app on takumaru.dev/admin with sibling wildcard /admin*
    [
      buildValidMatchingApp({
        destinations: [
          { type: 'public', uri: 'takumaru.dev/admin*' },
          { type: 'public', uri: 'takumaru.dev/api/admin*' },
        ],
      }),
    ],
    // Existing app with bypass policy
    [
      buildValidMatchingApp({
        policies: [
          {
            id: POLICY_ID,
            name: 'Bypass',
            decision: 'bypass',
            include: [{ everyone: {} }],
            exclude: [],
            require: [],
          },
        ],
      }),
    ],
    // Existing app with service token policy
    [
      buildValidMatchingApp({
        policies: [
          {
            id: POLICY_ID,
            name: 'Service Token',
            decision: 'non_identity',
            include: [{ any_valid_service_token: {} }],
            exclude: [],
            require: [],
          },
        ],
      }),
    ],
    // Existing app with 12h session duration instead of 24h
    [buildValidMatchingApp({ sessionDuration: '12h' })],
    // Existing app with wrong owner email
    [buildValidMatchingApp({ email: OTHER_EMAIL })],
  ];

  for (const apps of conflictingApps) {
    const { fetchImpl, calls } = makeMockFetch({ apps });
    const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });
    assert.equal(res.ok, false);
    assert.equal(res.action, 'blocked');
    assert.equal(calls.some((c) => c.method !== 'GET'), false);
    assertNoSensitiveLeaks(res);
  }
});

test('creates self_hosted Access app with exact destinations, Google-only policy, and verifies read-back', async () => {
  const { fetchImpl, calls } = makeMockFetch({ omitInlinePoliciesOnReadBack: true });
  const res = await provisionOwnerAccess({
    accountId: ACCOUNT_ID,
    apiToken: API_TOKEN,
    ownerEmail: 'Owner@Example.Test',
    fetchImpl,
  });

  assert.equal(res.ok, true);
  assert.equal(res.action, 'created');
  assert.equal(res.checks.org_valid, true);
  assert.equal(res.checks.zone_valid, true);
  assert.equal(res.checks.google_idp_unique, true);
  assert.equal(res.checks.conflicting_apps_found, false);
  assert.equal(res.checks.app_verified, true);
  assert.equal(res.checks.policy_verified, true);
  assertNoSensitiveLeaks(res);

  const postCalls = calls.filter((c) => c.method === 'POST');
  assert.equal(postCalls.length, 1);
  const payload = postCalls[0].body;
  assert.equal(payload.type, 'self_hosted');
  assert.equal(payload.domain, 'takumaru.dev/admin');
  assert.equal(payload.session_duration, '24h');
  assert.deepEqual(payload.allowed_idps, [GOOGLE_IDP_ID]);
  assert.deepEqual(payload.destinations, [
    { type: 'public', uri: 'takumaru.dev/admin' },
    { type: 'public', uri: 'takumaru.dev/admin/*' },
    { type: 'public', uri: 'takumaru.dev/api/admin' },
    { type: 'public', uri: 'takumaru.dev/api/admin/*' },
  ]);
  assert.equal(payload.policies.length, 1);
  assert.equal(payload.policies[0].decision, 'allow');
  assert.deepEqual(payload.policies[0].include, [{ email: { email: OWNER_EMAIL } }]);
  assert.deepEqual(payload.policies[0].require, [{ login_method: { id: GOOGLE_IDP_ID } }]);
  assert.deepEqual(payload.policies[0].exclude, []);

  // Verified read-back GET calls occurred after POST
  const postIdx = calls.findIndex((c) => c.method === 'POST');
  const readBackGets = calls.slice(postIdx + 1).filter((c) => c.method === 'GET');
  assert.equal(readBackGets.length, 2);
});

test('is idempotent when exact matching app and policy already exist and does not update', async () => {
  const { fetchImpl, calls } = makeMockFetch({ apps: [buildValidMatchingApp()] });
  const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });

  assert.equal(res.ok, true);
  assert.equal(res.action, 'noop_already_exists');
  assert.equal(res.reason, 'idempotent_match');
  assert.equal(res.checks.app_verified, true);
  assert.equal(res.checks.policy_verified, true);
  assert.equal(calls.some((c) => c.method !== 'GET'), false);
  assertNoSensitiveLeaks(res);
});

test('returns safe HTTP status and numeric CF error codes on missing write permissions without leaking messages', async () => {
  const { fetchImpl } = makeMockFetch({
    createResponse: {
      status: 403,
      body: {
        success: false,
        errors: [{ code: 9109, message: 'SECRET_MESSAGE_SHOULD_NOT_LEAK' }],
      },
    },
  });
  const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });

  assert.equal(res.ok, false);
  assert.equal(res.action, 'failed');
  assert.equal(res.stage, 'create_app');
  assert.equal(res.reason, 'missing_write_permission');
  assert.equal(res.http_status, 403);
  assert.deepEqual(res.cf_error_codes, [9109]);
  assertNoSensitiveLeaks(res);
});

test('fails closed if read-back detects policy or destination mismatch', async () => {
  const { fetchImpl } = makeMockFetch({
    readBackApp: buildValidMatchingApp({
      destinations: [{ type: 'public', uri: 'takumaru.dev/admin*' }],
    }),
  });
  const res = await provisionOwnerAccess({ accountId: ACCOUNT_ID, apiToken: API_TOKEN, ownerEmail: OWNER_EMAIL, fetchImpl });

  assert.equal(res.ok, false);
  assert.equal(res.stage, 'verify_readback');
  assert.equal(res.reason, 'readback_verification_failed');
  assertNoSensitiveLeaks(res);
});

test('CLI execution exits non-zero with sanitized JSON when secrets are missing', async () => {
  let failed = false;
  try {
    await execFileAsync(process.execPath, [resolve(rootDir, 'scripts/provision-owner-access.mjs')], {
      cwd: rootDir,
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: '', CLOUDFLARE_API_TOKEN: '', ACCESS_OWNER_EMAIL: '' },
    });
  } catch (err) {
    failed = true;
    assert.equal(err.code, 1);
    const parsed = JSON.parse(err.stdout.trim());
    assert.equal(parsed.ok, false);
    assert.equal(parsed.stage, 'validate_env');
  }
  assert.equal(failed, true);
});
