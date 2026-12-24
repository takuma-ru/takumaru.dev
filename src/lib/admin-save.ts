import { Hono } from 'hono';
import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from 'jose';
import type { Locale } from '../data/portfolio';
import { handleMediaUpload } from './admin-media';
import { formatTimestampIso, normalizeThumbnailPath, type WorkKind } from './content';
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
  readonly ACCESS_AI_CLIENT_ID?: string;
}

type AdminPrincipal = 'owner' | 'ai-notes';

export type AdminContentType = 'notes' | 'works';
export type PublicationStatus = 'draft' | 'scheduled' | 'published';

interface AdminRow {
  id: number;
  slug: string;
  title: string;
  title_ja: string | null;
  published: number;
  published_en: number;
  published_ja: number;
  publish_at: string | null;
  publish_at_ja: string | null;
  deleted_at: string | null;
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

interface AdminMetadataRow {
  id: number;
  slug: string;
  kind?: WorkKind;
  year?: string;
  published_date?: string;
  date_label?: string | null;
  date_label_ja?: string | null;
  discipline?: string | null;
  discipline_ja?: string | null;
  title: string;
  title_ja: string | null;
  summary: string | null;
  summary_ja: string | null;
  thumbnail_path: string | null;
  thumbnail_alt: string | null;
  thumbnail_alt_ja: string | null;
  body_html: string | null;
  body_source: string | null;
  body_format: string | null;
  body_rendered_meta: string | null;
  body_html_ja: string | null;
  body_source_ja: string | null;
  body_format_ja: string | null;
  body_rendered_meta_ja: string | null;
  sort_order: number;
  published: number;
  published_en: number;
  published_ja: number;
  publish_at: string | null;
  publish_at_ja: string | null;
  deleted_at: string | null;
  content_revision: number;
  created_at: string;
  updated_at: string;
  topics_json?: string | null;
  row_bytes?: number;
}

interface TopicRecord {
  slug: string;
  label: string;
  label_ja: string;
  description: string;
  description_ja: string;
  published: number;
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
  readonly aiClientId: string | null;
}

interface PutPayload {
  readonly source: string;
  readonly format: ContentFormat;
  readonly expectedRevision: number;
  readonly expectedUpdatedAt?: string;
}

interface CasPayload {
  readonly expectedRevision: number;
  readonly expectedUpdatedAt?: string;
}

interface ParsedTagSpec {
  readonly slug: string;
  readonly label?: string;
  readonly labelJa?: string;
  readonly description?: string;
  readonly descriptionJa?: string;
  readonly fromObject: boolean;
}

interface ParsedLocaleFields {
  readonly title?: string | null;
  readonly summary?: string | null;
  readonly thumbnailAlt?: string | null;
  readonly discipline?: string | null;
  readonly dateLabel?: string | null;
  readonly source?: string;
  readonly format?: ContentFormat;
  readonly published?: boolean;
  readonly publishAt?: string | null;
}

interface ParsedCreatePayload {
  readonly slug: string;
  readonly kind?: WorkKind;
  readonly year?: string;
  readonly publishedDate?: string;
  readonly thumbnailPath?: string | null;
  readonly sortOrder?: number;
  readonly tags?: readonly ParsedTagSpec[];
  readonly en?: ParsedLocaleFields;
  readonly ja?: ParsedLocaleFields;
}

interface ParsedPatchPayload extends CasPayload {
  readonly kind?: WorkKind;
  readonly year?: string;
  readonly publishedDate?: string;
  readonly thumbnailPath?: string | null;
  readonly sortOrder?: number;
  readonly tags?: readonly ParsedTagSpec[];
  readonly en?: ParsedLocaleFields;
  readonly ja?: ParsedLocaleFields;
}

export const PRODUCTION_ORIGIN = 'https://takumaru.dev';
export const PRODUCTION_HOSTNAME = 'takumaru.dev';
export const PRODUCTION_ACCESS_ISSUER = 'https://takumaru-dev-pages.cloudflareaccess.com';

const PRODUCTION_ACCESS_CERTS_URL = `${PRODUCTION_ACCESS_ISSUER}/cdn-cgi/access/certs`;
const MAX_REQUEST_BODY_BYTES = 512 * 1024;
const MAX_D1_ROW_BYTES = 900_000;
const MAX_SLUG_BYTES = 200;
const MAX_SHORT_TEXT_LEN = 240;
const MAX_SUMMARY_LEN = 500;
const MAX_TAGS_COUNT = 20;
const SINGLE_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const SLUG_FORMAT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set(['topics', 'index']);
const MEDIA_THUMBNAIL_RE = /^\/media\/[0-9a-f]{64}$/;
const SAFE_STATIC_THUMBNAIL_RE =
  /^\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.(?:webp|png|jpe?g|avif|gif)$/i;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SQLITE_UTC_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const ISO_DATETIME_TZ_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const ACCESS_JWT_ALGORITHMS: ('RS256' | 'ES256')[] = ['RS256', 'ES256'];

const ALLOWED_PUT_KEYS = new Set([
  'source',
  'format',
  'expectedRevision',
  'expectedUpdatedAt',
  'locale',
]);
const ALLOWED_CAS_KEYS = new Set(['expectedRevision', 'expectedUpdatedAt']);
const ALLOWED_TAG_OBJECT_KEYS = new Set([
  'slug',
  'label',
  'labelJa',
  'description',
  'descriptionJa',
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

function parseOptionalSingleClientId(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Cloudflare Access AI service client ID is invalid.' };
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\0\r\n\s,;]/.test(trimmed)) {
    return { ok: false, error: 'Cloudflare Access AI service client ID is invalid.' };
  }
  return { ok: true, value: trimmed };
}

function parseServiceCommonName(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  if (!raw || raw !== raw.trim() || /[\0\r\n\s,;]/.test(raw)) {
    return null;
  }
  return raw;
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
  const aiClientIdResult = parseOptionalSingleClientId(env.ACCESS_AI_CLIENT_ID);
  if (!aiClientIdResult.ok) {
    return { ok: false, error: aiClientIdResult.error };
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
      aiClientId: aiClientIdResult.value,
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
): Promise<
  | { ok: true; principal: AdminPrincipal }
  | { ok: false; status: 401 | 403 | 503; error: string }
> {
  const assertion = request.headers.get('cf-access-jwt-assertion')?.trim() ?? '';
  if (!assertion || /[\r\n\s]/.test(assertion)) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  let payload: Record<string, unknown>;
  try {
    const jwks = getRemoteJwks();
    const verified = await jwtVerify(assertion, jwks, {
      issuer: config.issuer,
      audience: config.audience,
      algorithms: ACCESS_JWT_ALGORITHMS,
      clockTolerance: 0,
      requiredClaims: ['exp'],
    });
    payload = verified.payload as Record<string, unknown>;
  } catch (err) {
    if (isJwtRejectionError(err)) {
      return { ok: false, status: 401, error: 'Unauthorized.' };
    }
    return { ok: false, status: 503, error: 'Cloudflare Access key verification unavailable.' };
  }

  if (payload.email !== undefined) {
    const payloadEmail = parseSingleEmail(payload.email);
    if (!payloadEmail) {
      return { ok: false, status: 401, error: 'Unauthorized.' };
    }
    const emailMatches = await constantTimeStringMatch(payloadEmail, config.allowedEmail);
    if (!emailMatches) {
      return { ok: false, status: 403, error: 'Forbidden.' };
    }
    return { ok: true, principal: 'owner' };
  }

  if (!config.aiClientId) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  // Per Cloudflare Access Service Token JWT specification:
  // service tokens carry type="app", empty sub="", and common_name="<client_id>.access".
  if (payload.type !== 'app' || payload.sub !== '') {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  const commonName = parseServiceCommonName(payload.common_name);
  if (!commonName) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  const clientMatches = await constantTimeStringMatch(commonName, config.aiClientId);
  if (!clientMatches) {
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  return { ok: true, principal: 'ai-notes' };
}

function isAllowedForAiServiceToken(pathname: string, method: string): boolean {
  if (pathname === '/api/admin/media') {
    return method === 'POST';
  }
  if (pathname === '/api/admin/topics') {
    return method === 'GET';
  }
  if (pathname === '/api/admin/notes') {
    return method === 'GET' || method === 'POST';
  }
  if (/^\/api\/admin\/notes\/[^/]+\/meta$/.test(pathname)) {
    return method === 'GET' || method === 'PATCH';
  }
  if (/^\/api\/admin\/notes\/[^/]+$/.test(pathname)) {
    return method === 'GET' || method === 'PUT' || method === 'PATCH';
  }
  return false;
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

function resolveAdminLocaleState(
  row: Pick<
    AdminRow,
    | 'slug'
    | 'title'
    | 'title_ja'
    | 'body_html'
    | 'body_source'
    | 'body_format'
    | 'body_rendered_meta'
    | 'body_html_ja'
    | 'body_source_ja'
    | 'body_format_ja'
    | 'body_rendered_meta_ja'
  >,
  locale: Locale,
  table: 'notes' | 'works'
): {
  readonly cols: ReturnType<typeof columnNamesForLocale>;
  readonly rawHtml: string | null;
  readonly rawSource: string | null;
  readonly storedFormat: ContentFormat;
  readonly meta: RenderedBodyMeta | null;
  readonly effectiveSource: string | null;
  readonly effectiveFormat: ContentFormat;
  readonly beforeLabels: readonly string[];
  readonly afterLabels: readonly string[];
  readonly hasLocalizedTitle: boolean;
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
    hasLocalizedTitle,
    hasExistingLocalizedBody,
  };
}

function metadataByteColumns(table: 'notes' | 'works'): string[] {
  return table === 'works'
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
        'publish_at',
        'publish_at_ja',
        'deleted_at',
        'created_at',
        'updated_at',
      ]
    : [
        'slug',
        'published_date',
        'date_label',
        'title',
        'thumbnail_path',
        'thumbnail_alt',
        'summary',
        'date_label_ja',
        'title_ja',
        'thumbnail_alt_ja',
        'summary_ja',
        'publish_at',
        'publish_at_ja',
        'deleted_at',
        'created_at',
        'updated_at',
      ];
}

function buildSelectRowSql(table: 'notes' | 'works', locale: Locale): string {
  const otherCols = columnNamesForLocale(locale === 'en' ? 'ja' : 'en');
  const byteSumExpr = [
    ...metadataByteColumns(table),
    otherCols.html,
    otherCols.source,
    otherCols.format,
    otherCols.rendered,
    otherCols.meta,
  ]
    .map((col) => `COALESCE(LENGTH(CAST(${col} AS BLOB)), 0)`)
    .join(' + ');

  return `SELECT id, slug, title, title_ja, published, published_en, published_ja,
    publish_at, publish_at_ja, deleted_at, content_revision, updated_at,
    body_html, body_source, body_format, (body_rendered_html IS NOT NULL) AS has_rendered_en, body_rendered_meta,
    body_html_ja, body_source_ja, body_format_ja, (body_rendered_html_ja IS NOT NULL) AS has_rendered_ja, body_rendered_meta_ja,
    (${byteSumExpr}) AS other_columns_bytes
   FROM ${table} WHERE slug = ?1 LIMIT 1`;
}

function buildSelectMetaSql(table: 'notes' | 'works', whereClause: string, orderByClause = ''): string {
  const bodyCols = [
    'body_html',
    'body_source',
    'body_format',
    'body_rendered_html',
    'body_rendered_meta',
    'body_html_ja',
    'body_source_ja',
    'body_format_ja',
    'body_rendered_html_ja',
    'body_rendered_meta_ja',
  ];
  const rowByteSumExpr = [...metadataByteColumns(table), ...bodyCols]
    .map((col) => `COALESCE(LENGTH(CAST(${col} AS BLOB)), 0)`)
    .join(' + ');

  if (table === 'works') {
    return `SELECT id, slug, kind, year, title, discipline, summary, thumbnail_path, thumbnail_alt,
      title_ja, discipline_ja, summary_ja, thumbnail_alt_ja,
      body_html, body_source, body_format, body_rendered_meta,
      body_html_ja, body_source_ja, body_format_ja, body_rendered_meta_ja,
      sort_order, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at,
      content_revision, created_at, updated_at,
      (${rowByteSumExpr}) AS row_bytes
     FROM works ${whereClause} ${orderByClause}`;
  }

  return `SELECT id, slug, published_date, date_label, title, summary, thumbnail_path, thumbnail_alt,
    date_label_ja, title_ja, summary_ja, thumbnail_alt_ja,
    body_html, body_source, body_format, body_rendered_meta,
    body_html_ja, body_source_ja, body_format_ja, body_rendered_meta_ja,
    sort_order, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at,
    content_revision, created_at, updated_at,
    (SELECT json_group_array(
      json_object('slug', t.slug, 'label', t.label, 'labelJa', t.label_ja, 'published', t.published)
      ORDER BY t.slug
    )
     FROM note_topics nt JOIN topics t ON nt.topic_slug = t.slug
     WHERE nt.note_id = notes.id) AS topics_json,
    (${rowByteSumExpr}) AS row_bytes
   FROM notes ${whereClause} ${orderByClause}`;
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function parsePublishedDateInput(
  raw: unknown
): { ok: true; value: string } | { ok: false; status: 400; error: string } {
  if (typeof raw !== 'string' || raw.includes('\0')) {
    return { ok: false, status: 400, error: 'Field "publishedDate" must be a YYYY-MM-DD date string.' };
  }
  const trimmed = raw.trim();
  const match = DATE_ONLY_RE.exec(trimmed);
  if (!match || !isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
    return { ok: false, status: 400, error: 'Field "publishedDate" must be a valid YYYY-MM-DD calendar date.' };
  }
  return { ok: true, value: trimmed };
}

function parsePublishAtInput(
  raw: unknown,
  fieldLabel: string
): { ok: true; value: string | null } | { ok: false; status: 400; error: string } {
  if (raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string' || raw.includes('\0')) {
    return {
      ok: false,
      status: 400,
      error: `Field "${fieldLabel}" must be null or an ISO-8601/UTC timestamp string.`,
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, status: 400, error: `Field "${fieldLabel}" cannot be blank; pass null to clear.` };
  }

  const sqliteMatch = SQLITE_UTC_RE.exec(trimmed);
  if (sqliteMatch) {
    const [, y, m, d, hh, mm, ss] = sqliteMatch;
    if (
      !isValidCalendarDate(Number(y), Number(m), Number(d)) ||
      Number(hh) > 23 ||
      Number(mm) > 59 ||
      Number(ss) > 59
    ) {
      return { ok: false, status: 400, error: `Field "${fieldLabel}" is not a valid UTC timestamp.` };
    }
    return { ok: true, value: `${y}-${m}-${d} ${hh}:${mm}:${ss}` };
  }

  const isoMatch = ISO_DATETIME_TZ_RE.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d, hh, mm, ss] = isoMatch;
    if (
      !isValidCalendarDate(Number(y), Number(m), Number(d)) ||
      Number(hh) > 23 ||
      Number(mm) > 59 ||
      Number(ss) > 59
    ) {
      return { ok: false, status: 400, error: `Field "${fieldLabel}" is not a valid ISO-8601 timestamp.` };
    }
    const ms = Date.parse(trimmed);
    if (Number.isNaN(ms)) {
      return { ok: false, status: 400, error: `Field "${fieldLabel}" is not a valid ISO-8601 timestamp.` };
    }
    const utcIso = new Date(ms).toISOString();
    return { ok: true, value: `${utcIso.slice(0, 10)} ${utcIso.slice(11, 19)}` };
  }

  return {
    ok: false,
    status: 400,
    error: `Field "${fieldLabel}" must include an explicit timezone (e.g. "2026-12-25T09:00:00Z" or "+09:00") or use UTC "YYYY-MM-DD HH:MM:SS".`,
  };
}

function validateNullableText(
  raw: unknown,
  fieldLabel: string,
  maxLength: number,
  allowEmptyToNull = false
): { ok: true; value: string | null } | { ok: false; status: 400; error: string } {
  if (raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string' || raw.includes('\0') || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw)) {
    return { ok: false, status: 400, error: `Field "${fieldLabel}" must be a clean string or null.` };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    if (allowEmptyToNull) {
      return { ok: true, value: null };
    }
    return { ok: false, status: 400, error: `Field "${fieldLabel}" cannot be empty; pass null to clear.` };
  }
  if (trimmed.length > maxLength) {
    return { ok: false, status: 400, error: `Field "${fieldLabel}" exceeds ${maxLength} characters.` };
  }
  return { ok: true, value: trimmed };
}

function validateThumbnailInput(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; status: 400; error: string } {
  if (raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string' || raw.includes('\0') || /[\u0000-\u001f\u007f]/.test(raw)) {
    return { ok: false, status: 400, error: 'Field "thumbnailPath" must be a safe path string or null.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, status: 400, error: 'Field "thumbnailPath" cannot be empty; pass null to clear.' };
  }
  if (utf8ByteLength(trimmed) > 512) {
    return { ok: false, status: 400, error: 'Field "thumbnailPath" exceeds maximum path length.' };
  }
  const normalized = normalizeThumbnailPath(trimmed);
  if (!normalized) {
    return {
      ok: false,
      status: 400,
      error: 'Field "thumbnailPath" must be "/media/<64 lowercase hex>" or a safe local image path.',
    };
  }
  if (normalized.startsWith('/media/')) {
    if (!MEDIA_THUMBNAIL_RE.test(normalized)) {
      return { ok: false, status: 400, error: 'Uploaded media thumbnailPath must match "/media/<64 lowercase hex>".' };
    }
    return { ok: true, value: normalized };
  }
  if (normalized.startsWith('/og/') || !SAFE_STATIC_THUMBNAIL_RE.test(normalized)) {
    return {
      ok: false,
      status: 400,
      error: 'Field "thumbnailPath" must be "/media/<64 lowercase hex>" or a safe static image path.',
    };
  }
  return { ok: true, value: normalized };
}

function parseTagsInput(
  raw: unknown
): { ok: true; value: ParsedTagSpec[] } | { ok: false; status: 400; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Field "tags" must be an array.' };
  }
  if (raw.length > MAX_TAGS_COUNT) {
    return { ok: false, status: 400, error: `Field "tags" cannot contain more than ${MAX_TAGS_COUNT} tags.` };
  }

  const seen = new Set<string>();
  const parsed: ParsedTagSpec[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (typeof entry === 'string') {
      const slug = entry.trim();
      if (!SLUG_FORMAT_RE.test(slug) || utf8ByteLength(slug) > 100) {
        return { ok: false, status: 400, error: `Invalid tag slug "${entry}" at tags[${i}].` };
      }
      if (seen.has(slug)) {
        return { ok: false, status: 400, error: `Duplicate tag slug "${slug}".` };
      }
      seen.add(slug);
      parsed.push({ slug, fromObject: false });
      continue;
    }

    if (!isPlainObject(entry)) {
      return { ok: false, status: 400, error: `Tag entry tags[${i}] must be a slug string or object.` };
    }
    for (const key of Object.keys(entry)) {
      if (!ALLOWED_TAG_OBJECT_KEYS.has(key)) {
        return { ok: false, status: 400, error: `Unsupported tag field "${key}" at tags[${i}].` };
      }
    }
    if (typeof entry.slug !== 'string' || !SLUG_FORMAT_RE.test(entry.slug.trim()) || utf8ByteLength(entry.slug.trim()) > 100) {
      return { ok: false, status: 400, error: `Invalid tag slug at tags[${i}].slug.` };
    }
    const slug = entry.slug.trim();
    if (seen.has(slug)) {
      return { ok: false, status: 400, error: `Duplicate tag slug "${slug}".` };
    }
    seen.add(slug);

    let label: string | undefined;
    if (entry.label !== undefined) {
      const res = validateNullableText(entry.label, `tags[${i}].label`, 100);
      if (!res.ok || res.value === null) {
        return { ok: false, status: 400, error: `Field "tags[${i}].label" must be a non-empty string.` };
      }
      label = res.value;
    }
    let labelJa: string | undefined;
    if (entry.labelJa !== undefined) {
      const res = validateNullableText(entry.labelJa, `tags[${i}].labelJa`, 100);
      if (!res.ok || res.value === null) {
        return { ok: false, status: 400, error: `Field "tags[${i}].labelJa" must be a non-empty string.` };
      }
      labelJa = res.value;
    }
    let description: string | undefined;
    if (entry.description !== undefined) {
      const res = validateNullableText(entry.description, `tags[${i}].description`, MAX_SUMMARY_LEN);
      if (!res.ok || res.value === null) {
        return { ok: false, status: 400, error: `Field "tags[${i}].description" must be a non-empty string.` };
      }
      description = res.value;
    }
    let descriptionJa: string | undefined;
    if (entry.descriptionJa !== undefined) {
      const res = validateNullableText(entry.descriptionJa, `tags[${i}].descriptionJa`, MAX_SUMMARY_LEN);
      if (!res.ok || res.value === null) {
        return { ok: false, status: 400, error: `Field "tags[${i}].descriptionJa" must be a non-empty string.` };
      }
      descriptionJa = res.value;
    }

    parsed.push({ slug, label, labelJa, description, descriptionJa, fromObject: true });
  }

  return { ok: true, value: parsed };
}

function parseLocaleObject(
  raw: unknown,
  locale: Locale,
  type: AdminContentType,
  allowBodyFields: boolean
): { ok: true; value: ParsedLocaleFields } | { ok: false; status: 400 | 422; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, status: 400, error: `Field "${locale}" must be a JSON object.` };
  }

