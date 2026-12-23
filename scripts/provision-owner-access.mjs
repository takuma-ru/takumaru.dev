import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_API_BASE = 'https://api.cloudflare.com/client/v4';
const EXPECTED_ORG_DOMAIN = 'takumaru-dev-pages.cloudflareaccess.com';
const EXPECTED_ZONE_NAME = 'takumaru.dev';
const APP_NAME = 'takumaru-dev-admin';
const POLICY_NAME = 'Allow owner via Google';
const SESSION_DURATION = '24h';
const MAX_PAGES = 20;
const SINGLE_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export const EXPECTED_DESTINATIONS = Object.freeze([
  Object.freeze({ type: 'public', uri: 'takumaru.dev/admin' }),
  Object.freeze({ type: 'public', uri: 'takumaru.dev/admin/*' }),
  Object.freeze({ type: 'public', uri: 'takumaru.dev/api/admin' }),
  Object.freeze({ type: 'public', uri: 'takumaru.dev/api/admin/*' }),
]);

const EXPECTED_DESTINATION_URIS = new Set(EXPECTED_DESTINATIONS.map((d) => d.uri));

function parseSingleEmail(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\0\r\n]/.test(trimmed) || !SINGLE_EMAIL_RE.test(trimmed)) {
    return null;
  }
  return trimmed.toLowerCase();
}

function normalizeHostOnly(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return '';
  }
  const withoutScheme = trimmed.replace(/^https?:\/\//, '');
  const hostAndPort = withoutScheme.split('/')[0].split('?')[0].split('#')[0];
  return hostAndPort.replace(/:\d+$/, '');
}

