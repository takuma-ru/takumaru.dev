import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from 'jose';
import { getNoteDetail, getWorkDetail } from '../lib/content';
import {
  buildRenderedBodyMeta,
  type ContentFormat,
  renderContent,
  type RenderContentOptions,
} from '../lib/render-content';
import { getWorkOutlineLabels } from '../lib/work-outline';
import type { Locale } from '../data/portfolio';

export interface TrialSaveEnv {
  readonly DB?: D1Database;
  readonly TRIAL_MODE?: string;
  readonly TRIAL_DB_NAME?: string;
  readonly ACCESS_TEAM_DOMAIN?: string;
  readonly ACCESS_AUD?: string;
  readonly ACCESS_ALLOWED_EMAIL?: string;
}

export type TrialContentType = 'work' | 'note';

interface TrialRow {
  id: number;
  slug: string;
  title: string;
  title_ja: string | null;
  published: number;
  published_ja: number;
  content_revision: number;
  updated_at: string;
  body_html: string | null;
  body_source: string | null;
  body_format: string | null;
  has_rendered_en: number;
  body_rendered_meta: string | null;
  body_html_ja: string | null;
  body_source_ja: string | null;
  body_format_ja: string | null;
  has_rendered_ja: number;
  body_rendered_meta_ja: string | null;
}

interface UpdatedRow {
  id: number;
  slug: string;
  content_revision: number;
  updated_at: string;
}

interface SavePayload {
  readonly type: TrialContentType;
  readonly slug: string;
  readonly locale: Locale;
  readonly format: ContentFormat;
  readonly source: string;
  readonly expectedRevision?: number;
  readonly expectedUpdatedAt?: string;
  readonly force: boolean;
}

interface ValidatedAccessConfig {
  readonly teamOrigin: string;
  readonly certsUrl: string;
  readonly audience: string;
  readonly allowedEmail: string;
}

const TABLES: Record<TrialContentType, 'works' | 'notes'> = {
  work: 'works',
  note: 'notes',
};

const MAX_D1_ROW_BYTES = 900_000;
const SCRATCH_DB_PREFIX = 'takumaru-dev-save-trial-';
const PRODUCTION_DB_NAME = 'takumaru-dev-content';
const SINGLE_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const ACCESS_JWT_ALGORITHMS: ('RS256' | 'ES256')[] = ['RS256', 'ES256'];
const utf8Encoder = new TextEncoder();

const jwksCacheByCertsUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getRemoteJwks(certsUrl: string): ReturnType<typeof createRemoteJWKSet> {
  let jwks = jwksCacheByCertsUrl.get(certsUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(certsUrl));
    jwksCacheByCertsUrl.set(certsUrl, jwks);
  }
  return jwks;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

async function constantTimeStringMatch(provided: string, expected: string): Promise<boolean> {
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', utf8Encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', utf8Encoder.encode(expected)),
  ]);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(providedDigest, expectedDigest);
  }
  const a = new Uint8Array(providedDigest);
  const b = new Uint8Array(expectedDigest);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function parseTeamDomainOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    !parsed.hostname
  ) {
    return null;
  }
  return parsed.origin;
}

function parseSingleEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\0\r\n]/.test(trimmed) || !SINGLE_EMAIL_RE.test(trimmed)) {
    return null;
  }
  return trimmed.toLowerCase();
}

function validateAccessConfig(
  env: TrialSaveEnv
): { ok: true; value: ValidatedAccessConfig } | { ok: false; error: string } {
  const teamOrigin = parseTeamDomainOrigin(env.ACCESS_TEAM_DOMAIN);
  if (!teamOrigin) {
    return { ok: false, error: 'Cloudflare Access team domain is not configured.' };
  }
  const audience = env.ACCESS_AUD?.trim() ?? '';
  if (!audience || /\s/.test(audience)) {
    return { ok: false, error: 'Cloudflare Access audience is not configured.' };
  }
  const allowedEmail = parseSingleEmail(env.ACCESS_ALLOWED_EMAIL);
  if (!allowedEmail) {
    return { ok: false, error: 'Cloudflare Access allowed owner email is not configured.' };
  }
  return {
    ok: true,
    value: {
      teamOrigin,
      certsUrl: `${teamOrigin}/cdn-cgi/access/certs`,
      audience,
      allowedEmail,
    },
  };
}