  const allowedKeys = new Set([
    'title',
    'summary',
    'thumbnailAlt',
    'published',
    'publishAt',
    ...(type === 'works' ? ['discipline'] : ['dateLabel']),
    ...(allowBodyFields ? ['source', 'format'] : []),
  ]);

  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, status: 400, error: `Unsupported field "${locale}.${key}".` };
    }
  }

  const result: Record<string, unknown> = {};

  if (raw.title !== undefined) {
    const res = validateNullableText(raw.title, `${locale}.title`, MAX_SHORT_TEXT_LEN, true);
    if (!res.ok) return res;
    result.title = res.value;
  }
  if (raw.summary !== undefined) {
    const res = validateNullableText(raw.summary, `${locale}.summary`, MAX_SUMMARY_LEN, true);
    if (!res.ok) return res;
    result.summary = res.value;
  }
  if (raw.thumbnailAlt !== undefined) {
    const res = validateNullableText(raw.thumbnailAlt, `${locale}.thumbnailAlt`, MAX_SHORT_TEXT_LEN, true);
    if (!res.ok) return res;
    result.thumbnailAlt = res.value;
  }
  if (type === 'works' && raw.discipline !== undefined) {
    const res = validateNullableText(raw.discipline, `${locale}.discipline`, MAX_SHORT_TEXT_LEN, true);
    if (!res.ok) return res;
    result.discipline = res.value;
  }
  if (type === 'notes' && raw.dateLabel !== undefined) {
    const res = validateNullableText(raw.dateLabel, `${locale}.dateLabel`, MAX_SHORT_TEXT_LEN, true);
    if (!res.ok) return res;
    result.dateLabel = res.value;
  }
  if (raw.published !== undefined) {
    if (typeof raw.published !== 'boolean') {
      return { ok: false, status: 400, error: `Field "${locale}.published" must be a boolean.` };
    }
    result.published = raw.published;
  }
  if (raw.publishAt !== undefined) {
    const res = parsePublishAtInput(raw.publishAt, `${locale}.publishAt`);
    if (!res.ok) return res;
    result.publishAt = res.value;
  }

  if (allowBodyFields && (raw.source !== undefined || raw.format !== undefined)) {
    if (typeof raw.source !== 'string' || raw.source.includes('\0')) {
      return { ok: false, status: 400, error: `Field "${locale}.source" must be a string without NUL bytes.` };
    }
    if (raw.format !== 'markdown' && raw.format !== 'html') {
      return { ok: false, status: 400, error: `Field "${locale}.format" must be "markdown" or "html".` };
    }
    if (raw.source.trim().length === 0) {
      return { ok: false, status: 422, error: `Refusing to save empty ${locale} body content.` };
    }
    result.source = raw.source;
    result.format = raw.format;
  }

  return { ok: true, value: result as ParsedLocaleFields };
}

