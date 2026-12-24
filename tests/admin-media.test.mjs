import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const rootDir = resolve(new URL('..', import.meta.url).pathname);
const migrationPath = resolve(rootDir, 'migrations/0012_admin_media.sql');
const esbuildPath = require.resolve('esbuild', {
  paths: [join(rootDir, 'node_modules'), join(rootDir, 'node_modules/wrangler/node_modules')],
});

function png(width = 2, height = 3) {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

function jpeg(width = 3, height = 2) {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff,
    0x01, 0x01, 0x11, 0x00,
  ]);
}

function webp(width = 4, height = 5) {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  new DataView(bytes.buffer).setUint32(4, 22, true);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8);
  new DataView(bytes.buffer).setUint32(16, 10, true);
  bytes[24] = 0;
  const write24 = (offset, value) => {
    bytes[offset] = (value - 1) & 0xff;
    bytes[offset + 1] = ((value - 1) >> 8) & 0xff;
    bytes[offset + 2] = ((value - 1) >> 16) & 0xff;
  };
  write24(28 - 4, width);
  write24(31 - 4, height);
  return bytes;
}

function d1(db, queryLog = []) {
  const statement = (sql, values = []) => ({
    bind(...nextValues) {
      return statement(sql, nextValues);
    },
    async run() {
      queryLog.push({ sql, values });
      return db.prepare(sql).run(...values);
    },
    async first() {
      queryLog.push({ sql, values });
      return db.prepare(sql).get(...values) ?? null;
    },
  });
  return { prepare: (sql) => statement(sql) };
}

let tempDir;
let db;
let handlers;
let queryLog;

test.before(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'admin-media-test-'));
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  const output = join(tempDir, 'admin-media.mjs');
  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/lib/admin-media.ts')],
    outfile: output,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
  });
  handlers = await import(pathToFileURL(output).href);
  db = new DatabaseSync(':memory:');
  db.exec(readFileSync(migrationPath, 'utf8'));
  db.exec(`
    CREATE TABLE media_visibility (kind TEXT NOT NULL, thumbnail_path TEXT, visible INTEGER NOT NULL, deleted INTEGER NOT NULL);
    CREATE VIEW cms_visible_works AS SELECT thumbnail_path FROM media_visibility WHERE kind = 'work' AND visible = 1 AND deleted = 0;
    CREATE VIEW cms_visible_notes AS SELECT thumbnail_path FROM media_visibility WHERE kind = 'note' AND visible = 1 AND deleted = 0;
  `);
  queryLog = [];
});

test.after(() => {
  db?.close();
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

function uploadRequest(body, type = 'image/png') {
  return new Request('https://takumaru.dev/api/admin/media', {
    method: 'POST',
    headers: { 'Content-Type': type },
    body,
  });
}

async function upload(body = png(), type = 'image/png') {
  return handlers.handleMediaUpload(uploadRequest(body, type), d1(db, queryLog));
}

function addReference(kind, path, { visible = 1, deleted = 0 } = {}) {
  db.prepare('INSERT INTO media_visibility (kind, thumbnail_path, visible, deleted) VALUES (?, ?, ?, ?)')
    .run(kind, path, visible, deleted);
}

test('accepts JPEG, PNG, and WebP signatures and extracts dimensions', async () => {
  for (const [body, type, width, height] of [
    [jpeg(), 'image/jpeg', 3, 2],
    [png(), 'image/png', 2, 3],
    [webp(), 'image/webp', 4, 5],
  ]) {
    const response = await upload(body, type);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.width, width);
    assert.equal(result.height, height);
    assert.match(result.id, /^[0-9a-f]{64}$/);
    assert.equal(result.thumbnailPath, `/media/${result.id}`);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  }
});

test('deduplicates by content hash and binds all user data', async () => {
  const body = png();
  const first = await (await upload(body)).json();
  const queryCount = queryLog.length;
  const second = await (await upload(body)).json();
  assert.equal(second.id, first.id);
  assert.equal(queryLog.length, queryCount + 1);
  const insert = queryLog.at(-1);
  assert.match(insert.sql, /INSERT INTO admin_media[\s\S]*ON CONFLICT\(id\) DO NOTHING/);
  assert.equal(insert.values[0], first.id);
  assert.equal(insert.values[1], 'image/png');
  assert.ok(insert.values[4] instanceof Uint8Array);
  assert.equal(db.prepare('SELECT count(*) AS count FROM admin_media WHERE id = ?').get(first.id).count, 1);
});

test('rejects SVG, mismatched signatures, oversized streams, and invalid dimensions', async () => {
  assert.equal((await upload(new TextEncoder().encode('<svg/>'), 'image/svg+xml')).status, 415);
  assert.equal((await upload(png(), 'image/jpeg')).status, 415);
  assert.equal((await upload(png(0, 1))).status, 415);
  assert.equal((await upload(png(16_384, 16_384))).status, 415);

  let cancelled = false;
  const oversized = new Request('https://takumaru.dev/api/admin/media', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024));
        controller.enqueue(new Uint8Array([1]));
      },
      cancel() { cancelled = true; },
    }),
    duplex: 'half',
  });
  assert.equal((await handlers.handleMediaUpload(oversized, d1(db))).status, 413);
  assert.equal(cancelled, true);
});

test('serves only IDs currently referenced by visible non-deleted content', async () => {
  const visible = await (await upload(png())).json();
  const hidden = await (await upload(png(7, 8))).json();
  const deleted = await (await upload(png(9, 10))).json();
  addReference('work', visible.thumbnailPath);
  addReference('note', hidden.thumbnailPath, { visible: 0 });
  addReference('work', deleted.thumbnailPath, { deleted: 1 });

  const get = (path) => handlers.handlePublicMedia(
    new Request(`https://takumaru.dev${path}`),
    d1(db)
  );
  const response = await get(visible.thumbnailPath);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png());
  assert.equal((await get(hidden.thumbnailPath)).status, 404);
  assert.equal((await get(deleted.thumbnailPath)).status, 404);
  assert.equal((await get(`/media/${'a'.repeat(64).toUpperCase()}`)).status, 404);
});

test('fails closed when visibility views are unavailable and rejects non-GET reads', async () => {
  const response = await handlers.handlePublicMedia(
    new Request(`https://takumaru.dev/media/${'a'.repeat(64)}`),
    { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('missing view'); } }) }) }
  );
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const methodResponse = await handlers.handlePublicMedia(
    new Request('https://takumaru.dev/media/anything', { method: 'POST' }),
    d1(db)
  );
  assert.equal(methodResponse.status, 405);
  assert.equal(methodResponse.headers.get('allow'), 'GET');
});