function isJwtRejectionError(err: unknown): boolean {
  return (
    err instanceof joseErrors.JWTExpired ||
    err instanceof joseErrors.JWTClaimValidationFailed ||
    err instanceof joseErrors.JWSSignatureVerificationFailed ||
    err instanceof joseErrors.JWSInvalid ||
    err instanceof joseErrors.JWTInvalid ||
    err instanceof joseErrors.JOSEAlgNotAllowed ||
    err instanceof joseErrors.JOSENotSupported ||
    err instanceof joseErrors.JWKSNoMatchingKey ||
    err instanceof joseErrors.JWKSMultipleMatchingKeys
  );
}

async function verifyCloudflareAccessAssertion(
  request: Request,
  config: ValidatedAccessConfig
): Promise<{ ok: true } | { ok: false; status: 401 | 403 | 503; error: string }> {
  const assertion = request.headers.get('cf-access-jwt-assertion')?.trim() ?? '';
  if (!assertion || /[\r\n\s]/.test(assertion)) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  let payloadEmail: string | null = null;
  try {
    const jwks = getRemoteJwks(config.certsUrl);
    const { payload } = await jwtVerify(assertion, jwks, {
      issuer: config.teamOrigin,
      audience: config.audience,
      algorithms: ACCESS_JWT_ALGORITHMS,
      clockTolerance: 0,
      requiredClaims: ['exp', 'email'],
    });
    payloadEmail = parseSingleEmail(payload.email);
  } catch (err) {
    if (isJwtRejectionError(err)) {
      return { ok: false, status: 401, error: 'Unauthorized.' };
    }
    return { ok: false, status: 503, error: 'Cloudflare Access key verification unavailable.' };
  }

  if (!payloadEmail) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  const emailMatches = await constantTimeStringMatch(payloadEmail, config.allowedEmail);
  if (!emailMatches) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  return { ok: true };
}

function validateScratchIsolation(
  env: TrialSaveEnv
): { ok: true; db: D1Database; dbName: string } | { ok: false; error: string } {
  if (env.TRIAL_MODE !== 'scratch') {
    return { ok: false, error: 'Trial Worker is not configured in scratch mode.' };
  }
  const dbName = env.TRIAL_DB_NAME?.trim() ?? '';
  if (!dbName || dbName === PRODUCTION_DB_NAME || !dbName.startsWith(SCRATCH_DB_PREFIX)) {
    return { ok: false, error: 'Trial Worker refuses non-scratch D1 configuration.' };
  }
  if (!env.DB) {
    return { ok: false, error: 'Scratch D1 binding (DB) is unavailable.' };
  }
  return { ok: true, db: env.DB, dbName };
}

function columnNamesForLocale(locale: Locale) {
  if (locale === 'ja') {
    return {
      html: 'body_html_ja',
      source: 'body_source_ja',
      format: 'body_format_ja',
      rendered: 'body_rendered_html_ja',
      meta: 'body_rendered_meta_ja',
    } as const;
  }
  return {
    html: 'body_html',
    source: 'body_source',
    format: 'body_format',
    rendered: 'body_rendered_html',
    meta: 'body_rendered_meta',
  } as const;
}

function assertRowSizeWithinBudget(row: TrialRow, replacements: Record<string, string>): number {
  const merged: Record<string, unknown> = { ...row, ...replacements };
  let totalBytes = 0;
  for (const value of Object.values(merged)) {
    if (typeof value === 'string') {
      totalBytes += utf8ByteLength(value);
    }
  }
  return totalBytes;
}

