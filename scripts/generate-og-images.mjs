import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import sanitizeHtml from 'sanitize-html';
import { WORDMARK_GLYPHS } from '../src/data/portfolio.ts';

const TEMPLATE_VERSION = 'og-card-v2-wordmark-knockout';
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const WORDMARK_HTML = WORDMARK_GLYPHS.map(
  (glyph) => `<span class="wordmark-glyph" style="--glyph: url('${glyph.uri}')"></span>`
).join('');

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultOutDir = resolve(rootDir, 'dist/assets/og');
const defaultCacheDir = resolve(rootDir, '.cache/og-cards');

const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'a',
  'figure',
  'figcaption',
  'dl',
  'dt',
  'dd',
  'sup',
  'sub',
  'img',
];

const SANITIZE_OPTIONS = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    code: ['class'],
    pre: ['class', 'data-lang'],
  },
  allowedClasses: {
    code: [/^language-[a-z0-9-]+$/i, /^lang-[a-z0-9-]+$/i],
    pre: [/^language-[a-z0-9-]+$/i, /^lang-[a-z0-9-]+$/i],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    a: ['http', 'https', 'mailto'],
    img: ['http', 'https'],
  },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nonTextTags: ['style', 'script', 'textarea', 'option', 'noscript', 'svg', 'math'],
};

function hasSanitizedBody(rawHtml) {
  if (!rawHtml) return false;
  return sanitizeHtml(rawHtml, SANITIZE_OPTIONS).trim().length > 0;
}

function isSafeSlug(slug) {
  return (
    typeof slug === 'string' &&
    slug.length > 0 &&
    !slug.includes('/') &&
    !slug.includes('\\') &&
    !slug.includes('..') &&
    !/[\u0000-\u001f\u007f]/.test(slug)
  );
}

const LEGACY_CONTENT_QUERY = [
  'SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM works WHERE published = 1 ORDER BY sort_order ASC, id ASC;',
  'SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC;',
].join(' ');

const LIFECYCLE_CONTENT_QUERY = [
  "SELECT slug, title, title_ja, body_html, body_html_ja, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, (publish_at IS NULL OR datetime(publish_at) <= datetime('now')) AS en_schedule_live, (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now')) AS ja_schedule_live FROM works WHERE deleted_at IS NULL AND published = 1 ORDER BY sort_order ASC, id ASC;",
  "SELECT slug, title, title_ja, body_html, body_html_ja, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, (publish_at IS NULL OR datetime(publish_at) <= datetime('now')) AS en_schedule_live, (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now')) AS ja_schedule_live FROM notes WHERE deleted_at IS NULL AND published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC;",
].join(' ');

function findLocalD1Sqlite() {
  const d1Dir = resolve(rootDir, '.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
  if (!existsSync(d1Dir)) return null;
  for (const name of readdirSync(d1Dir)) {
    if (!name.endsWith('.sqlite')) continue;
    const candidate = join(d1Dir, name);
    try {
      const db = new DatabaseSync(candidate, { readOnly: true });
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('works', 'notes')")
        .all();
      db.close();
      if (tables.length === 2) {
        return candidate;
      }
    } catch {
      // Ignore unreadable or non-schema sqlite files.
    }
  }
  return null;
}

function querySqliteFile(sqlitePath) {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const workCols = new Set(db.prepare('PRAGMA table_info(works)').all().map((c) => c.name));
    const hasLifecycle = workCols.has('deleted_at') && workCols.has('published_en');
    const worksSql = hasLifecycle
      ? "SELECT slug, title, title_ja, body_html, body_html_ja, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, (publish_at IS NULL OR datetime(publish_at) <= datetime('now')) AS en_schedule_live, (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now')) AS ja_schedule_live FROM works WHERE deleted_at IS NULL AND published = 1 ORDER BY sort_order ASC, id ASC"
      : 'SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM works WHERE published = 1 ORDER BY sort_order ASC, id ASC';
    const notesSql = hasLifecycle
      ? "SELECT slug, title, title_ja, body_html, body_html_ja, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, (publish_at IS NULL OR datetime(publish_at) <= datetime('now')) AS en_schedule_live, (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now')) AS ja_schedule_live FROM notes WHERE deleted_at IS NULL AND published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC"
      : 'SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC';
    const works = db.prepare(worksSql).all();
    const notes = db.prepare(notesSql).all();
    return { works, notes };
  } finally {
    db.close();
  }
}