function normalizeDestinationUri(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const withoutScheme = trimmed.replace(/^https?:\/\//i, '');
  const slashIdx = withoutScheme.indexOf('/');
  if (slashIdx === -1) {
    return withoutScheme.toLowerCase();
  }
  const host = withoutScheme.slice(0, slashIdx).toLowerCase();
  const path = withoutScheme.slice(slashIdx);
  return `${host}${path}`;
}

function extractNumericErrorCodes(body) {
  if (!body || !Array.isArray(body.errors)) {
    return [];
  }
  const codes = [];
  for (const err of body.errors) {
    if (err && typeof err.code === 'number' && Number.isFinite(err.code)) {
      codes.push(err.code);
    } else if (err && typeof err.code === 'string' && /^\d+$/.test(err.code)) {
      codes.push(Number(err.code));
    }
  }
  return codes;
}

function isGoogleTypeOnly(idp) {
  if (!idp || typeof idp !== 'object' || typeof idp.type !== 'string') {
    return false;
  }
  return (
    idp.type.toLowerCase() === 'google' &&
    idp.enabled !== false &&
    typeof idp.id === 'string' &&
    idp.id.trim().length > 0
  );
}

const PROTECTED_TARGET_PATHS = Object.freeze([
  '/admin',
  '/admin/*',
  '/api/admin',
  '/api/admin/*',
]);
const PARENT_CONFLICT_PATHS = new Set(['', '/', '/api', '/api/']);
const NON_HTTP_APP_TYPES_WITHOUT_HOST = new Set([
  'app_launcher',
  'warp',
  'dash_sso',
  'saas',
  'biso',
  'ssh',
  'vnc',
  'rdp',
  'infrastructure',
]);

function globsIntersect(globA, globB) {
  const memo = new Map();
  const lenA = globA.length;
  const lenB = globB.length;

  function step(i, j) {
    const key = i * (lenB + 1) + j;
    const cached = memo.get(key);
    if (cached !== undefined) {
      return cached;
    }

    let result = false;
    if (i === lenA && j === lenB) {
      result = true;
    } else if (i < lenA && globA[i] === '*') {
      result = step(i + 1, j) || (j < lenB && step(i, j + 1));
    } else if (j < lenB && globB[j] === '*') {
      result = step(i, j + 1) || (i < lenA && step(i + 1, j));
    } else if (i < lenA && j < lenB && globA[i] === globB[j]) {
      result = step(i + 1, j + 1);
    }

    memo.set(key, result);
    return result;
  }

  return step(0, 0);
}

function parseDestinationUriParts(raw) {
  if (typeof raw !== 'string') {
    return { ok: false };
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\0\s?#\[\]{}\\]/.test(trimmed)) {
    return { ok: false };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return { ok: false };
  }
  const withoutScheme = trimmed.replace(/^https?:\/\//i, '');
  if (!withoutScheme || withoutScheme.includes('@')) {
    return { ok: false };
  }
  const slashIdx = withoutScheme.indexOf('/');
  const hostWithPort = (slashIdx === -1 ? withoutScheme : withoutScheme.slice(0, slashIdx)).toLowerCase();
  const host = hostWithPort.replace(/:\d+$/, '');
  if (!host || host.includes(':')) {
    return { ok: false };
  }
  const path = slashIdx === -1 ? '' : withoutScheme.slice(slashIdx);
  if (path.includes('//')) {
    return { ok: false };
  }
  return {
    ok: true,
    host,
    path,
    normalized: `${host}${path}`,
  };
}

function evaluateAppConflict(app) {
  if (!app || typeof app !== 'object') {
    return 'ambiguous';
  }
  if (typeof app.name === 'string' && app.name.trim() === APP_NAME) {
    return 'conflict';
  }

  const rawTargets = [];
  let sawUnsupportedDestination = false;

  if (app.domain !== undefined && app.domain !== null && app.domain !== '') {
    if (typeof app.domain === 'string') {
      rawTargets.push({ kind: 'uri', value: app.domain });
    } else {
      sawUnsupportedDestination = true;
    }
  }
  if (app.self_hosted_domains !== undefined && app.self_hosted_domains !== null) {
    if (Array.isArray(app.self_hosted_domains)) {
      for (const d of app.self_hosted_domains) {
        if (typeof d === 'string' && d.trim()) {
          rawTargets.push({ kind: 'uri', value: d });
        } else {
          sawUnsupportedDestination = true;
        }
      }
    } else {
      sawUnsupportedDestination = true;
    }
  }
  if (app.destinations !== undefined && app.destinations !== null) {
    if (Array.isArray(app.destinations)) {
      for (const dest of app.destinations) {
        if (!dest || typeof dest !== 'object') {
          sawUnsupportedDestination = true;
          continue;
        }
        if (dest.type === 'cidr') {
          continue;
        }
        if (dest.type === 'private') {
          if (typeof dest.hostname === 'string' && dest.hostname.trim()) {
            rawTargets.push({ kind: 'uri', value: dest.hostname });
          } else if (typeof dest.uri === 'string' && dest.uri.trim()) {
            rawTargets.push({ kind: 'uri', value: dest.uri });
          } else {
            sawUnsupportedDestination = true;
          }
          continue;
        }
        if (dest.type === undefined || dest.type === 'public') {
          if (typeof dest.uri === 'string' && dest.uri.trim()) {
            rawTargets.push({ kind: 'uri', value: dest.uri });
          } else if (typeof dest.hostname === 'string' && dest.hostname.trim()) {
            rawTargets.push({ kind: 'uri', value: dest.hostname });
          } else {
            sawUnsupportedDestination = true;
          }
          continue;
        }
        sawUnsupportedDestination = true;
      }
    } else {
      sawUnsupportedDestination = true;
    }
  }

  if (sawUnsupportedDestination) {
    return 'ambiguous';
  }

  const appType = typeof app.type === 'string' ? app.type.trim().toLowerCase() : '';
  if (rawTargets.length === 0) {
    if (NON_HTTP_APP_TYPES_WITHOUT_HOST.has(appType)) {
      return 'disjoint';
    }
    return 'ambiguous';
  }

  for (const target of rawTargets) {
    const parsed = parseDestinationUriParts(target.value);
    if (!parsed.ok) {
      return 'ambiguous';
    }
    if (!globsIntersect(parsed.host, EXPECTED_ZONE_NAME)) {
      continue;
    }
    if (PARENT_CONFLICT_PATHS.has(parsed.path)) {
      return 'conflict';
    }
    if (PROTECTED_TARGET_PATHS.some((targetPath) => globsIntersect(parsed.path, targetPath))) {
      return 'conflict';
    }
  }

  return 'disjoint';
}

function hasExactExpectedDestinations(app) {
  if (!Array.isArray(app?.destinations) || app.destinations.length !== EXPECTED_DESTINATIONS.length) {
    return false;
  }
  const seen = new Set();
  for (const dest of app.destinations) {
    if (!dest || dest.type !== 'public' || typeof dest.uri !== 'string') {
      return false;
    }
    const normalized = normalizeDestinationUri(dest.uri);
    if (!EXPECTED_DESTINATION_URIS.has(normalized) || seen.has(normalized)) {
      return false;
    }
    seen.add(normalized);
  }
  return seen.size === EXPECTED_DESTINATION_URIS.size;
}

function hasExactAllowedIdps(app, googleIdpId) {
  return (
    Array.isArray(app?.allowed_idps) &&
    app.allowed_idps.length === 1 &&
    app.allowed_idps[0] === googleIdpId
  );
}

function hasForbiddenPolicyTokensOrRules(policy) {
  if (!policy || typeof policy !== 'object') {
    return true;
  }
  if (policy.decision !== 'allow') {
    return true;
  }
  if (Array.isArray(policy.exclude) && policy.exclude.length > 0) {
    return true;
  }
  return false;
}

function isExactOwnerGooglePolicy(policy, ownerEmail, googleIdpId) {
  if (hasForbiddenPolicyTokensOrRules(policy)) {
    return false;
  }
  if (!Array.isArray(policy.include) || policy.include.length !== 1) {
    return false;
  }
  const includeRule = policy.include[0];
  const includeKeys = includeRule && typeof includeRule === 'object' ? Object.keys(includeRule) : [];
  if (includeKeys.length !== 1 || includeKeys[0] !== 'email') {
    return false;
  }
  const includedEmail = parseSingleEmail(includeRule.email?.email);
  if (!includedEmail || includedEmail !== ownerEmail) {
    return false;
  }

  if (!Array.isArray(policy.require) || policy.require.length !== 1) {
    return false;
  }
  const requireRule = policy.require[0];
  const requireKeys = requireRule && typeof requireRule === 'object' ? Object.keys(requireRule) : [];
  if (requireKeys.length !== 1 || requireKeys[0] !== 'login_method') {
    return false;
  }
  if (requireRule.login_method?.id !== googleIdpId) {
    return false;
  }

  return true;
}

function hasFullPolicyShape(policies) {
  return (
    Array.isArray(policies) &&
    policies.length > 0 &&
    policies.every(
      (p) =>
        p &&
        typeof p === 'object' &&
        typeof p.decision === 'string' &&
        Array.isArray(p.include)
    )
  );
}

function hasExactExpectedDomainFields(app) {
  if (typeof app?.domain === 'string' && app.domain.trim()) {
    if (!EXPECTED_DESTINATION_URIS.has(normalizeDestinationUri(app.domain))) {
      return false;
    }
  }
  if (Array.isArray(app?.self_hosted_domains) && app.self_hosted_domains.length > 0) {
    for (const d of app.self_hosted_domains) {
      if (!EXPECTED_DESTINATION_URIS.has(normalizeDestinationUri(d))) {
        return false;
      }
    }
  }
  return true;
}

function verifyAppAndPolicies(app, policies, ownerEmail, googleIdpId) {
  const appValid = Boolean(
    app &&
      typeof app === 'object' &&
      app.type === 'self_hosted' &&
      app.session_duration === SESSION_DURATION &&
      hasExactExpectedDomainFields(app) &&
      hasExactExpectedDestinations(app) &&
      hasExactAllowedIdps(app, googleIdpId)
  );

  const policiesValid = Boolean(
    Array.isArray(policies) &&
      policies.length === 1 &&
      isExactOwnerGooglePolicy(policies[0], ownerEmail, googleIdpId)
  );

  return {
    appValid,
    policiesValid,
    valid: appValid && policiesValid,
  };
}

export async function provisionOwnerAccess({
  accountId,
  apiToken,
  ownerEmail,
  fetchImpl = globalThis.fetch,
  apiBase = DEFAULT_API_BASE,
} = {}) {
  const cleanAccountId = typeof accountId === 'string' ? accountId.trim() : '';
  const cleanToken = typeof apiToken === 'string' ? apiToken.trim() : '';
  const cleanEmail = parseSingleEmail(ownerEmail);

  const baseChecks = {
    org_valid: false,
    zone_valid: false,
    google_idp_unique: false,
    conflicting_apps_found: false,
    app_verified: false,
    policy_verified: false,
  };

  if (!cleanAccountId || !cleanToken || !cleanEmail) {
    return {
      ok: false,
      action: 'blocked',
      stage: 'validate_env',
      reason: 'missing_or_invalid_required_secrets',
      http_status: null,
      cf_error_codes: [],
      checks: baseChecks,
    };
  }

  async function cfRequest(method, path, bodyObj) {
    try {
      const init = {
        method,
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          'Content-Type': 'application/json',
        },
      };
      if (bodyObj !== undefined) {
        init.body = JSON.stringify(bodyObj);
      }
      const res = await fetchImpl(`${apiBase}${path}`, init);
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return {
        http_status: res.status,
        ok: res.ok,
        cf_success: Boolean(body && body.success === true),
        cf_error_codes: extractNumericErrorCodes(body),
        result: body ? body.result : null,
        result_info: body ? body.result_info : null,
      };
    } catch {
      return {
        http_status: null,
        ok: false,
        cf_success: false,
        cf_error_codes: [],
        result: null,
        result_info: null,
      };
    }
  }

  async function cfGetPaginated(basePath) {
    const items = [];
    let firstStatus = null;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const separator = basePath.includes('?') ? '&' : '?';
      const res = await cfRequest('GET', `${basePath}${separator}page=${page}&per_page=100`);
      if (page === 1) {
        firstStatus = res.http_status;
      }
      if (!res.ok || !res.cf_success) {
        return {
          http_status: res.http_status ?? firstStatus,
          ok: false,
          cf_success: false,
          cf_error_codes: res.cf_error_codes,
          items: [],
        };
      }
      if (Array.isArray(res.result)) {
        items.push(...res.result);
      }
      const totalPages = Number(res.result_info?.total_pages || 1);
      if (!Number.isFinite(totalPages) || page >= totalPages) {
        break;
      }
    }
    return {
      http_status: firstStatus,
      ok: true,
      cf_success: true,
      cf_error_codes: [],
      items,
    };
  }

  const encodedAccount = encodeURIComponent(cleanAccountId);

  // 1. Validate Zero Trust organization auth_domain
  const orgRes = await cfRequest('GET', `/accounts/${encodedAccount}/access/organizations`);
  if (!orgRes.ok || !orgRes.cf_success) {
    return {
      ok: false,
      action: 'failed',
      stage: 'validate_org',
      reason: orgRes.http_status === 401 || orgRes.http_status === 403 ? 'missing_read_permission' : 'api_error',
      http_status: orgRes.http_status,
      cf_error_codes: orgRes.cf_error_codes,
      checks: baseChecks,
    };
  }
  const orgRecord = Array.isArray(orgRes.result) ? orgRes.result[0] : orgRes.result;
  const orgHost = normalizeHostOnly(orgRecord?.auth_domain);
  if (orgHost !== EXPECTED_ORG_DOMAIN) {
    return {
      ok: false,
      action: 'blocked',
      stage: 'validate_org',
      reason: 'unexpected_org_domain',
      http_status: orgRes.http_status,
      cf_error_codes: orgRes.cf_error_codes,
      checks: baseChecks,
    };
  }
  baseChecks.org_valid = true;

  // 2. Validate zone takumaru.dev
  const zonesRes = await cfGetPaginated(`/zones?name=${encodeURIComponent(EXPECTED_ZONE_NAME)}`);
  if (!zonesRes.ok || !zonesRes.cf_success) {
    return {
      ok: false,
      action: 'failed',
      stage: 'validate_zone',
      reason: zonesRes.http_status === 401 || zonesRes.http_status === 403 ? 'missing_read_permission' : 'api_error',
      http_status: zonesRes.http_status,
      cf_error_codes: zonesRes.cf_error_codes,
      checks: baseChecks,
    };
  }
  const matchedZone = zonesRes.items.find(
    (z) =>
      typeof z?.name === 'string' &&
      z.name.toLowerCase() === EXPECTED_ZONE_NAME &&
      (!z.account?.id || z.account.id === cleanAccountId) &&
      (!z.status || z.status === 'active')
  );
  if (!matchedZone) {
    return {
      ok: false,
      action: 'blocked',
      stage: 'validate_zone',
      reason: 'zone_not_found_or_inactive',
      http_status: zonesRes.http_status,
      cf_error_codes: zonesRes.cf_error_codes,
      checks: baseChecks,
    };
  }
  baseChecks.zone_valid = true;

  // 3. Validate unique Google IdP (type === 'google' only)
  const idpsRes = await cfGetPaginated(`/accounts/${encodedAccount}/access/identity_providers`);
  if (!idpsRes.ok || !idpsRes.cf_success) {
    return {
      ok: false,
      action: 'failed',
      stage: 'validate_idp',
      reason: idpsRes.http_status === 401 || idpsRes.http_status === 403 ? 'missing_read_permission' : 'api_error',
      http_status: idpsRes.http_status,
      cf_error_codes: idpsRes.cf_error_codes,
      checks: baseChecks,
    };
  }
  const candidates = idpsRes.items.filter(isGoogleTypeOnly);
  const projectMatch = idp => idp.config?.client_id && createHash('sha256').update(idp.config.client_id.split('-')[0]).digest('hex') === '5f762d19c66ac3f01e5182d1a30bfc8cbe53207873a76694b1665c72e99e4c2f';
  const googleIdps = candidates.length > 1 ? candidates.filter(idp => idp.name === 'Google' && projectMatch(idp)) : candidates;
  if (googleIdps.length !== 1) {
    return {
      ok: false,
      action: 'blocked',
      stage: 'validate_idp',
      reason: candidates.length === 0 ? 'google_idp_missing' : 'google_idp_not_unique',
      http_status: idpsRes.http_status,
      cf_error_codes: idpsRes.cf_error_codes,
      checks: baseChecks,
    };
  }
  const googleIdpId = googleIdps[0].id.trim();
  baseChecks.google_idp_unique = true;

  // 4. Inspect existing Access apps (stop if unrelated/conflicting app; idempotent if exact match)
  const appsRes = await cfGetPaginated(`/accounts/${encodedAccount}/access/apps`);
  if (!appsRes.ok || !appsRes.cf_success) {
    return {
      ok: false,
      action: 'failed',
      stage: 'check_existing_apps',
      reason: appsRes.http_status === 401 || appsRes.http_status === 403 ? 'missing_read_permission' : 'api_error',
      http_status: appsRes.http_status,
      cf_error_codes: appsRes.cf_error_codes,
      checks: baseChecks,
    };
  }

  async function readBackAppAndPolicies(appId) {
    const appRead = await cfRequest(
      'GET',
      `/accounts/${encodedAccount}/access/apps/${encodeURIComponent(appId)}`
    );
    if (!appRead.ok || !appRead.cf_success || !appRead.result || typeof appRead.result !== 'object') {
      return {
        ok: false,
        stage: 'readback_app',
        http_status: appRead.http_status,
        cf_error_codes: appRead.cf_error_codes,
      };
    }

    let policies = appRead.result.policies;
    if (!hasFullPolicyShape(policies)) {
      const policiesRead = await cfGetPaginated(
        `/accounts/${encodedAccount}/access/apps/${encodeURIComponent(appId)}/policies`
      );
      if (!policiesRead.ok || !policiesRead.cf_success) {
        return {
          ok: false,
          stage: 'readback_policies',
          http_status: policiesRead.http_status,
          cf_error_codes: policiesRead.cf_error_codes,
        };
      }
      policies = policiesRead.items;
    }

    return {
      ok: true,
      http_status: appRead.http_status,
      app: appRead.result,
      policies,
    };
  }

  const touchingApps = [];
  let hasAmbiguousApp = false;
  for (const app of appsRes.items) {
    const status = evaluateAppConflict(app);
    if (status === 'ambiguous') {
      console.log("shape",JSON.stringify([typeof app.domain,app.self_hosted_domains?.map(x=>[typeof x,parseDestinationUriParts(x).ok]),app.destinations?.map(x=>[x.type,Object.keys(x),parseDestinationUriParts(x.uri||x.hostname).ok]),parseDestinationUriParts(app.domain).ok]));
      hasAmbiguousApp = true;
    } else if (status === 'conflict') {
      touchingApps.push(app);
    }
  }

  if (hasAmbiguousApp) {
    baseChecks.conflicting_apps_found = true;
    return {
      ok: false,
      action: 'blocked',
      stage: 'check_existing_apps',
      reason: 'ambiguous_existing_app_conflict',
      http_status: appsRes.http_status,
      cf_error_codes: [],
      checks: baseChecks,
    };
  }

  if (touchingApps.length > 1) {
    baseChecks.conflicting_apps_found = true;
    return {
      ok: false,
      action: 'blocked',
      stage: 'check_existing_apps',
      reason: 'multiple_conflicting_apps_exist',
      http_status: appsRes.http_status,
      cf_error_codes: [],
      checks: baseChecks,
    };
  }

  if (touchingApps.length === 1) {
    const existingApp = touchingApps[0];
    if (typeof existingApp.id !== 'string' || !existingApp.id.trim()) {
      baseChecks.conflicting_apps_found = true;
      return {
        ok: false,
        action: 'blocked',
        stage: 'check_existing_apps',
        reason: 'conflicting_app_missing_id',
        http_status: appsRes.http_status,
        cf_error_codes: [],
        checks: baseChecks,
      };
    }

    const readBack = await readBackAppAndPolicies(existingApp.id);
    if (!readBack.ok) {
      return {
        ok: false,
        action: 'failed',
        stage: readBack.stage,
        reason: 'readback_failed',
        http_status: readBack.http_status,
        cf_error_codes: readBack.cf_error_codes,
        checks: baseChecks,
      };
    }

    const verification = verifyAppAndPolicies(
      readBack.app,
      readBack.policies,
      cleanEmail,
      googleIdpId
    );
    baseChecks.app_verified = verification.appValid;
    baseChecks.policy_verified = verification.policiesValid;

    if (!verification.valid) {
      baseChecks.conflicting_apps_found = true;
      return {
        ok: false,
        action: 'blocked',
        stage: 'check_existing_apps',
        reason: 'existing_app_settings_mismatch',
        http_status: readBack.http_status,
        cf_error_codes: [],
        checks: baseChecks,
      };
    }

    return {
      ok: true,
      action: 'noop_already_exists',
      stage: 'verify_existing_app',
      reason: 'idempotent_match',
      http_status: readBack.http_status,
      cf_error_codes: [],
      checks: baseChecks,
    };
  }

  // 5. Create self_hosted Access application with one inline Allow policy
  const createPayload = {
    name: APP_NAME,
    domain: EXPECTED_DESTINATIONS[0].uri,
    type: 'self_hosted',
    destinations: EXPECTED_DESTINATIONS.map((d) => ({ type: d.type, uri: d.uri })),
    session_duration: SESSION_DURATION,
    allowed_idps: [googleIdpId],
    auto_redirect_to_identity: true,
    policies: [
      {
        name: POLICY_NAME,
        decision: 'allow',
        precedence: 1,
        include: [{ email: { email: cleanEmail } }],
        exclude: [],
        require: [{ login_method: { id: googleIdpId } }],
      },
    ],
  };

  const createRes = await cfRequest('POST', `/accounts/${encodedAccount}/access/apps`, createPayload);
  if (!createRes.ok || !createRes.cf_success || typeof createRes.result?.id !== 'string') {
    const isPermDenied =
      createRes.http_status === 401 ||
      createRes.http_status === 403 ||
      createRes.cf_error_codes.includes(9109) ||
      createRes.cf_error_codes.includes(10000);
    return {
      ok: false,
      action: 'failed',
      stage: 'create_app',
      reason: isPermDenied ? 'missing_write_permission' : 'api_error',
      http_status: createRes.http_status,
      cf_error_codes: createRes.cf_error_codes,
      checks: baseChecks,
    };
  }

  // 6. Read back created app and policies and verify every security constraint
  const readBack = await readBackAppAndPolicies(createRes.result.id);
  if (!readBack.ok) {
    return {
      ok: false,
      action: 'failed',
      stage: readBack.stage,
      reason: 'readback_failed',
      http_status: readBack.http_status,
      cf_error_codes: readBack.cf_error_codes,
      checks: baseChecks,
    };
  }

  const verification = verifyAppAndPolicies(
    readBack.app,
    readBack.policies,
    cleanEmail,
    googleIdpId
  );
  baseChecks.app_verified = verification.appValid;
  baseChecks.policy_verified = verification.policiesValid;

  if (!verification.valid) {
    return {
      ok: false,
      action: 'failed',
      stage: 'verify_readback',
      reason: 'readback_verification_failed',
      http_status: readBack.http_status,
      cf_error_codes: [],
      checks: baseChecks,
    };
  }

  return {
    ok: true,
    action: 'created',
    stage: 'verify_readback',
    reason: 'created_and_verified',
    http_status: createRes.http_status,
    cf_error_codes: [],
    checks: baseChecks,
  };
}

function isExecutedDirectly() {
  if (typeof process === 'undefined' || !process.argv[1]) {
    return false;
  }
  try {
    return pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isExecutedDirectly()) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || '';
  const apiToken = process.env.CLOUDFLARE_API_TOKEN || '';
  const ownerEmail = process.env.ACCESS_OWNER_EMAIL || '';
  const summaryOut = process.env.PROVISION_SUMMARY_OUT || '';

  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const secret of [accountId.trim(), apiToken.trim(), ownerEmail.trim()]) {
      if (secret) {
        console.log(`::add-mask::${secret}`);
      }
    }
  }

  const summary = await provisionOwnerAccess({
    accountId,
    apiToken,
    ownerEmail,
  });

  const formatted = JSON.stringify(summary, null, 2);
  if (summaryOut) {
    writeFileSync(summaryOut, `${formatted}\n`, { encoding: 'utf8', mode: 0o600 });
  }
  console.log(formatted);
  if (!summary.ok) {
    process.exitCode = 1;
  }
}