function parseCasPayload(
  raw: unknown,
  allowedKeys: Set<string> = ALLOWED_CAS_KEYS
): { ok: true; value: CasPayload; body: Record<string, unknown> } | { ok: false; status: 400; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, status: 400, error: `Unsupported field "${key}".` };
    }
  }
  if (
    typeof raw.expectedRevision !== 'number' ||
    !Number.isSafeInteger(raw.expectedRevision) ||
    raw.expectedRevision < 1
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Field "expectedRevision" is required and must be a positive integer.',
    };
  }
  let expectedUpdatedAt: string | undefined;
  if (raw.expectedUpdatedAt !== undefined) {
    if (
      typeof raw.expectedUpdatedAt !== 'string' ||
      raw.expectedUpdatedAt.length === 0 ||
      raw.expectedUpdatedAt.includes('\0')
    ) {
      return {
        ok: false,
        status: 400,
        error: 'Field "expectedUpdatedAt" must be a non-empty string without NUL bytes.',
      };
    }
    expectedUpdatedAt = raw.expectedUpdatedAt;
  }
  return {
    ok: true,
    value: { expectedRevision: raw.expectedRevision, expectedUpdatedAt },
    body: raw,
  };
}

function parsePutPayload(
  raw: unknown,
  queryLocale: Locale
): { ok: true; value: PutPayload } | { ok: false; status: 400 | 422; error: string } {
  const cas = parseCasPayload(raw, ALLOWED_PUT_KEYS);
  if (!cas.ok) return cas;
  const body = cas.body;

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
      expectedRevision: cas.value.expectedRevision,
      expectedUpdatedAt: cas.value.expectedUpdatedAt,
    },
  };
}

function parseCreatePayload(
  raw: unknown,
  type: AdminContentType
): { ok: true; value: ParsedCreatePayload } | { ok: false; status: 400 | 422; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  const allowedKeys = new Set([
    'slug',
    'thumbnailPath',
    'sortOrder',
    'en',
    'ja',
    ...(type === 'works' ? ['kind', 'year'] : ['publishedDate', 'tags']),
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, status: 400, error: `Unsupported field "${key}".` };
    }
  }

  if (typeof raw.slug !== 'string' || raw.slug.includes('\0')) {
    return { ok: false, status: 400, error: 'Field "slug" is required and must be a string.' };
  }
  const slug = raw.slug.trim();
  if (
    !slug ||
    slug !== raw.slug ||
    RESERVED_SLUGS.has(slug) ||
    !SLUG_FORMAT_RE.test(slug) ||
    utf8ByteLength(slug) > MAX_SLUG_BYTES
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Field "slug" must be a lowercase alphanumeric/hyphen slug (e.g. "my-article").',
    };
  }

  let kind: WorkKind | undefined;
  let year: string | undefined;
  if (type === 'works') {
    if (raw.kind !== undefined) {
      if (raw.kind !== 'selected' && raw.kind !== 'archive') {
        return { ok: false, status: 400, error: 'Field "kind" must be "selected" or "archive".' };
      }
      kind = raw.kind;
    }
    if (raw.year !== undefined) {
      const yearRes = validateNullableText(raw.year, 'year', 32);
      if (!yearRes.ok || yearRes.value === null) {
        return { ok: false, status: 400, error: 'Field "year" must be a non-empty string (<= 32 chars).' };
      }
      year = yearRes.value;
    }
  }

  let publishedDate: string | undefined;
  let tags: ParsedTagSpec[] | undefined;
  if (type === 'notes') {
    if (raw.publishedDate !== undefined) {
      const dateRes = parsePublishedDateInput(raw.publishedDate);
      if (!dateRes.ok) return dateRes;
      publishedDate = dateRes.value;
    }
    if (raw.tags !== undefined) {
      const tagsRes = parseTagsInput(raw.tags);
      if (!tagsRes.ok) return tagsRes;
      tags = tagsRes.value;
    }
  }

  let thumbnailPath: string | null | undefined;
  if (raw.thumbnailPath !== undefined) {
    const thumbRes = validateThumbnailInput(raw.thumbnailPath);
    if (!thumbRes.ok) return thumbRes;
    thumbnailPath = thumbRes.value;
  }

  let sortOrder: number | undefined;
  if (raw.sortOrder !== undefined) {
    if (typeof raw.sortOrder !== 'number' || !Number.isSafeInteger(raw.sortOrder)) {
      return { ok: false, status: 400, error: 'Field "sortOrder" must be an integer.' };
    }
    sortOrder = raw.sortOrder;
  }

  let en: ParsedLocaleFields | undefined;
  if (raw.en !== undefined) {
    const enRes = parseLocaleObject(raw.en, 'en', type, true);
    if (!enRes.ok) return enRes;
    en = enRes.value;
  }

  let ja: ParsedLocaleFields | undefined;
  if (raw.ja !== undefined) {
    const jaRes = parseLocaleObject(raw.ja, 'ja', type, true);
    if (!jaRes.ok) return jaRes;
    ja = jaRes.value;
  }

  const hasEnTitle = Boolean(en?.title && en.title.length > 0);
  const hasJaTitle = Boolean(ja?.title && ja.title.length > 0);
  if (!hasEnTitle && !hasJaTitle) {
    return {
      ok: false,
      status: 422,
      error: 'At least one locale ("en.title" or "ja.title") must provide a non-empty title.',
    };
  }

  if (en?.source !== undefined && !hasEnTitle) {
    return { ok: false, status: 422, error: 'Field "en.title" is required when providing "en.source".' };
  }
  if (ja?.source !== undefined && !hasJaTitle) {
    return { ok: false, status: 422, error: 'Field "ja.title" is required when providing "ja.source".' };
  }

  return {
    ok: true,
    value: {
      slug,
      kind,
      year,
      publishedDate,
      thumbnailPath,
      sortOrder,
      tags,
      en,
      ja,
    },
  };
}