const VALID_OG_SOURCES = new Set(['auto', 'remote', 'local', 'migrations']);

function normalizeSourceMode(rawMode) {
  const mode = typeof rawMode === 'string' && rawMode.trim().length > 0 ? rawMode.trim() : 'auto';
  if (!VALID_OG_SOURCES.has(mode)) {
    throw new Error(`Invalid OG_D1_SOURCE "${rawMode}". Expected one of: auto, remote, local, migrations.`);
  }
  return mode;
}

async function queryMigrationsInMemory() {
  const migrationsDir = resolve(rootDir, 'migrations');
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  const db = new DatabaseSync(':memory:');
  try {
    for (const file of files) {
      db.exec(await readFile(join(migrationsDir, file), 'utf8'));
    }
    const fixturePath = resolve(rootDir, 'tests/fixtures/content.sql');
    if (existsSync(fixturePath)) {
      db.exec(await readFile(fixturePath, 'utf8'));
    }
    const workCols = new Set(db.prepare('PRAGMA table_info(works)').all().map((c) => c.name));
    const hasLifecycle = workCols.has('deleted_at') && workCols.has('published_en');
    const works = db
      .prepare(
        hasLifecycle
          ? "SELECT slug, title, title_ja, body_html, body_html_ja, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, (publish_at IS NULL OR datetime(publish_at) <= datetime('now')) AS en_schedule_live, (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now')) AS ja_schedule_live FROM works WHERE deleted_at IS NULL AND published = 1 ORDER BY sort_order ASC, id ASC"
          : 'SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM works WHERE published = 1 ORDER BY sort_order ASC, id ASC'
      )
      .all();
    const notes = db
      .prepare(
        hasLifecycle
          ? "SELECT slug, title, title_ja, body_html, body_html_ja, published, published_en, published_ja, publish_at, publish_at_ja, deleted_at, (publish_at IS NULL OR datetime(publish_at) <= datetime('now')) AS en_schedule_live, (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now')) AS ja_schedule_live FROM notes WHERE deleted_at IS NULL AND published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC"
          : 'SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order ASC, id DESC'
      )
      .all();
    return { works, notes };
  } finally {
    db.close();
  }
}

function parseWranglerJson(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) {
    throw new Error('Wrangler D1 returned empty output when querying remote D1');
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('[');
    const end = trimmed.lastIndexOf(']');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error(`Failed to parse Wrangler D1 JSON output: ${trimmed.slice(0, 200)}`);
  }
}