function normalizeTrialRoute(pathname: string): string | null {
  if (pathname === '/health' || pathname === '/save' || pathname === '/read') {
    return pathname;
  }
  const match = /^\/trial\/[a-zA-Z0-9._-]+\/(health|save|read)$/.exec(pathname);
  return match ? `/${match[1]}` : null;
}

function parseSavePayload(raw: unknown): { ok: true; value: SavePayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const body = raw as Record<string, unknown>;
  if (body.type !== 'work' && body.type !== 'note') {
    return { ok: false, error: 'Field "type" must be "work" or "note".' };
  }
  if (typeof body.slug !== 'string' || body.slug.trim().length === 0 || body.slug.includes('\0')) {
    return { ok: false, error: 'Field "slug" must be a non-empty string without NUL bytes.' };
  }
  const locale = body.locale === undefined ? 'en' : body.locale;
  if (locale !== 'en' && locale !== 'ja') {
    return { ok: false, error: 'Field "locale" must be "en" or "ja".' };
  }
  if (body.format !== 'markdown' && body.format !== 'html') {
    return { ok: false, error: 'Field "format" must be "markdown" or "html".' };
  }
  if (typeof body.source !== 'string' || body.source.includes('\0')) {
    return { ok: false, error: 'Field "source" must be a string without NUL bytes.' };
  }
  let expectedRevision: number | undefined;
  if (body.expectedRevision !== undefined && body.expectedRevision !== null) {
    if (
      typeof body.expectedRevision !== 'number' ||
      !Number.isSafeInteger(body.expectedRevision) ||
      body.expectedRevision < 1
    ) {
      return { ok: false, error: 'Field "expectedRevision" must be a positive integer.' };
    }
    expectedRevision = body.expectedRevision;
  }
  let expectedUpdatedAt: string | undefined;
  if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== null) {
    if (typeof body.expectedUpdatedAt !== 'string' || body.expectedUpdatedAt.length === 0) {
      return { ok: false, error: 'Field "expectedUpdatedAt" must be a non-empty string.' };
    }
    expectedUpdatedAt = body.expectedUpdatedAt;
  }
  const force = body.force === true;

  return {
    ok: true,
    value: {
      type: body.type,
      slug: body.slug.trim(),
      locale,
      format: body.format,
      source: body.source,
      expectedRevision,
      expectedUpdatedAt,
      force,
    },
  };
}