function parsePatchPayload(
  raw: unknown,
  type: AdminContentType
): { ok: true; value: ParsedPatchPayload } | { ok: false; status: 400 | 422; error: string } {
  const allowedKeys = new Set([
    'expectedRevision',
    'expectedUpdatedAt',
    'thumbnailPath',
    'sortOrder',
    'en',
    'ja',
    ...(type === 'works' ? ['kind', 'year'] : ['publishedDate', 'tags']),
  ]);
  const cas = parseCasPayload(raw, allowedKeys);
  if (!cas.ok) return cas;
  const body = cas.body;

  let kind: WorkKind | undefined;
  let year: string | undefined;
  if (type === 'works') {
    if (body.kind !== undefined) {
      if (body.kind !== 'selected' && body.kind !== 'archive') {
        return { ok: false, status: 400, error: 'Field "kind" must be "selected" or "archive".' };
      }
      kind = body.kind;
    }
    if (body.year !== undefined) {
      const yearRes = validateNullableText(body.year, 'year', 32);
      if (!yearRes.ok || yearRes.value === null) {
        return { ok: false, status: 400, error: 'Field "year" must be a non-empty string (<= 32 chars).' };
      }
      year = yearRes.value;
    }
  }

  let publishedDate: string | undefined;
  let tags: ParsedTagSpec[] | undefined;
  if (type === 'notes') {
    if (body.publishedDate !== undefined) {
      const dateRes = parsePublishedDateInput(body.publishedDate);
      if (!dateRes.ok) return dateRes;
      publishedDate = dateRes.value;
    }
    if (body.tags !== undefined) {
      const tagsRes = parseTagsInput(body.tags);
      if (!tagsRes.ok) return tagsRes;
      tags = tagsRes.value;
    }
  }

  let thumbnailPath: string | null | undefined;
  if (body.thumbnailPath !== undefined) {
    const thumbRes = validateThumbnailInput(body.thumbnailPath);
    if (!thumbRes.ok) return thumbRes;
    thumbnailPath = thumbRes.value;
  }

  let sortOrder: number | undefined;
  if (body.sortOrder !== undefined) {
    if (typeof body.sortOrder !== 'number' || !Number.isSafeInteger(body.sortOrder)) {
      return { ok: false, status: 400, error: 'Field "sortOrder" must be an integer.' };
    }
    sortOrder = body.sortOrder;
  }

  let en: ParsedLocaleFields | undefined;
  if (body.en !== undefined) {
    const enRes = parseLocaleObject(body.en, 'en', type, false);
    if (!enRes.ok) return enRes;
    en = enRes.value;
  }

  let ja: ParsedLocaleFields | undefined;
  if (body.ja !== undefined) {
    const jaRes = parseLocaleObject(body.ja, 'ja', type, false);
    if (!jaRes.ok) return jaRes;
    ja = jaRes.value;
  }

  return {
    ok: true,
    value: {
      expectedRevision: cas.value.expectedRevision,
      expectedUpdatedAt: cas.value.expectedUpdatedAt,
      kind,
      year,
      publishedDate,
      thumbnailPath,
      sortOrder,
      tags,
      en,
      ja,
    },
  };
}

function isBodyNonEmpty(
  bodySource: string | null | undefined,
  bodyHtml: string | null | undefined,
  metaJson: string | null | undefined
): boolean {
  const meta = parseRenderedBodyMeta(metaJson);
  if (meta) {
    return meta.hasBody;
  }
  const candidate = bodySource ?? bodyHtml ?? '';
  if (!candidate || candidate.trim().length === 0) {
    return false;
  }
  const safe = stripHtmlToText(candidate);
  return safe.length > 0 || /<img\b/i.test(candidate);
}

function computeLocaleStatus(
  publishedFlag: boolean,
  publishAtSql: string | null,
  deletedAt: string | null,
  nowMs: number
): { status: PublicationStatus; isScheduledFuture: boolean; isLiveFlag: boolean } {
  if (!publishedFlag) {
    return { status: 'draft', isScheduledFuture: false, isLiveFlag: false };
  }
  if (publishAtSql) {
    const iso = formatTimestampIso(publishAtSql);
    const ms = iso ? Date.parse(iso) : Number.NaN;
    if (Number.isNaN(ms) || ms > nowMs) {
      return {
        status: 'scheduled',
        isScheduledFuture: true,
        isLiveFlag: false,
      };
    }
  }
  return {
    status: 'published',
    isScheduledFuture: false,
    isLiveFlag: deletedAt === null,
  };
}

function serializeAdminItem(row: AdminMetadataRow, type: AdminContentType, nowMs = Date.now()) {
  const deletedAtIso = formatTimestampIso(row.deleted_at);
  const enPublishedFlag = row.published === 1 && row.published_en === 1;
  const jaPublishedFlag = row.published === 1 && row.published_ja === 1;

  const enState = resolveAdminLocaleState(row, 'en', type);
  const jaState = resolveAdminLocaleState(row, 'ja', type);
  const enHasBody = isBodyNonEmpty(enState.effectiveSource, row.body_html, row.body_rendered_meta);
  const jaHasBody = isBodyNonEmpty(jaState.effectiveSource, row.body_html_ja, row.body_rendered_meta_ja);

  const enTiming = computeLocaleStatus(enPublishedFlag, row.publish_at, row.deleted_at, nowMs);
  const jaTiming = computeLocaleStatus(jaPublishedFlag, row.publish_at_ja, row.deleted_at, nowMs);

  const enHasBodylessWork =
    type === 'works' &&
    enState.hasLocalizedTitle &&
    row.body_html === null &&
    row.body_source === null;

  const enBase = {
    title: row.title.trim().length > 0 ? row.title.trim() : null,
    summary: row.summary && row.summary.trim().length > 0 ? row.summary : null,
    thumbnailAlt: row.thumbnail_alt && row.thumbnail_alt.trim().length > 0 ? row.thumbnail_alt : null,
    hasBody: enHasBody,
    format: enHasBody ? enState.effectiveFormat : null,
    published: enPublishedFlag,
    publishAt: formatTimestampIso(row.publish_at),
    status: enTiming.status,
    isLive: enTiming.isLiveFlag && (enHasBody || enHasBodylessWork),
  };

  const jaBase = {
    title: row.title_ja && row.title_ja.trim().length > 0 ? row.title_ja.trim() : null,
    summary: row.summary_ja && row.summary_ja.trim().length > 0 ? row.summary_ja : null,
    thumbnailAlt:
      row.thumbnail_alt_ja && row.thumbnail_alt_ja.trim().length > 0 ? row.thumbnail_alt_ja : null,
    hasBody: jaHasBody,
    format: jaHasBody ? jaState.effectiveFormat : null,
    published: jaPublishedFlag,
    publishAt: formatTimestampIso(row.publish_at_ja),
    status: jaTiming.status,
    isLive: jaTiming.isLiveFlag && jaHasBody,
  };

  const common = {
    id: row.id,
    type,
    slug: row.slug,
    thumbnailPath: normalizeThumbnailPath(row.thumbnail_path),
    sortOrder: row.sort_order,
    deletedAt: deletedAtIso,
    contentRevision: row.content_revision,
    createdAt: formatTimestampIso(row.created_at),
    updatedAt: row.updated_at,
  };

  if (type === 'works') {
    return {
      ...common,
      kind: row.kind ?? 'selected',
      year: row.year ?? '',
      en: {
        ...enBase,
        discipline: row.discipline && row.discipline.trim().length > 0 ? row.discipline : null,
      },
      ja: {
        ...jaBase,
        discipline: row.discipline_ja && row.discipline_ja.trim().length > 0 ? row.discipline_ja : null,
      },
    };
  }

  const rawTopics = row.topics_json ? (JSON.parse(row.topics_json) as Array<Record<string, unknown>>) : [];
  return {
    ...common,
    publishedDate: row.published_date ?? '',
    tags: rawTopics.map((topic) => ({
      slug: String(topic.slug ?? ''),
      label: String(topic.label ?? ''),
      labelJa: String(topic.labelJa ?? ''),
      published: topic.published === 1 || topic.published === true,
    })),
    en: {
      ...enBase,
      dateLabel: row.date_label && row.date_label.trim().length > 0 ? row.date_label : null,
    },
    ja: {
      ...jaBase,
      dateLabel: row.date_label_ja && row.date_label_ja.trim().length > 0 ? row.date_label_ja : null,
    },
  };
}

async function resolveAndPrepareTags(
  db: D1Database,
  tags: readonly ParsedTagSpec[]
): Promise<
  | { ok: true; topicInserts: D1PreparedStatement[]; slugs: string[] }
  | { ok: false; status: 422; error: string }
