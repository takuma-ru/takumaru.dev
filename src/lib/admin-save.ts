import { Hono } from 'hono';
import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from 'jose';
import type { Locale } from '../data/portfolio';
import { stripHtmlToText } from './html';
import {
  buildRenderedBodyMeta,
  computeSourceFingerprint,
  computeStringFingerprint,
  type ContentFormat,
  parseRenderedBodyMeta,
  type RenderedBodyMeta,
  renderContent,
  type RenderContentOptions,
} from './render-content';
import { getEffectiveScheme } from './seo-routing';
import { getWorkOutlineLabels } from './work-outline';

export interface AdminSaveEnv extends Env {
  readonly ACCESS_AUD?: string;
  readonly ACCESS_ALLOWED_EMAIL?: string;
}

export type AdminContentType = 'notes' | 'works';

interface AdminRow {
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
  other_columns_bytes: number;
}

interface UpdatedRow {
  id: number;
  slug: string;
  content_revision: number;
  updated_at: string;
}

interface ValidatedAccessConfig {
  readonly issuer: string;
  readonly certsUrl: string;
  readonly audience: string;
  readonly allowedEmail: string;
}

interface PutPayload {
  readonly source: string;
  readonly format: ContentFormat;
  readonly expectedRevision: number;
  readonly expectedUpdatedAt?: string;
}

export const PRODUCTION_ORIGIN = 'https://takumaru.dev';
export const PRODUCTION_HOSTNAME = 'takumaru.dev';
export const PRODUCTION_ACCESS_ISSUER = 'https://takumaru-dev-pages.cloudflareaccess.com';

const PRODUCTION_ACCESS_CERTS_URL = `${PRODUCTION_ACCESS_ISSUER}/cdn-cgi/access/certs`;
const MAX_REQUEST_BODY_BYTES = 512 * 1024;
const MAX_D1_ROW_BYTES = 900_000;
const MAX_SLUG_BYTES = 200;
const SINGLE_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const ACCESS_JWT_ALGORITHMS: ('RS256' | 'ES256')[] = ['RS256', 'ES256'];
const ALLOWED_PUT_KEYS = new Set([
  'source',
  'format',
  'expectedRevision',
  'expectedUpdatedAt',
  'locale',
]);

const TABLES: Record<AdminContentType, 'notes' | 'works'> = {
  notes: 'notes',
  works: 'works',
};

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });

let cachedRemoteJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteJwks(): ReturnType<typeof createRemoteJWKSet> {
  if (!cachedRemoteJwks) {
    cachedRemoteJwks = createRemoteJWKSet(new URL(PRODUCTION_ACCESS_CERTS_URL));
  }
  return cachedRemoteJwks;
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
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
  env: Partial<AdminSaveEnv>
): { ok: true; value: ValidatedAccessConfig; db: D1Database } | { ok: false; error: string } {
  const audience = env.ACCESS_AUD?.trim() ?? '';
  if (!audience || /\s/.test(audience)) {
    return { ok: false, error: 'Cloudflare Access audience is not configured.' };
  }
  const allowedEmail = parseSingleEmail(env.ACCESS_ALLOWED_EMAIL);
  if (!allowedEmail) {
    return { ok: false, error: 'Cloudflare Access allowed owner email is not configured.' };
  }
  if (!env.DB) {
    return { ok: false, error: 'Content database binding is unavailable.' };
  }
  return {
    ok: true,
    value: {
      issuer: PRODUCTION_ACCESS_ISSUER,
      certsUrl: PRODUCTION_ACCESS_CERTS_URL,
      audience,
      allowedEmail,
    },
    db: env.DB,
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
    const jwks = getRemoteJwks();
    const { payload } = await jwtVerify(assertion, jwks, {
      issuer: config.issuer,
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

function validateSameOriginRequest(request: Request): { ok: true } | { ok: false; error: string } {
  const requestUrl = new URL(request.url);
  const effectiveScheme = getEffectiveScheme(requestUrl, request.headers);
  if (
    requestUrl.hostname.toLowerCase() !== PRODUCTION_HOSTNAME ||
    requestUrl.port !== '' ||
    effectiveScheme !== 'https'
  ) {
    return { ok: false, error: 'Forbidden.' };
  }

  const origin = request.headers.get('origin');
  if (request.method === 'GET') {
    if (origin !== null && origin !== PRODUCTION_ORIGIN) {
      return { ok: false, error: 'Forbidden.' };
    }
  } else {
    if (origin !== PRODUCTION_ORIGIN) {
      return { ok: false, error: 'Forbidden.' };
    }
  }

  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite) {
    if (request.method === 'GET') {
      if (secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
        return { ok: false, error: 'Forbidden.' };
      }
    } else if (secFetchSite !== 'same-origin') {
      return { ok: false, error: 'Forbidden.' };
    }
  }

  return { ok: true };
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

function resolveAdminLocaleState(row: AdminRow, locale: Locale, table: 'notes' | 'works'): {
  readonly cols: ReturnType<typeof columnNamesForLocale>;
  readonly rawHtml: string | null;
  readonly rawSource: string | null;
  readonly storedFormat: ContentFormat;
  readonly meta: RenderedBodyMeta | null;
  readonly effectiveSource: string | null;
  readonly effectiveFormat: ContentFormat;
  readonly beforeLabels: readonly string[];
  readonly afterLabels: readonly string[];
  readonly hasExistingLocalizedBody: boolean;
} {
  const cols = columnNamesForLocale(locale);
  const rawHtml = row[cols.html] ?? null;
  const rawSource = row[cols.source] ?? null;
  const storedFormat: ContentFormat = row[cols.format] === 'markdown' ? 'markdown' : 'html';
  const meta = parseRenderedBodyMeta(row[cols.meta]);
  const { beforeLabels, afterLabels } =
    table === 'works'
      ? getWorkOutlineLabels(row.slug, locale)
      : { beforeLabels: [], afterLabels: [] };

  let effectiveSource: string | null = null;
  let effectiveFormat: ContentFormat = 'html';

  if (rawSource !== null && rawSource !== undefined) {
    const bodyHtmlChanged =
      storedFormat === 'html' &&
      rawHtml !== null &&
      meta !== null &&
      meta.bodyHtmlFp !== computeStringFingerprint(rawHtml) &&
      meta.sourceFp ===
        computeSourceFingerprint({
          source: rawSource,
          format: 'html',
          beforeLabels,
          afterLabels,
        });
    if (bodyHtmlChanged) {
      effectiveSource = rawHtml;
      effectiveFormat = 'html';
    } else {
      effectiveSource = rawSource;
      effectiveFormat = storedFormat;
    }
  } else if (rawHtml !== null && rawHtml !== undefined) {
    effectiveSource = rawHtml;
    effectiveFormat = 'html';
  }

  const hasLocalizedTitle =
    locale === 'ja' ? Boolean(row.title_ja && row.title_ja.trim().length > 0) : row.title.trim().length > 0;
  const hasExistingLocalizedBody =
    hasLocalizedTitle && effectiveSource !== null && effectiveSource.trim().length > 0;

  return {
    cols,
    rawHtml,
    rawSource,
    storedFormat,
    meta,
    effectiveSource,
    effectiveFormat,
    beforeLabels,
    afterLabels,
    hasExistingLocalizedBody,
  };
}

function buildSelectRowSql(table: 'notes' | 'works', locale: Locale): string {
  const otherCols = columnNamesForLocale(locale === 'en' ? 'ja' : 'en');
  const commonMetadataCols =
    table === 'works'
      ? [
          'slug',
          'kind',
          'title',
          'discipline',
          'year',
          'thumbnail_path',
          'summary',
          'thumbnail_alt',
          'title_ja',
          'discipline_ja',
          'summary_ja',
          'thumbnail_alt_ja',
          'created_at',
          'updated_at',
        ]
      : [
          'slug',
          'published_date',
          'date_label',
          'title',
          'summary',
          'date_label_ja',
          'title_ja',
          'summary_ja',
          'created_at',
          'updated_at',
        ];
  const byteSumExpr = [
    ...commonMetadataCols,
    otherCols.html,
    otherCols.source,
    otherCols.format,
    otherCols.rendered,
    otherCols.meta,
  ]
    .map((col) => `COALESCE(LENGTH(CAST(${col} AS BLOB)), 0)`)
    .join(' + ');

  return `SELECT id, slug, title, title_ja, published, published_ja, content_revision, updated_at,
    body_html, body_source, body_format, (body_rendered_html IS NOT NULL) AS has_rendered_en, body_rendered_meta,
    body_html_ja, body_source_ja, body_format_ja, (body_rendered_html_ja IS NOT NULL) AS has_rendered_ja, body_rendered_meta_ja,
    (${byteSumExpr}) AS other_columns_bytes
   FROM ${table} WHERE slug = ?1 LIMIT 1`;
}

function parseLocaleParam(url: URL): { ok: true; locale: Locale } | { ok: false; error: string } {
  const localeParam = url.searchParams.get('locale');
  if (localeParam !== 'en' && localeParam !== 'ja') {
    return { ok: false, error: 'Query param "locale" must be "en" or "ja".' };
  }
  return { ok: true, locale: localeParam };
}

function parseSlugParam(rawSlug: string | undefined): string | null {
  if (!rawSlug || rawSlug.includes('\0') || rawSlug.includes('/')) {
    return null;
  }
  const trimmed = rawSlug.trim();
  if (!trimmed || trimmed !== rawSlug || utf8ByteLength(trimmed) > MAX_SLUG_BYTES) {
    return null;
  }
  return trimmed;
}

function isJsonContentType(request: Request): boolean {
  const raw = request.headers.get('content-type');
  if (!raw) {
    return false;
  }
  const mediaType = raw.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json';
}

async function readBoundedJsonBody(
  request: Request
): Promise<
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413; error: string }
> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    if (!/^\d+$/.test(contentLengthHeader.trim())) {
      return { ok: false, status: 400, error: 'Invalid Content-Length header.' };
    }
    const declaredLength = Number(contentLengthHeader.trim());
    if (!Number.isSafeInteger(declaredLength) || declaredLength > MAX_REQUEST_BODY_BYTES) {
      return {
        ok: false,
        status: 413,
        error: `Request body exceeds maximum allowed size (${MAX_REQUEST_BODY_BYTES} bytes).`,
      };
    }
  }

  if (!request.body) {
    return { ok: false, status: 400, error: 'Request body is required.' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: `Request body exceeds maximum allowed size (${MAX_REQUEST_BODY_BYTES} bytes).`,
        };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: 'Failed to read request body.' };
  }

  if (totalBytes === 0) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  const buffer = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text: string;
  try {
    text = utf8Decoder.decode(buffer);
  } catch {
    return { ok: false, status: 400, error: 'Request body must be valid UTF-8.' };
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

function parsePutPayload(
  raw: unknown,
  queryLocale: Locale
): { ok: true; value: PutPayload } | { ok: false; status: 400 | 422; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (!ALLOWED_PUT_KEYS.has(key)) {
      return { ok: false, status: 400, error: `Unsupported field "${key}".` };
    }
  }

  if (body.locale !== undefined && body.locale !== queryLocale) {
    return {
      ok: false,
      status: 400,
      error: 'Body field "locale" must match query param "locale".',
    };
  }

  if (typeof body.source !== 'string' || body.source.includes('\0')) {
    return { ok: false, status: 400, error: 'Field "source" must be a string without NUL bytes.' };
  }

  if (body.format !== 'markdown' && body.format !== 'html') {
    return { ok: false, status: 400, error: 'Field "format" must be "markdown" or "html".' };
  }

  if (
    typeof body.expectedRevision !== 'number' ||
    !Number.isSafeInteger(body.expectedRevision) ||
    body.expectedRevision < 1
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Field "expectedRevision" is required and must be a positive integer.',
    };
  }

  let expectedUpdatedAt: string | undefined;
  if (body.expectedUpdatedAt !== undefined) {
    if (
      typeof body.expectedUpdatedAt !== 'string' ||
      body.expectedUpdatedAt.length === 0 ||
      body.expectedUpdatedAt.includes('\0')
    ) {
      return {
        ok: false,
        status: 400,
        error: 'Field "expectedUpdatedAt" must be a non-empty string without NUL bytes.',
      };
    }
    expectedUpdatedAt = body.expectedUpdatedAt;
  }

  if (body.source.trim().length === 0) {
    return {
      ok: false,
      status: 422,
      error: 'Refusing to save empty body content.',
    };
  }

  return {
    ok: true,
    value: {
      source: body.source,
      format: body.format,
      expectedRevision: body.expectedRevision,
      expectedUpdatedAt,
    },
  };
}

