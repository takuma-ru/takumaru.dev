const MAX_UPLOAD_BYTES = 1024 * 1024;
const MAX_DIMENSION = 16_384;
const MAX_PIXELS = 40_000_000;
const ID_RE = /^[0-9a-f]{64}$/;
const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

type MediaType = 'image/jpeg' | 'image/png' | 'image/webp';

interface ImageDimensions {
  readonly width: number;
  readonly height: number;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function validDimensions(width: number, height: number): ImageDimensions | null {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    width * height > MAX_PIXELS
  ) {
    return null;
  }
  return { width, height };
}

function pngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a ||
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return validDimensions(view.getUint32(16), view.getUint32(20));
}

function jpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const sofMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (sofMarkers.has(marker)) {
      if (segmentLength < 7) return null;
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      return validDimensions(width, height);
    }
    offset += segmentLength;
  }
  return null;
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function webpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (
    bytes.length < 20 ||
    bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.length) return null;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = view.getUint32(offset + 4, true);
    const dataOffset = offset + 8;
    const paddedSize = size + (size & 1);
    if (dataOffset + paddedSize > bytes.length) return null;
    if (type === 'VP8X') {
      if (size < 10) return null;
      return validDimensions(readUint24LE(bytes, dataOffset + 4) + 1, readUint24LE(bytes, dataOffset + 7) + 1);
    }
    if (type === 'VP8 ' && size >= 10) {
      if (bytes[dataOffset + 3] !== 0x9d || bytes[dataOffset + 4] !== 0x01 || bytes[dataOffset + 5] !== 0x2a) {
        return null;
      }
      const width = ((bytes[dataOffset + 6] | (bytes[dataOffset + 7] << 8)) & 0x3fff);
      const height = ((bytes[dataOffset + 8] | (bytes[dataOffset + 9] << 8)) & 0x3fff);
      return validDimensions(width, height);
    }
    if (type === 'VP8L' && size >= 5 && bytes[dataOffset] === 0x2f) {
      const b1 = bytes[dataOffset + 1];
      const b2 = bytes[dataOffset + 2];
      const b3 = bytes[dataOffset + 3];
      const b4 = bytes[dataOffset + 4];
      const width = 1 + b1 + ((b2 & 0x3f) << 8);
      const height = 1 + (b2 >> 6) + (b3 << 2) + ((b4 & 0x0f) << 10);
      return validDimensions(width, height);
    }
    offset = dataOffset + paddedSize;
  }
  return null;
}

function sniffImage(bytes: Uint8Array, mediaType: MediaType): ImageDimensions | null {
  if (mediaType === 'image/png') return pngDimensions(bytes);
  if (mediaType === 'image/jpeg') return jpegDimensions(bytes);
  return webpDimensions(bytes);
}

async function readBoundedBody(request: Request): Promise<Uint8Array | null> {
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_UPLOAD_BYTES) return null;
  }
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_UPLOAD_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total === 0) return null;
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function handleMediaUpload(request: Request, db: D1Database): Promise<Response> {
  if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
  const rawType = request.headers.get('content-type')?.trim().toLowerCase() ?? '';
  const mediaType = rawType.split(';', 1)[0].trim();
  if (!MEDIA_TYPES.has(mediaType) || rawType !== mediaType) {
    return jsonResponse({ ok: false, error: 'Unsupported image type.' }, 415);
  }
  if (request.headers.get('content-encoding') && request.headers.get('content-encoding')?.toLowerCase() !== 'identity') {
    return jsonResponse({ ok: false, error: 'Unsupported content encoding.' }, 415);
  }
  const bytes = await readBoundedBody(request);
  if (!bytes) return jsonResponse({ ok: false, error: 'Image body is empty or exceeds 1 MiB.' }, 413);
  const dimensions = sniffImage(bytes, mediaType as MediaType);
  if (!dimensions) return jsonResponse({ ok: false, error: 'Invalid image data or dimensions.' }, 415);

  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  try {
    await db.prepare(
      `INSERT INTO admin_media (id, media_type, width, height, data)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    ).bind(id, mediaType, dimensions.width, dimensions.height, bytes).run();
  } catch {
    return jsonResponse({ ok: false, error: 'Media storage unavailable.' }, 503);
  }
  return jsonResponse({
    ok: true,
    id,
    thumbnailPath: `/media/${id}`,
    mediaType,
    width: dimensions.width,
    height: dimensions.height,
    size: bytes.byteLength,
  });
}

interface PublicMediaRow {
  media_type: string;
  data: ArrayBuffer | Uint8Array;
}

export async function handlePublicMedia(request: Request, db: D1Database): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  const match = new URL(request.url).pathname.match(/^\/media\/([0-9a-f]{64})$/);
  if (!match || !ID_RE.test(match[1])) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  try {
    const row = await db.prepare(
      `SELECT m.media_type, m.data
       FROM admin_media AS m
       WHERE m.id = ?
         AND (
           EXISTS (SELECT 1 FROM cms_visible_works AS w WHERE w.thumbnail_path = '/media/' || m.id)
           OR EXISTS (SELECT 1 FROM cms_visible_notes AS n WHERE n.thumbnail_path = '/media/' || m.id)
         )
       LIMIT 1`
    ).bind(match[1]).first<PublicMediaRow>();
    if (!row || !MEDIA_TYPES.has(row.media_type)) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    const data = row.data instanceof Uint8Array ? row.data : new Uint8Array(row.data);
    const headers = new Headers({
      'Content-Type': row.media_type,
      'Content-Length': String(data.byteLength),
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    });
    return new Response(data, { headers });
  } catch {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
}