> {
  if (tags.length === 0) {
    return { ok: true, topicInserts: [], slugs: [] };
  }

  const placeholders = tags.map((_, idx) => `?${idx + 1}`).join(', ');
  const existingRes = await db
    .prepare(
      `SELECT slug, label, label_ja, description, description_ja, published FROM topics WHERE slug IN (${placeholders})`
    )
    .bind(...tags.map((t) => t.slug))
    .all<TopicRecord>();
  const existingMap = new Map((existingRes.results ?? []).map((row) => [row.slug, row]));

  const topicInserts: D1PreparedStatement[] = [];
  for (const tag of tags) {
    if (existingMap.has(tag.slug)) {
      continue;
    }
    if (!tag.fromObject || !tag.label) {
      return {
        ok: false,
        status: 422,
        error: `Unknown topic "${tag.slug}". Provide { slug, label } to create a new tag.`,
      };
    }
    const labelJa = tag.labelJa ?? tag.label;
    const description = tag.description ?? `Notes tagged ${tag.label}.`;
    const descriptionJa = tag.descriptionJa ?? `${labelJa} に関するノート。`;
    topicInserts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO topics (slug, label, label_ja, description, description_ja, published)
           VALUES (?1, ?2, ?3, ?4, ?5, 1)`
        )
        .bind(tag.slug, tag.label, labelJa, description, descriptionJa)
    );
  }

  return {
    ok: true,
    topicInserts,
    slugs: tags.map((t) => t.slug).sort(),
  };
}

async function renderOptionalLocaleBody(
  table: 'notes' | 'works',
  slug: string,
  locale: Locale,
  source: string | undefined,
  format: ContentFormat | undefined
): Promise<
  | {
      ok: true;
      present: boolean;
      html: string | null;
      source: string | null;
      format: ContentFormat;
      renderedHtml: string | null;
      metaJson: string | null;
      bytes: number;
    }
  | { ok: false; status: 422 | 500; error: string }
> {
  if (source === undefined || format === undefined) {
    return {
      ok: true,
      present: false,
      html: null,
      source: null,
      format: 'html',
      renderedHtml: null,
      metaJson: null,
      bytes: 0,
    };
  }

  const { beforeLabels, afterLabels } =
    table === 'works' ? getWorkOutlineLabels(slug, locale) : { beforeLabels: [], afterLabels: [] };
  const renderOpts: RenderContentOptions = {
    source,
    format,
    beforeLabels,
    afterLabels,
  };

  let rendered: Awaited<ReturnType<typeof renderContent>>;
  try {
    rendered = await renderContent(renderOpts);
  } catch {
    return { ok: false, status: 500, error: 'Failed to render body content.' };
  }

  const hasVisibleContent =
    rendered.safeHtml.length > 0 &&
    (stripHtmlToText(rendered.safeHtml).length > 0 || /<img\b/i.test(rendered.safeHtml));
  if (!hasVisibleContent) {
    return {
      ok: false,
      status: 422,
      error: `Refusing to save ${table} "${slug}" (${locale}): sanitized body is empty.`,
    };
  }

  const legacyHtml = rendered.safeHtml;
  const metaJson = JSON.stringify(buildRenderedBodyMeta(rendered, renderOpts, legacyHtml));
  const bytes =
    utf8ByteLength(source) +
    utf8ByteLength(format) +
    utf8ByteLength(legacyHtml) +
    utf8ByteLength(rendered.html) +
    utf8ByteLength(metaJson);

  return {
    ok: true,
    present: true,
    html: legacyHtml,
    source,
    format,
    renderedHtml: rendered.html,
    metaJson,
    bytes,
  };
}

async function handleAdminList(
  db: D1Database,
  type: AdminContentType,
  url: URL
): Promise<Response> {
  const table = TABLES[type];
  const includeDeletedRaw = url.searchParams.get('includeDeleted');
  const deletedParam = url.searchParams.get('deleted');
  let deletedMode: 'exclude' | 'only' | 'include' = 'exclude';
  if (deletedParam !== null) {
    if (deletedParam !== 'exclude' && deletedParam !== 'only' && deletedParam !== 'include') {
      return jsonResponse({ ok: false, error: 'Query param "deleted" must be "exclude", "only", or "include".' }, 400);
    }
    deletedMode = deletedParam;
  } else if (includeDeletedRaw !== null) {
    if (includeDeletedRaw === '1' || includeDeletedRaw === 'true') {
      deletedMode = 'include';
    } else if (includeDeletedRaw === '0' || includeDeletedRaw === 'false') {
      deletedMode = 'exclude';
    } else {
      return jsonResponse({ ok: false, error: 'Query param "includeDeleted" must be "1" or "0".' }, 400);
    }
  }

  const statusFilter = url.searchParams.get('status');
  if (statusFilter !== null && statusFilter !== 'draft' && statusFilter !== 'scheduled' && statusFilter !== 'published') {
    return jsonResponse({ ok: false, error: 'Query param "status" must be "draft", "scheduled", or "published".' }, 400);
  }

  const localeFilter = url.searchParams.get('locale');
  if (localeFilter !== null && localeFilter !== 'en' && localeFilter !== 'ja') {
    return jsonResponse({ ok: false, error: 'Query param "locale" must be "en" or "ja".' }, 400);
  }

  const slugParam = url.searchParams.get('slug');
  let slugFilter: string | null = null;
  if (slugParam !== null) {
    slugFilter = parseSlugParam(slugParam);
    if (!slugFilter) {
      return jsonResponse({ ok: false, error: 'Invalid query param "slug".' }, 400);
    }
  }

  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (deletedMode === 'exclude') {
    conditions.push('deleted_at IS NULL');
  } else if (deletedMode === 'only') {
    conditions.push('deleted_at IS NOT NULL');
  }
  if (slugFilter !== null) {
    binds.push(slugFilter);
    conditions.push(`slug = ?${binds.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy =
    table === 'works'
      ? "ORDER BY CASE kind WHEN 'selected' THEN 0 ELSE 1 END, sort_order ASC, id ASC"
      : 'ORDER BY published_date DESC, sort_order ASC, id DESC';

  const sql = buildSelectMetaSql(table, whereClause, orderBy);
  const stmt = binds.length > 0 ? db.prepare(sql).bind(...binds) : db.prepare(sql);
  const result = await stmt.all<AdminMetadataRow>();
  const nowMs = Date.now();
  let items = (result.results ?? []).map((row) => serializeAdminItem(row, type, nowMs));

  if (localeFilter !== null) {
    items = items.filter((item) => {
      const loc = item[localeFilter];
      if (statusFilter !== null) {
        return loc.status === statusFilter;
      }
      return loc.title !== null || loc.hasBody || loc.published;
    });
  } else if (statusFilter !== null) {
    items = items.filter((item) => item.en.status === statusFilter || item.ja.status === statusFilter);
  }

  return jsonResponse({
    ok: true,
    type,
    items,
    total: items.length,
  });
}

async function handleAdminGetMeta(
  db: D1Database,
  type: AdminContentType,
  slug: string
): Promise<Response> {
  const table = TABLES[type];
  const row = await db
    .prepare(buildSelectMetaSql(table, 'WHERE slug = ?1', 'LIMIT 1'))
    .bind(slug)
    .first<AdminMetadataRow>();
  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${type} "${slug}".` }, 404);
  }
  return jsonResponse({
    ok: true,
    type,
    item: serializeAdminItem(row, type),
  });
}

async function handleAdminCreate(
  request: Request,
  db: D1Database,
  type: AdminContentType
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415);
  }
  const bodyRead = await readBoundedJsonBody(request);
  if (!bodyRead.ok) {
    return jsonResponse({ ok: false, error: bodyRead.error }, bodyRead.status);
  }
  const parsed = parseCreatePayload(bodyRead.value, type);
  if (!parsed.ok) {
    return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
  }

  const payload = parsed.value;
  const table = TABLES[type];
  const existing = await db.prepare(`SELECT id FROM ${table} WHERE slug = ?1 LIMIT 1`).bind(payload.slug).first();
  if (existing) {
    return jsonResponse({ ok: false, error: `Article with slug "${payload.slug}" already exists.` }, 409);
  }

  const [enBody, jaBody] = await Promise.all([
    renderOptionalLocaleBody(table, payload.slug, 'en', payload.en?.source, payload.en?.format),
    renderOptionalLocaleBody(table, payload.slug, 'ja', payload.ja?.source, payload.ja?.format),
  ]);
  if (!enBody.ok) {
    return jsonResponse({ ok: false, error: enBody.error }, enBody.status);
  }
  if (!jaBody.ok) {
    return jsonResponse({ ok: false, error: jaBody.error }, jaBody.status);
  }

  const enTitle = payload.en?.title ?? '';
  const jaTitle = payload.ja?.title ?? null;
  const publishedEn = payload.en?.published === true ? 1 : 0;
  const publishedJa = payload.ja?.published === true ? 1 : 0;

  if (publishedEn === 1) {
    if (!enTitle) {
      return jsonResponse({ ok: false, error: 'Cannot publish English locale without a non-empty title.' }, 422);
    }
    if (type === 'notes' && !enBody.present) {
      return jsonResponse({ ok: false, error: 'Cannot publish English Note without body content.' }, 422);
    }
  }
  if (publishedJa === 1) {
    if (!jaTitle || !jaBody.present) {
      return jsonResponse(
        { ok: false, error: 'Cannot publish Japanese locale without both "ja.title" and "ja.source" body.' },
        422
      );
    }
  }

  const rowPublished = publishedEn === 1 || publishedJa === 1 ? 1 : 0;
  const publishAtEn = payload.en?.publishAt ?? null;
  const publishAtJa = payload.ja?.publishAt ?? null;
  const thumbnailPath = payload.thumbnailPath ?? null;
  const sortOrder = payload.sortOrder ?? 0;

  let tagOps: { topicInserts: D1PreparedStatement[]; slugs: string[] } = { topicInserts: [], slugs: [] };
  if (type === 'notes' && payload.tags) {
    const resolvedTags = await resolveAndPrepareTags(db, payload.tags);
    if (!resolvedTags.ok) {
      return jsonResponse({ ok: false, error: resolvedTags.error }, resolvedTags.status);
    }
    tagOps = { topicInserts: resolvedTags.topicInserts, slugs: resolvedTags.slugs };
  }

  const estimatedBytes =
    utf8ByteLength(payload.slug) +
    utf8ByteLength(enTitle) +
    utf8ByteLength(jaTitle ?? '') +
    utf8ByteLength(payload.en?.summary ?? '') +
    utf8ByteLength(payload.ja?.summary ?? '') +
    utf8ByteLength(thumbnailPath ?? '') +
    utf8ByteLength(payload.en?.thumbnailAlt ?? '') +
    utf8ByteLength(payload.ja?.thumbnailAlt ?? '') +
    enBody.bytes +
    jaBody.bytes +
    256;
  if (estimatedBytes > MAX_D1_ROW_BYTES) {
    return jsonResponse(
      { ok: false, error: `Row payload exceeds D1 safe row budget (${estimatedBytes} bytes > ${MAX_D1_ROW_BYTES} bytes).` },
      413
    );
  }

  try {
    if (table === 'works') {
      const kind = payload.kind ?? 'selected';
      const year = payload.year ?? String(new Date().getUTCFullYear());
      await db
        .prepare(
          `INSERT INTO works (
            slug, kind, title, discipline, year, thumbnail_path, summary, thumbnail_alt,
            body_html, body_source, body_format, body_rendered_html, body_rendered_meta,
            title_ja, discipline_ja, summary_ja, thumbnail_alt_ja,
            body_html_ja, body_source_ja, body_format_ja, body_rendered_html_ja, body_rendered_meta_ja,
            sort_order, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, content_revision
          ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
            ?9, ?10, ?11, ?12, ?13,
            ?14, ?15, ?16, ?17,
            ?18, ?19, ?20, ?21, ?22,
            ?23, ?24, ?25, ?26, ?27, ?28, NULL, 1
          )`
        )
        .bind(
          payload.slug,
          kind,
          enTitle,
          payload.en?.discipline ?? null,
          year,
          thumbnailPath,
          payload.en?.summary ?? null,
          payload.en?.thumbnailAlt ?? null,
          enBody.html,
          enBody.source,
          enBody.format,
          enBody.renderedHtml,
          enBody.metaJson,
          jaTitle,
          payload.ja?.discipline ?? null,
          payload.ja?.summary ?? null,
          payload.ja?.thumbnailAlt ?? null,
          jaBody.html,
          jaBody.source,
          jaBody.format,
          jaBody.renderedHtml,
          jaBody.metaJson,
          sortOrder,
          rowPublished,
          publishedEn,
          publishedJa,
          publishAtEn,
          publishAtJa
        )
        .run();
    } else {
      const publishedDate = payload.publishedDate ?? new Date().toISOString().slice(0, 10);
      const insertNoteStmt = db
        .prepare(
          `INSERT INTO notes (
            slug, published_date, date_label, title, summary, thumbnail_path, thumbnail_alt,
            body_html, body_source, body_format, body_rendered_html, body_rendered_meta,
            date_label_ja, title_ja, summary_ja, thumbnail_alt_ja,
            body_html_ja, body_source_ja, body_format_ja, body_rendered_html_ja, body_rendered_meta_ja,
            sort_order, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, content_revision
          ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7,
            ?8, ?9, ?10, ?11, ?12,
            ?13, ?14, ?15, ?16,
            ?17, ?18, ?19, ?20, ?21,
            ?22, ?23, ?24, ?25, ?26, ?27, NULL, 1
          )`
        )
        .bind(
          payload.slug,
          publishedDate,
          payload.en?.dateLabel ?? null,
          enTitle,
          payload.en?.summary ?? null,
          thumbnailPath,
          payload.en?.thumbnailAlt ?? null,
          enBody.html ?? '',
          enBody.source,
          enBody.format,
          enBody.renderedHtml,
          enBody.metaJson,
          payload.ja?.dateLabel ?? null,
          jaTitle,
          payload.ja?.summary ?? null,
          payload.ja?.thumbnailAlt ?? null,
          jaBody.html,
          jaBody.source,
          jaBody.format,
          jaBody.renderedHtml,
          jaBody.metaJson,
          sortOrder,
          rowPublished,
          publishedEn,
          publishedJa,
          publishAtEn,
          publishAtJa
        );

      const batchStmts: D1PreparedStatement[] = [
        ...tagOps.topicInserts,
        insertNoteStmt,
        ...tagOps.slugs.map((topicSlug) =>
          db
            .prepare(
              `INSERT INTO note_topics (note_id, topic_slug)
               SELECT id, ?2 FROM notes WHERE slug = ?1`
            )
            .bind(payload.slug, topicSlug)
        ),
      ];
      await db.batch(batchStmts);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE constraint failed/i.test(msg)) {
      return jsonResponse({ ok: false, error: `Article with slug "${payload.slug}" already exists.` }, 409);
    }
    throw err;
  }

  const created = await db
    .prepare(buildSelectMetaSql(table, 'WHERE slug = ?1', 'LIMIT 1'))
    .bind(payload.slug)
    .first<AdminMetadataRow>();
  if (!created) {
    return jsonResponse({ ok: false, error: 'Failed to load created article.' }, 500);
  }

  return jsonResponse(
    {
      ok: true,
      type,
      slug: created.slug,
      contentRevision: created.content_revision,
      updatedAt: created.updated_at,
      item: serializeAdminItem(created, type),
    },
    201
  );
}

async function handleAdminPatchMeta(
  request: Request,
  db: D1Database,
  type: AdminContentType,
  slug: string
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415);
  }
  const bodyRead = await readBoundedJsonBody(request);
  if (!bodyRead.ok) {
    return jsonResponse({ ok: false, error: bodyRead.error }, bodyRead.status);
  }
  const parsed = parsePatchPayload(bodyRead.value, type);
  if (!parsed.ok) {
    return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
  }

  const payload = parsed.value;
  const table = TABLES[type];
  const row = await db
    .prepare(buildSelectMetaSql(table, 'WHERE slug = ?1', 'LIMIT 1'))
    .bind(slug)
    .first<AdminMetadataRow>();
  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${type} "${slug}".` }, 404);
  }

  if (row.deleted_at !== null) {
    return jsonResponse(
      {
        ok: false,
        error: `Article ${type} "${row.slug}" is deleted; restore it before updating metadata.`,
        deletedAt: formatTimestampIso(row.deleted_at),
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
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

  const nextTitleEn = payload.en?.title !== undefined ? (payload.en.title ?? '') : row.title;
  const nextTitleJa = payload.ja?.title !== undefined ? payload.ja.title : row.title_ja;
  if (nextTitleEn.trim().length === 0 && !(nextTitleJa && nextTitleJa.trim().length > 0)) {
    return jsonResponse(
      { ok: false, error: 'Cannot clear the only remaining title across locales.' },
      422
    );
  }

  const currentPublishedEn = row.published === 1 && row.published_en === 1 ? 1 : 0;
  const currentPublishedJa = row.published === 1 && row.published_ja === 1 ? 1 : 0;
  const nextPublishedEn =
    payload.en?.published !== undefined ? (payload.en.published ? 1 : 0) : currentPublishedEn;
  const nextPublishedJa =
    payload.ja?.published !== undefined ? (payload.ja.published ? 1 : 0) : currentPublishedJa;
  const nextPublished = nextPublishedEn === 1 || nextPublishedJa === 1 ? 1 : 0;

  const enState = resolveAdminLocaleState(row, 'en', type);
  const jaState = resolveAdminLocaleState(row, 'ja', type);
  const enHasBody = isBodyNonEmpty(enState.effectiveSource, row.body_html, row.body_rendered_meta);
  const jaHasBody = isBodyNonEmpty(jaState.effectiveSource, row.body_html_ja, row.body_rendered_meta_ja);

  if (nextPublishedEn === 1) {
    if (nextTitleEn.trim().length === 0) {
      return jsonResponse(
        { ok: false, error: 'English title is required while English locale is published.' },
        422
      );
    }
    if (type === 'notes' && !enHasBody) {
      return jsonResponse(
        { ok: false, error: 'Cannot publish English Note without body content.' },
        422
      );
    }
    if (type === 'works' && !enHasBody && !(row.body_html === null && row.body_source === null)) {
      return jsonResponse(
        { ok: false, error: 'Cannot publish English Work with empty body content.' },
        422
      );
    }
  }

  if (nextPublishedJa === 1) {
    if (!(nextTitleJa && nextTitleJa.trim().length > 0)) {
      return jsonResponse(
        { ok: false, error: 'Japanese title is required while Japanese locale is published.' },
        422
      );
    }
    if (!jaHasBody) {
      return jsonResponse(
        { ok: false, error: 'Cannot publish Japanese locale without body content.' },
        422
      );
    }
  }

  const nextSummaryEn = payload.en?.summary !== undefined ? payload.en.summary : row.summary;
  const nextSummaryJa = payload.ja?.summary !== undefined ? payload.ja.summary : row.summary_ja;
  const nextThumbPath = payload.thumbnailPath !== undefined ? payload.thumbnailPath : row.thumbnail_path;
  const nextThumbAltEn =
    payload.en?.thumbnailAlt !== undefined ? payload.en.thumbnailAlt : row.thumbnail_alt;
  const nextThumbAltJa =
    payload.ja?.thumbnailAlt !== undefined ? payload.ja.thumbnailAlt : row.thumbnail_alt_ja;
  const nextPublishAtEn = payload.en?.publishAt !== undefined ? payload.en.publishAt : row.publish_at;
  const nextPublishAtJa = payload.ja?.publishAt !== undefined ? payload.ja.publishAt : row.publish_at_ja;
  const nextSortOrder = payload.sortOrder !== undefined ? payload.sortOrder : row.sort_order;

  let tagsChanged = false;
  let tagOps: { topicInserts: D1PreparedStatement[]; slugs: string[] } = { topicInserts: [], slugs: [] };
  if (type === 'notes' && payload.tags !== undefined) {
    const resolvedTags = await resolveAndPrepareTags(db, payload.tags);
    if (!resolvedTags.ok) {
      return jsonResponse({ ok: false, error: resolvedTags.error }, resolvedTags.status);
    }
    tagOps = { topicInserts: resolvedTags.topicInserts, slugs: resolvedTags.slugs };
    const currentTopics = row.topics_json
      ? (JSON.parse(row.topics_json) as Array<{ slug: string }>).map((t) => t.slug).sort()
      : [];
    tagsChanged =
      currentTopics.length !== tagOps.slugs.length ||
      currentTopics.some((slugItem, idx) => slugItem !== tagOps.slugs[idx]);
  }

  const nextKind = payload.kind !== undefined ? payload.kind : row.kind ?? 'selected';
  const nextYear = payload.year !== undefined ? payload.year : row.year ?? '';
  const nextDisciplineEn =
    payload.en?.discipline !== undefined ? payload.en.discipline : row.discipline ?? null;
  const nextDisciplineJa =
    payload.ja?.discipline !== undefined ? payload.ja.discipline : row.discipline_ja ?? null;

  const nextPublishedDate =
    payload.publishedDate !== undefined ? payload.publishedDate : row.published_date ?? '';
  const nextDateLabelEn =
    payload.en?.dateLabel !== undefined ? payload.en.dateLabel : row.date_label ?? null;
  const nextDateLabelJa =
    payload.ja?.dateLabel !== undefined ? payload.ja.dateLabel : row.date_label_ja ?? null;

  const commonUnchanged =
    nextTitleEn === row.title &&
    nextTitleJa === row.title_ja &&
    nextSummaryEn === row.summary &&
    nextSummaryJa === row.summary_ja &&
    nextThumbPath === row.thumbnail_path &&
    nextThumbAltEn === row.thumbnail_alt &&
    nextThumbAltJa === row.thumbnail_alt_ja &&
    nextSortOrder === row.sort_order &&
    nextPublished === row.published &&
    nextPublishedEn === row.published_en &&
    nextPublishedJa === row.published_ja &&
    nextPublishAtEn === row.publish_at &&
    nextPublishAtJa === row.publish_at_ja;

  const typeUnchanged =
    type === 'works'
      ? nextKind === row.kind &&
        nextYear === row.year &&
        nextDisciplineEn === row.discipline &&
        nextDisciplineJa === row.discipline_ja
      : nextPublishedDate === row.published_date &&
        nextDateLabelEn === row.date_label &&
        nextDateLabelJa === row.date_label_ja &&
        !tagsChanged;

  if (commonUnchanged && typeUnchanged) {
    return jsonResponse({
      ok: true,
      unchanged: true,
      type,
      slug: row.slug,
      contentRevision: row.content_revision,
      updatedAt: row.updated_at,
      item: serializeAdminItem(row, type),
    });
  }

  const deltaBytes =
    utf8ByteLength(nextTitleEn) -
    utf8ByteLength(row.title) +
    utf8ByteLength(nextTitleJa ?? '') -
    utf8ByteLength(row.title_ja ?? '') +
    utf8ByteLength(nextSummaryEn ?? '') -
    utf8ByteLength(row.summary ?? '') +
    utf8ByteLength(nextSummaryJa ?? '') -
    utf8ByteLength(row.summary_ja ?? '') +
    utf8ByteLength(nextThumbPath ?? '') -
    utf8ByteLength(row.thumbnail_path ?? '') +
    utf8ByteLength(nextThumbAltEn ?? '') -
    utf8ByteLength(row.thumbnail_alt ?? '') +
    utf8ByteLength(nextThumbAltJa ?? '') -
    utf8ByteLength(row.thumbnail_alt_ja ?? '') +
    (type === 'works'
      ? utf8ByteLength(nextDisciplineEn ?? '') -
        utf8ByteLength(row.discipline ?? '') +
        utf8ByteLength(nextDisciplineJa ?? '') -
        utf8ByteLength(row.discipline_ja ?? '')
      : utf8ByteLength(nextDateLabelEn ?? '') -
        utf8ByteLength(row.date_label ?? '') +
        utf8ByteLength(nextDateLabelJa ?? '') -
        utf8ByteLength(row.date_label_ja ?? ''));

  const totalRowBytes = Number(row.row_bytes ?? 0) + deltaBytes;
  if (totalRowBytes > MAX_D1_ROW_BYTES) {
    return jsonResponse(
      {
        ok: false,
        error: `Row payload exceeds D1 safe row budget (${totalRowBytes} bytes > ${MAX_D1_ROW_BYTES} bytes).`,
      },
      413
    );
  }

  let updated: UpdatedRow | null = null;

  if (table === 'works') {
    updated = await db
      .prepare(
        `UPDATE works
         SET kind = ?1,
             year = ?2,
             title = ?3,
             discipline = ?4,
             summary = ?5,
             thumbnail_path = ?6,
             thumbnail_alt = ?7,
             title_ja = ?8,
             discipline_ja = ?9,
             summary_ja = ?10,
             thumbnail_alt_ja = ?11,
             sort_order = ?12,
             published = ?13,
             published_en = ?14,
             published_ja = ?15,
             publish_at = ?16,
             publish_at_ja = ?17,
             content_revision = content_revision + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?18 AND content_revision = ?19 AND updated_at = ?20 AND deleted_at IS NULL
         RETURNING id, slug, content_revision, updated_at`
      )
      .bind(
        nextKind,
        nextYear,
        nextTitleEn,
        nextDisciplineEn,
        nextSummaryEn,
        nextThumbPath,
        nextThumbAltEn,
        nextTitleJa,
        nextDisciplineJa,
        nextSummaryJa,
        nextThumbAltJa,
        nextSortOrder,
        nextPublished,
        nextPublishedEn,
        nextPublishedJa,
        nextPublishAtEn,
        nextPublishAtJa,
        row.id,
        row.content_revision,
        row.updated_at
      )
      .first<UpdatedRow>();
  } else if (!tagsChanged) {
    updated = await db
      .prepare(
        `UPDATE notes
         SET published_date = ?1,
             date_label = ?2,
             title = ?3,
             summary = ?4,
             thumbnail_path = ?5,
             thumbnail_alt = ?6,
             date_label_ja = ?7,
             title_ja = ?8,
             summary_ja = ?9,
             thumbnail_alt_ja = ?10,
             sort_order = ?11,
             published = ?12,
             published_en = ?13,
             published_ja = ?14,
             publish_at = ?15,
             publish_at_ja = ?16,
             content_revision = content_revision + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?17 AND content_revision = ?18 AND updated_at = ?19 AND deleted_at IS NULL
         RETURNING id, slug, content_revision, updated_at`
      )
      .bind(
        nextPublishedDate,
        nextDateLabelEn,
        nextTitleEn,
        nextSummaryEn,
        nextThumbPath,
        nextThumbAltEn,
        nextDateLabelJa,
        nextTitleJa,
        nextSummaryJa,
        nextThumbAltJa,
        nextSortOrder,
        nextPublished,
        nextPublishedEn,
        nextPublishedJa,
        nextPublishAtEn,
        nextPublishAtJa,
        row.id,
        row.content_revision,
        row.updated_at
      )
      .first<UpdatedRow>();
  } else {
    const mutationToken = crypto.randomUUID();
    const expectedNextRevision = row.content_revision + 1;
    const updateStmt = db
      .prepare(
        `UPDATE notes
         SET published_date = ?1,
             date_label = ?2,
             title = ?3,
             summary = ?4,
             thumbnail_path = ?5,
             thumbnail_alt = ?6,
             date_label_ja = ?7,
             title_ja = ?8,
             summary_ja = ?9,
             thumbnail_alt_ja = ?10,
             sort_order = ?11,
             published = ?12,
             published_en = ?13,
             published_ja = ?14,
             publish_at = ?15,
             publish_at_ja = ?16,
             mutation_token = ?17,
             content_revision = content_revision + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?18 AND content_revision = ?19 AND updated_at = ?20 AND deleted_at IS NULL
         RETURNING id, slug, content_revision, updated_at`
      )
      .bind(
        nextPublishedDate,
        nextDateLabelEn,
        nextTitleEn,
        nextSummaryEn,
        nextThumbPath,
        nextThumbAltEn,
        nextDateLabelJa,
        nextTitleJa,
        nextSummaryJa,
        nextThumbAltJa,
        nextSortOrder,
        nextPublished,
        nextPublishedEn,
        nextPublishedJa,
        nextPublishAtEn,
        nextPublishAtJa,
        mutationToken,
        row.id,
        row.content_revision,
        row.updated_at
      );

    // Guard tag writes with the unique mutation_token + incremented revision so a CAS race never mutates note_topics.
    const deleteTagsStmt = db
      .prepare(
        `DELETE FROM note_topics
         WHERE note_id = ?1
           AND EXISTS (
             SELECT 1 FROM notes
             WHERE id = ?1 AND content_revision = ?2 AND mutation_token = ?3
           )`
      )
      .bind(row.id, expectedNextRevision, mutationToken);

    const insertTagStmts = tagOps.slugs.map((topicSlug) =>
      db
        .prepare(
          `INSERT INTO note_topics (note_id, topic_slug)
           SELECT id, ?2 FROM notes
           WHERE id = ?1 AND content_revision = ?3 AND mutation_token = ?4`
        )
        .bind(row.id, topicSlug, expectedNextRevision, mutationToken)
    );

    const batchResults = await db.batch([
      ...tagOps.topicInserts,
      updateStmt,
      deleteTagsStmt,
      ...insertTagStmts,
    ]);
    const updateIdx = tagOps.topicInserts.length;
    updated = ((batchResults[updateIdx]?.results ?? [])[0] as UpdatedRow | undefined) ?? null;
  }

  if (!updated) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${type} "${row.slug}": row was modified concurrently.`,
      },
      409
    );
  }

  const refreshed = await db
    .prepare(buildSelectMetaSql(table, 'WHERE id = ?1', 'LIMIT 1'))
    .bind(row.id)
    .first<AdminMetadataRow>();

  return jsonResponse({
    ok: true,
    unchanged: false,
    type,
    slug: updated.slug,
    contentRevision: updated.content_revision,
    updatedAt: updated.updated_at,
    item: refreshed ? serializeAdminItem(refreshed, type) : undefined,
  });
}

async function handleAdminSoftDelete(
  request: Request,
  db: D1Database,
  type: AdminContentType,
  slug: string
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415);
  }
  const bodyRead = await readBoundedJsonBody(request);
  if (!bodyRead.ok) {
    return jsonResponse({ ok: false, error: bodyRead.error }, bodyRead.status);
  }
  const parsed = parseCasPayload(bodyRead.value);
  if (!parsed.ok) {
    return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
  }

  const table = TABLES[type];
  const row = await db
    .prepare(buildSelectMetaSql(table, 'WHERE slug = ?1', 'LIMIT 1'))
    .bind(slug)
    .first<AdminMetadataRow>();
  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${type} "${slug}".` }, 404);
  }

  if (row.content_revision !== parsed.value.expectedRevision) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${type} "${row.slug}": expected revision ${parsed.value.expectedRevision}, found ${row.content_revision}.`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }
  if (parsed.value.expectedUpdatedAt !== undefined && row.updated_at !== parsed.value.expectedUpdatedAt) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${type} "${row.slug}": expected updated_at "${parsed.value.expectedUpdatedAt}", found "${row.updated_at}".`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }

  if (row.deleted_at !== null) {
    return jsonResponse({
      ok: true,
      unchanged: true,
      type,
      slug: row.slug,
      deletedAt: formatTimestampIso(row.deleted_at),
      contentRevision: row.content_revision,
      updatedAt: row.updated_at,
      item: serializeAdminItem(row, type),
    });
  }

  const updated = await db
    .prepare(
      `UPDATE ${table}
       SET deleted_at = CURRENT_TIMESTAMP,
           content_revision = content_revision + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?1 AND content_revision = ?2 AND updated_at = ?3 AND deleted_at IS NULL
       RETURNING id, slug, content_revision, updated_at`
    )
    .bind(row.id, row.content_revision, row.updated_at)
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

  const refreshed = await db
    .prepare(buildSelectMetaSql(table, 'WHERE id = ?1', 'LIMIT 1'))
    .bind(row.id)
    .first<AdminMetadataRow>();

  return jsonResponse({
    ok: true,
    unchanged: false,
    type,
    slug: updated.slug,
    deletedAt: refreshed ? formatTimestampIso(refreshed.deleted_at) : null,
    contentRevision: updated.content_revision,
    updatedAt: updated.updated_at,
    item: refreshed ? serializeAdminItem(refreshed, type) : undefined,
  });
}