async function handleAdminGet(
  db: D1Database,
  type: AdminContentType,
  slug: string,
  locale: Locale
): Promise<Response> {
  const table = TABLES[type];
  const row = await db.prepare(buildSelectRowSql(table, locale)).bind(slug).first<AdminRow>();
  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${type} "${slug}".` }, 404);
  }

  const state = resolveAdminLocaleState(row, locale, table);
  if (!state.hasExistingLocalizedBody || state.effectiveSource === null) {
    return jsonResponse(
      { ok: false, error: `Localized body not found: ${type} "${row.slug}" (${locale}).` },
      404
    );
  }

  return jsonResponse({
    ok: true,
    type,
    slug: row.slug,
    locale,
    source: state.effectiveSource,
    format: state.effectiveFormat,
    contentRevision: row.content_revision,
    updatedAt: row.updated_at,
  });
}

async function handleAdminPut(
  request: Request,
  db: D1Database,
  type: AdminContentType,
  slug: string,
  locale: Locale
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415);
  }

  const bodyRead = await readBoundedJsonBody(request);
  if (!bodyRead.ok) {
    return jsonResponse({ ok: false, error: bodyRead.error }, bodyRead.status);
  }

  const parsed = parsePutPayload(bodyRead.value, locale);
  if (!parsed.ok) {
    return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
  }

  const payload = parsed.value;
  const table = TABLES[type];
  const row = await db.prepare(buildSelectRowSql(table, locale)).bind(slug).first<AdminRow>();
  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${type} "${slug}".` }, 404);
  }

  const state = resolveAdminLocaleState(row, locale, table);
  if (!state.hasExistingLocalizedBody) {
    return jsonResponse(
      { ok: false, error: `Localized body not found: ${type} "${row.slug}" (${locale}).` },
      404
    );
  }

  if (row.content_revision !== payload.expectedRevision) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${type} "${row.slug}": expected revision ${payload.expectedRevision}, found ${row.content_revision}.`,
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
        error: `Concurrency conflict on ${type} "${row.slug}": expected updated_at "${payload.expectedUpdatedAt}", found "${row.updated_at}".`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }

  const renderOpts: RenderContentOptions = {
    source: payload.source,
    format: payload.format,
    beforeLabels: state.beforeLabels,
    afterLabels: state.afterLabels,
  };

  let rendered: Awaited<ReturnType<typeof renderContent>>;
  try {
    rendered = await renderContent(renderOpts);
  } catch {
    return jsonResponse({ ok: false, error: 'Failed to render body content.' }, 500);
  }

  const hasVisibleContent =
    rendered.safeHtml.length > 0 &&
    (stripHtmlToText(rendered.safeHtml).length > 0 || /<img\b/i.test(rendered.safeHtml));
  if (!hasVisibleContent) {
    return jsonResponse(
      {
        ok: false,
        error: `Refusing to save ${type} "${row.slug}" (${locale}): sanitized body is empty.`,
      },
      422
    );
  }

  const legacyHtml = rendered.safeHtml;
  const meta = buildRenderedBodyMeta(rendered, renderOpts, legacyHtml);
  const metaJson = JSON.stringify(meta);

  const cols = state.cols;
  const hasRenderedCol = locale === 'ja' ? row.has_rendered_ja : row.has_rendered_en;
  const localeBytes =
    utf8ByteLength(payload.source) +
    utf8ByteLength(payload.format) +
    utf8ByteLength(legacyHtml) +
    utf8ByteLength(rendered.html) +
    utf8ByteLength(metaJson);
  const totalRowBytes = Number(row.other_columns_bytes ?? 0) + localeBytes;
  if (totalRowBytes > MAX_D1_ROW_BYTES) {
    return jsonResponse(
      {
        ok: false,
        error: `Row payload exceeds D1 safe row budget (${totalRowBytes} bytes > ${MAX_D1_ROW_BYTES} bytes).`,
      },
      413
    );
  }

  const unchanged =
    row[cols.source] === payload.source &&
    row[cols.format] === payload.format &&
    row[cols.html] === legacyHtml &&
    row[cols.meta] === metaJson &&
    hasRenderedCol === 1;

  if (unchanged) {
    return jsonResponse({
      ok: true,
      unchanged: true,
      type,
      slug: row.slug,
      locale,
      format: payload.format,
      contentRevision: row.content_revision,
      updatedAt: row.updated_at,
      renderedBytes: utf8ByteLength(rendered.html),
      sectionCount: rendered.sections.length,
      beforeIds: rendered.beforeIds,
      afterIds: rendered.afterIds,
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
        error: `Concurrency conflict on ${type} "${row.slug}": row was modified concurrently.`,
      },
      409
    );
  }

  return jsonResponse({
    ok: true,
    unchanged: false,
    type,
    slug: updated.slug,
    locale,
    format: payload.format,
    contentRevision: updated.content_revision,
    updatedAt: updated.updated_at,
    renderedBytes: utf8ByteLength(rendered.html),
    sectionCount: rendered.sections.length,
    beforeIds: rendered.beforeIds,
    afterIds: rendered.afterIds,
  });
}

function matchAdminTarget(pathname: string): { type: AdminContentType; rawSlug: string } | null {
  const match = /^\/api\/admin\/(notes|works)\/([^/]+)$/.exec(pathname);
  if (!match) {
    return null;
  }
  const type = match[1] as AdminContentType;
  let decodedSlug: string;
  try {
    decodedSlug = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  return { type, rawSlug: decodedSlug };
}

export function createAdminSaveApp(): Hono<{ Bindings: AdminSaveEnv }> {
  const admin = new Hono<{ Bindings: AdminSaveEnv }>();

  admin.onError((_err, c) => {
    return jsonResponse({ ok: false, error: 'Internal server error.' }, 500);
  });

  admin.all('*', async (c) => {
    try {
      const request = c.req.raw;
      const configResult = validateAccessConfig(c.env);
      if (!configResult.ok) {
        return jsonResponse({ ok: false, error: configResult.error }, 503);
      }

      const originResult = validateSameOriginRequest(request);
      if (!originResult.ok) {
        return jsonResponse({ ok: false, error: originResult.error }, 403);
      }

      const authResult = await verifyCloudflareAccessAssertion(request, configResult.value);
      if (!authResult.ok) {
        return jsonResponse({ ok: false, error: authResult.error }, authResult.status);
      }

      if (request.method !== 'GET' && request.method !== 'PUT') {
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
          Allow: 'GET, PUT',
        });
      }

      const url = new URL(request.url);
      const target = matchAdminTarget(url.pathname);
      if (!target) {
        return jsonResponse({ ok: false, error: 'Not found.' }, 404);
      }

      const slug = parseSlugParam(target.rawSlug);
      if (!slug) {
        return jsonResponse({ ok: false, error: 'Invalid article slug.' }, 400);
      }

      const localeResult = parseLocaleParam(url);
      if (!localeResult.ok) {
        return jsonResponse({ ok: false, error: localeResult.error }, 400);
      }

      if (request.method === 'GET') {
        return await handleAdminGet(configResult.db, target.type, slug, localeResult.locale);
      }

      return await handleAdminPut(request, configResult.db, target.type, slug, localeResult.locale);
    } catch {
      return jsonResponse({ ok: false, error: 'Internal server error.' }, 500);
    }
  });

  return admin;
}