function executeRemoteD1Query(command) {
  const wranglerBin = resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');
  const args = [
    wranglerBin,
    'd1',
    'execute',
    'takumaru-dev-content',
    '--remote',
    '--yes',
    '--json',
    '--command',
    command,
  ];
  const stdout = execFileSync(process.execPath, args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = parseWranglerJson(stdout);
  if (!Array.isArray(parsed) || parsed.length < 2) {
    throw new Error('Unexpected wrangler d1 execute JSON output when querying remote D1');
  }
  for (const statementResult of parsed) {
    if (statementResult?.success === false) {
      throw new Error(`Remote D1 query failed: ${JSON.stringify(statementResult)}`);
    }
  }
  return {
    works: parsed[0]?.results ?? [],
    notes: parsed[1]?.results ?? [],
  };
}

function queryRemoteD1() {
  try {
    return executeRemoteD1Query(LIFECYCLE_CONTENT_QUERY);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (/no such column:/i.test(msg)) {
      return executeRemoteD1Query(LEGACY_CONTENT_QUERY);
    }
    throw error;
  }
}

export async function loadPublishedCardSpecs(sourceMode = process.env.OG_D1_SOURCE || 'auto') {
  const requestedMode = normalizeSourceMode(sourceMode);
  const hasToken = Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim());
  const hasAccountId = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim());
  if (hasToken !== hasAccountId) {
    throw new Error(
      'Incomplete Cloudflare credentials: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must both be set.'
    );
  }

  let rows;
  let resolvedSource = requestedMode;

  if (requestedMode === 'remote') {
    if ((process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true') && (!hasToken || !hasAccountId)) {
      throw new Error(
        'OG_D1_SOURCE=remote in CI requires both CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.'
      );
    }
    rows = queryRemoteD1();
  } else if (requestedMode === 'local') {
    const localSqlite = findLocalD1Sqlite();
    if (!localSqlite) {
      throw new Error('OG_D1_SOURCE=local requested, but no migrated local D1 SQLite database was found');
    }
    rows = querySqliteFile(localSqlite);
  } else if (requestedMode === 'migrations') {
    rows = await queryMigrationsInMemory();
  } else {
    if (hasToken && hasAccountId) {
      resolvedSource = 'remote';
      rows = queryRemoteD1();
    } else {
      const localSqlite = findLocalD1Sqlite();
      if (localSqlite) {
        resolvedSource = 'local';
        rows = querySqliteFile(localSqlite);
      } else {
        resolvedSource = 'migrations';
        rows = await queryMigrationsInMemory();
      }
    }
  }

  const isRowEnLive = (row) => {
    if (row.deleted_at) return false;
    if (row.published !== undefined && row.published !== 1) return false;
    if (row.published_en !== undefined && row.published_en !== 1) return false;
    if (row.en_schedule_live !== undefined && row.en_schedule_live !== 1) return false;
    return true;
  };
  const isRowJaLive = (row) => {
    if (row.deleted_at) return false;
    if (row.published !== undefined && row.published !== 1) return false;
    if (row.published_ja !== 1) return false;
    if (row.ja_schedule_live !== undefined && row.ja_schedule_live !== 1) return false;
    return true;
  };

  const cards = [];
  for (const row of rows.works) {
    if (!isSafeSlug(row.slug)) continue;
    if (
      isRowEnLive(row) &&
      typeof row.title === 'string' &&
      row.title.trim().length > 0 &&
      hasSanitizedBody(row.body_html)
    ) {
      cards.push({
        locale: 'en',
        kind: 'Work',
        routeKind: 'works',
        slug: row.slug,
        title: row.title.trim(),
      });
    }
    if (
      isRowJaLive(row) &&
      typeof row.title_ja === 'string' &&
      row.title_ja.trim().length > 0 &&
      hasSanitizedBody(row.body_html_ja)
    ) {
      cards.push({
        locale: 'ja',
        kind: 'Work',
        routeKind: 'works',
        slug: row.slug,
        title: row.title_ja.trim(),
      });
    }
  }

  for (const row of rows.notes) {
    if (!isSafeSlug(row.slug)) continue;
    if (
      isRowEnLive(row) &&
      typeof row.title === 'string' &&
      row.title.trim().length > 0 &&
      hasSanitizedBody(row.body_html)
    ) {
      cards.push({
        locale: 'en',
        kind: 'Notes',
        routeKind: 'notes',
        slug: row.slug,
        title: row.title.trim(),
      });
    }
    if (
      isRowJaLive(row) &&
      typeof row.title_ja === 'string' &&
      row.title_ja.trim().length > 0 &&
      hasSanitizedBody(row.body_html_ja)
    ) {
      cards.push({
        locale: 'ja',
        kind: 'Notes',
        routeKind: 'notes',
        slug: row.slug,
        title: row.title_ja.trim(),
      });
    }
  }

  return { cards, source: resolvedSource };
}