async function handleAdminRestore(
  request: Request,
  db: D1Database,
  type: AdminContentType,
  slug: string
): Promise<Response> {
  if (!isJsonContentType(request)) {
    return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415);
  }
  const bodyRead = await readBoundedJsonBody(request);
  if (!bodyRead.ok) {
    return jsonResponse({ ok: false, error: bodyRead.error }, bodyRead.status);
  }
  const parsed = parseCasPayload(bodyRead.value);
  if (!parsed.ok) {
    return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
  }

  const table = TABLES[type];
  const row = await db
    .prepare(buildSelectMetaSql(table, 'WHERE slug = ?1', 'LIMIT 1'))
    .bind(slug)
    .first<AdminMetadataRow>();
  if (!row) {
    return jsonResponse({ ok: false, error: `Article not found: ${type} "${slug}".` }, 404);
  }

  if (row.content_revision !== parsed.value.expectedRevision) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${type} "${row.slug}": expected revision ${parsed.value.expectedRevision}, found ${row.content_revision}.`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }
  if (parsed.value.expectedUpdatedAt !== undefined && row.updated_at !== parsed.value.expectedUpdatedAt) {
    return jsonResponse(
      {
        ok: false,
        error: `Concurrency conflict on ${type} "${row.slug}": expected updated_at "${parsed.value.expectedUpdatedAt}", found "${row.updated_at}".`,
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }

  if (row.deleted_at === null) {
    return jsonResponse({
      ok: true,
      unchanged: true,
      type,
      slug: row.slug,
      deletedAt: null,
      contentRevision: row.content_revision,
      updatedAt: row.updated_at,
      item: serializeAdminItem(row, type),
    });
  }

  const updated = await db
    .prepare(
      `UPDATE ${table}
       SET deleted_at = NULL,
           content_revision = content_revision + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?1 AND content_revision = ?2 AND updated_at = ?3 AND deleted_at IS NOT NULL
       RETURNING id, slug, content_revision, updated_at`
    )
    .bind(row.id, row.content_revision, row.updated_at)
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

  const refreshed = await db
    .prepare(buildSelectMetaSql(table, 'WHERE id = ?1', 'LIMIT 1'))
    .bind(row.id)
    .first<AdminMetadataRow>();

  return jsonResponse({
    ok: true,
    unchanged: false,
    type,
    slug: updated.slug,
    deletedAt: null,
    contentRevision: updated.content_revision,
    updatedAt: updated.updated_at,
    item: refreshed ? serializeAdminItem(refreshed, type) : undefined,
  });
}

async function handleAdminGet(
  db: D1Database,
  type: AdminContentType,
  slug: string,
  locale: Locale
): Promise<Response> {
  const table = TABLES[type];
  const row = await db.prepare(buildSelectRowSql(table, locale)).bind(slug).first<AdminRow>();
  if (!row || row.deleted_at !== null) {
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

  if (row.deleted_at !== null) {
    return jsonResponse(
      {
        ok: false,
        error: `Article ${type} "${row.slug}" is deleted; restore it before updating body content.`,
        deletedAt: formatTimestampIso(row.deleted_at),
        currentRevision: row.content_revision,
        currentUpdatedAt: row.updated_at,
      },
      409
    );
  }

  const state = resolveAdminLocaleState(row, locale, table);
  if (!state.hasLocalizedTitle) {
    return jsonResponse(
      { ok: false, error: `Localized title not found: ${type} "${row.slug}" (${locale}).` },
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
       WHERE id = ?6 AND content_revision = ?7 AND updated_at = ?8 AND deleted_at IS NULL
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

async function handleAdminTopicsList(db: D1Database): Promise<Response> {
  const result = await db
    .prepare('SELECT slug, label, label_ja, description, description_ja, published FROM topics ORDER BY slug ASC')
    .all<TopicRecord>();
  const topics = (result.results ?? []).map((t) => ({
    slug: t.slug,
    label: t.label,
    labelJa: t.label_ja,
    description: t.description,
    descriptionJa: t.description_ja,
    published: t.published === 1,
  }));
  return jsonResponse({ ok: true, topics });
}

function decodeSlugSegment(encoded: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  return parseSlugParam(decoded);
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

      const url = new URL(request.url);
      if (
        authResult.principal === 'ai-notes' &&
        !isAllowedForAiServiceToken(url.pathname, request.method)
      ) {
        return jsonResponse({ ok: false, error: 'Forbidden.' }, 403);
      }

      if (url.pathname === '/api/admin/media') {
        if (request.method !== 'POST') {
          return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
            Allow: 'POST',
          });
        }
        return await handleMediaUpload(request, configResult.db);
      }

      if (url.pathname === '/api/admin/topics') {
        if (request.method !== 'GET') {
          return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
            Allow: 'GET',
          });
        }
        return await handleAdminTopicsList(configResult.db);
      }

      const collectionMatch = /^\/api\/admin\/(notes|works)$/.exec(url.pathname);
      if (collectionMatch) {
        const type = collectionMatch[1] as AdminContentType;
        if (request.method === 'GET') {
          return await handleAdminList(configResult.db, type, url);
        }
        if (request.method === 'POST') {
          return await handleAdminCreate(request, configResult.db, type);
        }
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
          Allow: 'GET, POST',
        });
      }

      const actionMatch = /^\/api\/admin\/(notes|works)\/([^/]+)\/(meta|restore)$/.exec(url.pathname);
      if (actionMatch) {
        const type = actionMatch[1] as AdminContentType;
        const slug = decodeSlugSegment(actionMatch[2]);
        if (!slug) {
          return jsonResponse({ ok: false, error: 'Invalid article slug.' }, 400);
        }
        const action = actionMatch[3];
        if (action === 'restore') {
          if (request.method !== 'POST') {
            return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
              Allow: 'POST',
            });
          }
          return await handleAdminRestore(request, configResult.db, type, slug);
        }
        if (request.method === 'GET') {
          return await handleAdminGetMeta(configResult.db, type, slug);
        }
        if (request.method === 'PATCH') {
          return await handleAdminPatchMeta(request, configResult.db, type, slug);
        }
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
          Allow: 'GET, PATCH',
        });
      }

      const itemMatch = /^\/api\/admin\/(notes|works)\/([^/]+)$/.exec(url.pathname);
      if (!itemMatch) {
        return jsonResponse({ ok: false, error: 'Not found.' }, 404);
      }

      const type = itemMatch[1] as AdminContentType;
      const slug = decodeSlugSegment(itemMatch[2]);
      if (!slug) {
        return jsonResponse({ ok: false, error: 'Invalid article slug.' }, 400);
      }

      const hasLocaleQuery = url.searchParams.has('locale');
      if (hasLocaleQuery) {
        const localeResult = parseLocaleParam(url);
        if (!localeResult.ok) {
          return jsonResponse({ ok: false, error: localeResult.error }, 400);
        }
        if (request.method === 'GET') {
          return await handleAdminGet(configResult.db, type, slug, localeResult.locale);
        }
        if (request.method === 'PUT') {
          return await handleAdminPut(request, configResult.db, type, slug, localeResult.locale);
        }
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
          Allow: 'GET, PUT',
        });
      }

      if (request.method === 'PATCH') {
        return await handleAdminPatchMeta(request, configResult.db, type, slug);
      }
      if (request.method === 'DELETE') {
        return await handleAdminSoftDelete(request, configResult.db, type, slug);
      }
      if (request.method === 'GET') {
        return jsonResponse({ ok: false, error: 'Query param "locale" must be "en" or "ja".' }, 400);
      }

      return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, {
        Allow: 'GET, PUT, PATCH, DELETE',
      });
    } catch {
      return jsonResponse({ ok: false, error: 'Internal server error.' }, 500);
    }
  });

  return admin;
}