async function handleSave(request: Request, db: D1Database, startedAt: number): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = parseSavePayload(rawBody);
  if (!parsed.ok) {
    return jsonResponse({ ok: false, error: parsed.error }, 400);
  }

  const payload = parsed.value;
  const table = TABLES[payload.type];
  const row = await db
    .prepare(
      `SELECT id, slug, title, title_ja, published, published_ja, content_revision, updated_at,
        body_html, body_source, body_format, (body_rendered_html IS NOT NULL) AS has_rendered_en, body_rendered_meta,
        body_html_ja, body_source_ja, body_format_ja, (body_rendered_html_ja IS NOT NULL) AS has_rendered_ja, body_rendered_meta_ja
       FROM ${table} WHERE slug = ?1 LIMIT 1`
    )
    .bind(payload.slug)
    .first<TrialRow>();

  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${payload.type} "${payload.slug}".` }, 404);
  }

  if (payload.expectedRevision !== undefined && row.content_revision !== payload.expectedRevision) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${payload.type} "${row.slug}": expected revision ${payload.expectedRevision}, found ${row.content_revision}.`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }

  if (payload.expectedUpdatedAt !== undefined && row.updated_at !== payload.expectedUpdatedAt) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${payload.type} "${row.slug}": expected updated_at "${payload.expectedUpdatedAt}", found "${row.updated_at}".`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }

  const { beforeLabels, afterLabels } =
    table === 'works'
      ? getWorkOutlineLabels(row.slug, payload.locale)
      : { beforeLabels: [], afterLabels: [] };

  const renderOpts: RenderContentOptions = {
    source: payload.source,
    format: payload.format,
    beforeLabels,
    afterLabels,
  };
  const rendered = await renderContent(renderOpts);
  if (!rendered.safeHtml) {
    return jsonResponse(
      {
        ok: false,
        error: `Refusing to save ${payload.type} "${row.slug}" (${payload.locale}): sanitized body is empty.`,
      },
      422
    );
  }

  const legacyHtml = rendered.safeHtml;
  const meta = buildRenderedBodyMeta(rendered, renderOpts, legacyHtml);
  const metaJson = JSON.stringify(meta);

  const cols = columnNamesForLocale(payload.locale);
  const hasRenderedCol = payload.locale === 'ja' ? row.has_rendered_ja : row.has_rendered_en;
  const totalBytes = assertRowSizeWithinBudget(row, {
    [cols.source]: payload.source,
    [cols.html]: legacyHtml,
    [cols.rendered]: rendered.html,
    [cols.meta]: metaJson,
  });
  if (totalBytes > MAX_D1_ROW_BYTES) {
    return jsonResponse(
      {
        ok: false,
        error: `Row payload exceeds D1 safe row budget (${totalBytes} bytes > ${MAX_D1_ROW_BYTES} bytes).`,
      },
      413
    );
  }

  const unchanged =
    !payload.force &&
    row[cols.source] === payload.source &&
    row[cols.format] === payload.format &&
    row[cols.html] === legacyHtml &&
    row[cols.meta] === metaJson &&
    hasRenderedCol === 1;

  if (unchanged) {
    return jsonResponse({
      ok: true,
      unchanged: true,
      type: payload.type,
      slug: row.slug,
      locale: payload.locale,
      format: payload.format,
      contentRevision: row.content_revision,
      updatedAt: row.updated_at,
      renderedBytes: utf8ByteLength(rendered.html),
      sectionCount: rendered.sections.length,
      beforeIds: rendered.beforeIds,
      afterIds: rendered.afterIds,
      meta,
      workerWallMs: Date.now() - startedAt,
    });
  }

  const updated = await db
    .prepare(
      `UPDATE ${table}
       SET ${cols.source} = ?1,
           ${cols.format} = ?2,
           ${cols.html} = ?3,
           ${cols.rendered} = ?4,
           ${cols.meta} = ?5,
           content_revision = content_revision + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?6 AND content_revision = ?7 AND updated_at = ?8
       RETURNING id, slug, content_revision, updated_at`
    )
    .bind(
      payload.source,
      payload.format,
      legacyHtml,
      rendered.html,
      metaJson,
      row.id,
      row.content_revision,
      row.updated_at
    )
    .first<UpdatedRow>();

  if (!updated) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${payload.type} "${row.slug}": row was modified concurrently.`,
      },
      409
    );
  }

  return jsonResponse({
    ok: true,
    unchanged: false,
    type: payload.type,
    slug: updated.slug,
    locale: payload.locale,
    format: payload.format,
    contentRevision: updated.content_revision,
    updatedAt: updated.updated_at,
    renderedBytes: utf8ByteLength(rendered.html),
    sectionCount: rendered.sections.length,
    beforeIds: rendered.beforeIds,
    afterIds: rendered.afterIds,
    meta,
    workerWallMs: Date.now() - startedAt,
  });
}