function findChromeExecutable() {
  const envCandidates = [process.env.OG_CHROME_PATH, process.env.CHROME_PATH].filter(Boolean);
  const systemCandidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];

  for (const candidate of [...envCandidates, ...systemCandidates]) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }

  const pwCache = join(homedir(), '.cache/ms-playwright');
  if (existsSync(pwCache)) {
    for (const entry of readdirSync(pwCache)) {
      for (const rel of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-headless-shell-linux64/chrome-headless-shell']) {
        const candidate = join(pwCache, entry, rel);
        if (existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }

  throw new Error(
    'Unable to locate Chrome/Chromium for OG card generation. Set OG_CHROME_PATH or install Google Chrome / Playwright Chromium.'
  );
}

async function computeAssetsFingerprint() {
  const hash = createHash('sha256');
  hash.update(TEMPLATE_VERSION);
  hash.update(JSON.stringify(WORDMARK_GLYPHS));
  hash.update(await readFile(fileURLToPath(import.meta.url)));
  hash.update(await readFile(resolve(rootDir, 'background.webp')));
  const fontsDir = resolve(rootDir, 'src/client/fonts');
  const fontFiles = (await readdir(fontsDir)).sort();
  for (const file of fontFiles) {
    hash.update(file);
    hash.update(await readFile(join(fontsDir, file)));
  }
  return hash.digest('hex');
}

function computeCardKey(fingerprint, card) {
  return createHash('sha256')
    .update(`${fingerprint}\0${card.locale}\0${card.routeKind}\0${card.slug}\0${card.title}`)
    .digest('hex');
}

async function renderCardsWithChrome(cards) {
  const chromePath = findChromeExecutable();
  const mplusCss = await readFile(resolve(rootDir, 'src/client/fonts/mplus-rounded-1c.css'), 'utf8');
  const mimeTypes = {
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.css': 'text/css; charset=utf-8',
  };

  const server = createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/card.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
@font-face {
  font-family: Allo;
  src: url('/fonts/allo.woff2') format('woff2');
  font-weight: 100 900;
  font-display: block;
  unicode-range: U+0250-1EFF, U+2070-20AB, U+20AD-2121, U+2123-218F, U+2200-2211, U+2213-27FF, U+E000-F8FF;
}
@font-face {
  font-family: Allo;
  src: url('/fonts/allo-latin.woff2') format('woff2');
  font-weight: 100 900;
  font-display: block;
  unicode-range: U+0000-024F, U+2000-206F, U+20AC, U+2122, U+2190-21FF, U+2212, U+FEFF;
}
${mplusCss.replaceAll('font-display: optional;', 'font-display: block;')}
* { box-sizing: border-box; margin: 0; }
html, body {
  width: ${OG_WIDTH}px;
  height: ${OG_HEIGHT}px;
  overflow: hidden;
  background: linear-gradient(#f6f9f6dc, #f6f9f6dc), url('/background.webp') center/cover no-repeat;
  color: #101c26;
  font: 700 38px/1.2 Allo, "M PLUS Rounded 1c", sans-serif;
  font-variation-settings: "ROND" 64;
  font-synthesis-weight: none;
  -webkit-font-smoothing: antialiased;
}
body {
  padding: 70px 84px;
  display: grid;
  grid-template-rows: auto 1fr auto;
  align-items: center;
}
.kind {
  color: #1762ab;
  font-size: 38px;
  line-height: 1.2;
}
.title {
  color: #101c26;
  line-height: 1.32;
  letter-spacing: -0.025em;
  max-width: 100%;
  word-break: normal;
  overflow-wrap: break-word;
  text-wrap: balance;
  hyphens: none;
}
html[lang="ja"] .title {
  word-break: auto-phrase;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.wordmark {
  justify-self: end;
  width: 320px;
  aspect-ratio: 733.4844 / 106.00098;
  position: relative;
}
.wordmark-glyph {
  position: absolute;
  inset: 0;
  mask: var(--glyph) center/contain no-repeat;
  -webkit-mask: var(--glyph) center/contain no-repeat;
  background: url('/background.webp') center/cover no-repeat fixed;
}
</style>
</head>
<body>
  <div class="kind" id="kind"></div>
  <div class="title" id="title"></div>
  <div class="wordmark" aria-hidden="true">${WORDMARK_HTML}</div>
</body>
</html>`);
      return;
    }

    let filePath = null;
    if (urlPath === '/background.webp') {
      filePath = resolve(rootDir, 'background.webp');
    } else if (urlPath.startsWith('/fonts/')) {
      const safeName = urlPath.slice('/fonts/'.length);
      if (!safeName.includes('/') && !safeName.includes('..')) {
        filePath = resolve(rootDir, 'src/client/fonts', safeName);
      }
    }

    if (filePath && existsSync(filePath)) {
      const data = await readFile(filePath);
      res.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream' });
      res.end(data);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const userDataDir = await mkdtemp(join(tmpdir(), 'takumaru-og-chrome-'));

  let chrome;
  let browserWs;
  try {
    chrome = spawn(
      chromePath,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--remote-debugging-port=0',
        `--user-data-dir=${userDataDir}`,
        `--window-size=${OG_WIDTH},${OG_HEIGHT}`,
        'about:blank',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    const wsUrl = await new Promise((resolveWs, rejectWs) => {
      let buf = '';
      const timer = setTimeout(() => rejectWs(new Error(`Timeout starting Chrome DevTools: ${buf}`)), 15000);
      const onData = (chunk) => {
        buf += chunk.toString();
        const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf);
        if (match) {
          clearTimeout(timer);
          resolveWs(match[1]);
        }
      };
      chrome.stderr.on('data', onData);
      chrome.stdout.on('data', onData);
      chrome.on('exit', (code) => {
        clearTimeout(timer);
        rejectWs(new Error(`Chrome exited early (${code}): ${buf}`));
      });
    });

    browserWs = new WebSocket(wsUrl);
    await new Promise((resolveOpen, rejectOpen) => {
      browserWs.addEventListener('open', resolveOpen, { once: true });
      browserWs.addEventListener('error', (err) => rejectOpen(new Error(`CDP WebSocket error: ${err.message}`)), {
        once: true,
      });
    });

    let msgId = 0;
    const pending = new Map();
    const listeners = new Set();

    function send(method, params = {}, sessionId) {
      const id = ++msgId;
      return new Promise((resolveCmd, rejectCmd) => {
        pending.set(id, { resolveCmd, rejectCmd });
        browserWs.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
      });
    }

    browserWs.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolveCmd, rejectCmd } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rejectCmd(new Error(msg.error.message));
        else resolveCmd(msg.result);
        return;
      }
      for (const listener of listeners) {
        listener(msg);
      }
    });

    const { targetInfos } = await send('Target.getTargets');
    const pageTarget =
      targetInfos.find((t) => t.type === 'page') || (await send('Target.createTarget', { url: 'about:blank' }));
    const { sessionId } = await send('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send(
      'Emulation.setDeviceMetricsOverride',
      { width: OG_WIDTH, height: OG_HEIGHT, deviceScaleFactor: 1, mobile: false },
      sessionId
    );

    const loadDone = new Promise((resolveLoad) => {
      const onMsg = (msg) => {
        if (msg.method === 'Page.loadEventFired' && msg.sessionId === sessionId) {
          listeners.delete(onMsg);
          resolveLoad();
        }
      };
      listeners.add(onMsg);
    });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/card.html` }, sessionId);
    await loadDone;

    const rendered = [];
    for (const card of cards) {
      const evalRes = await send(
        'Runtime.evaluate',
        {
          awaitPromise: true,
          returnByValue: true,
          expression: `(async () => {
            const card = ${JSON.stringify(card)};
            document.documentElement.lang = card.locale;
            const kindEl = document.getElementById('kind');
            const titleEl = document.getElementById('title');
            kindEl.textContent = card.kind;
            titleEl.textContent = card.title;
            titleEl.style.whiteSpace = '';
            titleEl.style.fontSize = '';

            await Promise.all([
              document.fonts.load('700 76px Allo', card.title + card.kind),
              document.fonts.load('700 76px "M PLUS Rounded 1c"', card.title),
            ]);
            await document.fonts.ready;

            const isWork = card.kind === 'Work';
            const hasSpaces = /\\s/.test(card.title);
            const maxSize = isWork ? 108 : 74;
            const minSize = isWork ? 48 : 40;
            const maxHeight = 316;
            const containerWidth = ${OG_WIDTH} - 168;

            let chosen = minSize;
            let fitted = false;

            if (isWork && !hasSpaces) {
              titleEl.style.whiteSpace = 'nowrap';
              for (let size = maxSize; size >= 68; size -= 2) {
                titleEl.style.fontSize = size + 'px';
                const rect = titleEl.getBoundingClientRect();
                if (titleEl.scrollWidth <= containerWidth && rect.width <= containerWidth && rect.height <= maxHeight) {
                  chosen = size;
                  fitted = true;
                  break;
                }
              }
              if (!fitted) {
                titleEl.style.whiteSpace = '';
              }
            }

            if (!fitted) {
              for (let size = maxSize; size >= minSize; size -= 2) {
                titleEl.style.fontSize = size + 'px';
                const rect = titleEl.getBoundingClientRect();
                const lines = Math.round(rect.height / (size * 1.32));
                if (titleEl.scrollWidth <= containerWidth && rect.height <= maxHeight && lines <= 3) {
                  chosen = size;
                  fitted = true;
                  break;
                }
              }
            }

            if (!fitted) {
              for (let size = minSize - 2; size >= 30; size -= 2) {
                titleEl.style.fontSize = size + 'px';
                const rect = titleEl.getBoundingClientRect();
                if (titleEl.scrollWidth <= containerWidth && rect.height <= maxHeight) {
                  chosen = size;
                  break;
                }
              }
            }

            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            const rect = titleEl.getBoundingClientRect();
            return {
              fontSize: chosen,
              width: Math.round(rect.width),
              height: Math.round(rect.height),
            };
          })()`,
        },
        sessionId
      );

      if (evalRes.exceptionDetails) {
        throw new Error(`Layout evaluation failed for ${card.locale}/${card.routeKind}/${card.slug}`);
      }

      const shot = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
      rendered.push({
        card,
        png: Buffer.from(shot.data, 'base64'),
        layout: evalRes.result?.value,
      });
    }

    return rendered;
  } finally {
    try {
      browserWs?.close();
    } catch {}
    if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
      await new Promise((resolveExit) => {
        const timer = setTimeout(() => {
          try {
            chrome.kill('SIGKILL');
          } catch {}
        }, 500);
        chrome.once('exit', () => {
          clearTimeout(timer);
          resolveExit();
        });
        try {
          chrome.kill('SIGTERM');
        } catch {
          clearTimeout(timer);
          resolveExit();
        }
      });
    }
    await new Promise((resolveClose) => server.close(resolveClose));
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {});
  }
}

