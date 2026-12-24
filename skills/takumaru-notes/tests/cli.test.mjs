import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apiRequest, loadCredentials, ORIGIN, runCli } from '../scripts/takumaru-notes.mjs';

const credentials = { id: 'test-client-id', secret: 'test-client-secret' };
const env = {
  CF_ACCESS_CLIENT_ID: credentials.id,
  CF_ACCESS_CLIENT_SECRET: credentials.secret,
};

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

async function withTempDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'takumaru-notes-test-'));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('credentials require both environment values or a 0600 regular JSON file', async () => {
  await assert.rejects(() => loadCredentials({ env: { CF_ACCESS_CLIENT_ID: credentials.id }, home: '/missing' }), /両方/);
  await withTempDir(async (home) => {
    const dir = join(home, '.config', 'takumaru-notes');
    const path = join(dir, 'credentials.json');
    await import('node:fs/promises').then(({ mkdir }) => mkdir(dir, { recursive: true, mode: 0o700 }));
    await writeFile(path, JSON.stringify({ CF_ACCESS_CLIENT_ID: credentials.id, CF_ACCESS_CLIENT_SECRET: credentials.secret }), { mode: 0o600 });
    await chmod(path, 0o600);
    assert.deepEqual(await loadCredentials({ env: {}, home }), credentials);
    await chmod(path, 0o640);
    await assert.rejects(() => loadCredentials({ env: {}, home }), /0600/);
  });
});

test('list uses the fixed HTTPS origin, same-origin headers, and no redirects', async () => {
  let seen;
  const result = await runCli(['list', '--locale', 'ja', '--status', 'draft'], {
    env,
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return response({ ok: true, items: [] });
    },
  });
  assert.deepEqual(result.items, []);
  assert.equal(seen.url.origin, ORIGIN);
  assert.equal(seen.url.pathname, '/api/admin/notes');
  assert.equal(seen.url.searchParams.get('locale'), 'ja');
  assert.equal(seen.url.searchParams.get('status'), 'draft');
  assert.equal(seen.init.redirect, 'manual');
  assert.equal(seen.init.headers.get('Origin'), ORIGIN);
  assert.equal(seen.init.headers.get('CF-Access-Client-Id'), credentials.id);
  assert.equal(seen.init.headers.get('CF-Access-Client-Secret'), credentials.secret);
});

test('create explicitly sends draft defaults for both locales', async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, 'note.json');
    await writeFile(path, JSON.stringify({ slug: 'first-note', ja: { title: '下書き' } }));
    let sent;
    await runCli(['create', '--file', path], {
      env,
      fetchImpl: async (_url, init) => {
        sent = { init, body: JSON.parse(init.body) };
        return response({ ok: true, contentRevision: 1 }, 201);
      },
    });
    assert.equal(sent.init.method, 'POST');
    assert.equal(sent.body.en.published, false);
    assert.equal(sent.body.ja.published, false);
    assert.equal(sent.init.headers.get('Content-Type'), 'application/json');
  });
});

test('create blocks explicit publication without --publish', async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, 'note.json');
    await writeFile(path, JSON.stringify({ slug: 'first-note', ja: { title: '公開', published: true } }));
    let calls = 0;
    await assert.rejects(() => runCli(['create', '--file', path], {
      env,
      fetchImpl: async () => { calls += 1; return response({ ok: true }); },
    }), /--publish/);
    assert.equal(calls, 0);
  });
});

test('body update checks live state, requires explicit authorization, and sends CAS fields', async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, 'body.md');
    await writeFile(path, '## 更新\n本文');
    const args = ['body', 'update', 'live-note', '--locale', 'ja', '--file', path, '--format', 'markdown', '--expected-revision', '8', '--expected-updated-at', '2026-12-24 01:02:03'];
    let calls = 0;
    const mockFetch = async (url, init) => {
      calls += 1;
      if (url.pathname.endsWith('/meta')) return response({ ok: true, item: { ja: { isLive: true }, en: { isLive: false } } });
      return response({ ok: true, contentRevision: 9 });
    };
    await assert.rejects(() => runCli(args, { env, fetchImpl: mockFetch }), /--allow-live/);
    assert.equal(calls, 1);
    let bodyRequest;
    await runCli([...args, '--allow-live'], {
      env,
      fetchImpl: async (url, init) => {
        if (url.pathname.endsWith('/meta')) return response({ ok: true, item: { ja: { isLive: true }, en: { isLive: false } } });
        bodyRequest = { url, init, payload: JSON.parse(init.body) };
        return response({ ok: true });
      },
    });
    assert.equal(bodyRequest.init.method, 'PUT');
    assert.equal(bodyRequest.url.searchParams.get('locale'), 'ja');
    assert.deepEqual(bodyRequest.payload, {
      source: '## 更新\n本文',
      format: 'markdown',
      expectedRevision: 8,
      expectedUpdatedAt: '2026-12-24 01:02:03',
    });
  });
});

test('metadata update requires CAS and explicit publication intent', async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, 'patch.json');
    await writeFile(path, JSON.stringify({ expectedRevision: 3, expectedUpdatedAt: '2026-12-24 01:02:03', ja: { published: true } }));
    await assert.rejects(() => runCli(['meta', 'update', 'note-a', '--file', path], { env, fetchImpl: async () => response({ ok: true }) }), /--publish/);
    let sent;
    await runCli(['meta', 'update', 'note-a', '--file', path, '--publish'], {
      env,
      fetchImpl: async (url, init) => {
        if (url.pathname.endsWith('/meta')) return response({ ok: true, item: { en: { isLive: false }, ja: { isLive: false } } });
        sent = { init, payload: JSON.parse(init.body) };
        return response({ ok: true });
      },
    });
    assert.equal(sent.init.method, 'PATCH');
    assert.deepEqual(sent.payload, JSON.parse(await readFile(path, 'utf8')));
  });
});

test('unsafe slugs are rejected before a network request', async () => {
  let calls = 0;
  await assert.rejects(() => runCli(['meta', 'get', '../other'], {
    env,
    fetchImpl: async () => { calls += 1; return response({ ok: true }); },
  }), /slug/);
  assert.equal(calls, 0);
});

test('redirects are refused and response errors redact credentials', async () => {
  await assert.rejects(() => apiRequest('/api/admin/notes', {
    credentials,
    fetchImpl: async () => new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }),
  }), /リダイレクト/);
  await assert.rejects(() => apiRequest('/api/admin/notes', {
    credentials,
    fetchImpl: async () => response({ ok: false, error: `bad ${credentials.secret}` }, 401),
  }), (error) => {
    assert.match(error.message, /\[REDACTED\]/);
    assert.doesNotMatch(error.message, /test-client-secret/);
    return true;
  });
});

test('media upload posts raw image bytes with a MIME type derived from magic bytes', async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, 'thumb.png');
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    await writeFile(path, bytes);
    let sent;
    await runCli(['media', 'upload', '--file', path], {
      env,
      fetchImpl: async (_url, init) => {
        sent = { init, bytes: Buffer.from(init.body) };
        return response({ ok: true, thumbnailPath: '/media/abc' });
      },
    });
    assert.equal(sent.init.method, 'POST');
    assert.equal(sent.init.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(sent.bytes, bytes);
  });
});