async function handleRead(request: Request, db: D1Database, startedAt: number): Promise<Response> {
  const url = new URL(request.url);
  const typeParam = url.searchParams.get('type');
  const slugParam = url.searchParams.get('slug')?.trim() ?? '';
  const localeParam = url.searchParams.get('locale') ?? 'en';

  if (typeParam !== 'work' && typeParam !== 'note') {
    return jsonResponse({ ok: false, error: 'Query param "type" must be "work" or "note".' }, 400);
  }
  if (!slugParam || slugParam.includes('\0')) {
    return jsonResponse({ ok: false, error: 'Query param "slug" is required.' }, 400);
  }
  if (localeParam !== 'en' && localeParam !== 'ja') {
    return jsonResponse({ ok: false, error: 'Query param "locale" must be "en" or "ja".' }, 400);
  }

  const table = TABLES[typeParam];
  const cols = columnNamesForLocale(localeParam);
  const rawRow = await db
    .prepare(
      `SELECT id, slug, content_revision, updated_at,
        ${cols.source} AS body_source,
        ${cols.format} AS body_format,
        ${cols.html} AS body_html,
        ${cols.rendered} AS body_rendered_html,
        ${cols.meta} AS body_rendered_meta
       FROM ${table} WHERE slug = ?1 LIMIT 1`
    )
    .bind(slugParam)
    .first<{
      id: number;
      slug: string;
      content_revision: number;
      updated_at: string;
      body_source: string | null;
      body_format: string | null;
      body_html: string | null;
      body_rendered_html: string | null;
      body_rendered_meta: string | null;
    }>();

  if (!rawRow) {
    return jsonResponse({ ok: false, error: `Article not found: ${typeParam} "${slugParam}".` }, 404);
  }

  const detail =
    typeParam === 'work'
      ? await getWorkDetail(db, slugParam, localeParam)
      : await getNoteDetail(db, slugParam, localeParam);

  return jsonResponse({
    ok: true,
    type: typeParam,
    slug: rawRow.slug,
    locale: localeParam,
    raw: {
      contentRevision: rawRow.content_revision,
      updatedAt: rawRow.updated_at,
      bodySource: rawRow.body_source,
      bodyFormat: rawRow.body_format,
      bodyHtml: rawRow.body_html,
      bodyRenderedHtml: rawRow.body_rendered_html,
      bodyRenderedMeta: rawRow.body_rendered_meta ? JSON.parse(rawRow.body_rendered_meta) : null,
    },
    detail: detail
      ? {
          title: detail.item.title,
          summary: detail.item.summary,
          hasBody: detail.item.hasBody,
          safeBodyHtml: detail.item.safeBodyHtml,
          sections: detail.sections,
          beforeIds: detail.beforeIds,
          afterIds: detail.afterIds,
          externalUrls: detail.item.externalUrls,
        }
      : null,
    workerWallMs: Date.now() - startedAt,
  });
}

export default {
  async fetch(request: Request, env: TrialSaveEnv): Promise<Response> {
    const startedAt = Date.now();

    const accessConfig = validateAccessConfig(env);
    if (!accessConfig.ok) {
      return jsonResponse({ ok: false, error: accessConfig.error }, 503);
    }

    const isolation = validateScratchIsolation(env);
    if (!isolation.ok) {
      return jsonResponse({ ok: false, error: isolation.error }, 503);
    }

    const authResult = await verifyCloudflareAccessAssertion(request, accessConfig.value);
    if (!authResult.ok) {
      return jsonResponse({ ok: false, error: authResult.error }, authResult.status);
    }

    const route = normalizeTrialRoute(new URL(request.url).pathname);
    if (!route) {
      return jsonResponse({ ok: false, error: 'Not found.' }, 404);
    }

    if (route === '/health') {
      if (request.method !== 'GET') {
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
      }
      const ping = await isolation.db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
      return jsonResponse({
        ok: ping?.ok === 1,
        mode: env.TRIAL_MODE,
        dbName: isolation.dbName,
        workerWallMs: Date.now() - startedAt,
      });
    }

    if (route === '/save') {
      if (request.method !== 'POST') {
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
      }
      return handleSave(request, isolation.db, startedAt);
    }

    if (route === '/read') {
      if (request.method !== 'GET') {
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
      }
      return handleRead(request, isolation.db, startedAt);
    }

    return jsonResponse({ ok: false, error: 'Not found.' }, 404);
  },
};