async function pruneStaleFiles(dirPath, expectedAbsoluteFiles) {
  if (!existsSync(dirPath)) return;
  const entries = await readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      await pruneStaleFiles(fullPath, expectedAbsoluteFiles);
      const remaining = await readdir(fullPath);
      if (remaining.length === 0) {
        await rm(fullPath, { recursive: true, force: true });
      }
    } else if (!expectedAbsoluteFiles.has(fullPath)) {
      await rm(fullPath, { force: true });
    }
  }
}

export async function generateOgImages(options = {}) {
  const outDir = resolve(options.outDir ?? defaultOutDir);
  const cacheDir = resolve(options.cacheDir ?? defaultCacheDir);
  const sourceMode = options.source ?? (process.env.OG_D1_SOURCE || 'auto');
  const force = options.force ?? process.env.OG_FORCE_REGENERATE === '1';

  const [{ cards, source }, fingerprint] = await Promise.all([
    loadPublishedCardSpecs(sourceMode),
    computeAssetsFingerprint(),
  ]);

  await mkdir(cacheDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  const withKeys = cards.map((card) => ({
    card,
    key: computeCardKey(fingerprint, card),
    cachePath: join(cacheDir, `${computeCardKey(fingerprint, card)}.png`),
    targetPath: join(outDir, card.locale, card.routeKind, `${card.slug}.png`),
  }));

  const missing = force ? withKeys : withKeys.filter((item) => !existsSync(item.cachePath));
  let renderedCount = 0;

  if (missing.length > 0) {
    const rendered = await renderCardsWithChrome(missing.map((item) => item.card));
    for (let i = 0; i < missing.length; i += 1) {
      const { cachePath } = missing[i];
      const tmpCache = `${cachePath}.tmp-${process.pid}`;
      await writeFile(tmpCache, rendered[i].png);
      await rename(tmpCache, cachePath);
    }
    renderedCount = rendered.length;
  }

  const expectedTargets = new Set();
  for (const item of withKeys) {
    expectedTargets.add(item.targetPath);
    await mkdir(dirname(item.targetPath), { recursive: true });
    const tmpTarget = `${item.targetPath}.tmp-${process.pid}`;
    await cp(item.cachePath, tmpTarget);
    await rename(tmpTarget, item.targetPath);
  }

  await pruneStaleFiles(outDir, expectedTargets);

  return {
    source,
    totalCount: withKeys.length,
    renderedCount,
    cachedCount: withKeys.length - renderedCount,
    outDir,
    cards: withKeys.map((item) => ({
      ...item.card,
      urlPath: `/og/${item.card.locale}/${item.card.routeKind}/${encodeURIComponent(item.card.slug)}.png`,
      filePath: item.targetPath,
    })),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--out-dir' && args[i + 1]) opts.outDir = args[++i];
    else if (args[i] === '--source' && args[i + 1]) opts.source = args[++i];
    else if (args[i] === '--force') opts.force = true;
  }
  const summary = await generateOgImages(opts);
  console.log(
    `Generated ${summary.totalCount} OG cards from ${summary.source} (${summary.renderedCount} rendered, ${summary.cachedCount} cached) in ${summary.outDir}`
  );
}
