#!/usr/bin/env node
import { constants } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ORIGIN = 'https://takumaru.dev';
const API_ROOT = '/api/admin';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCALES = new Set(['en', 'ja']);

function fail(message) {
  throw new Error(message);
}

function validateSlug(slug) {
  if (typeof slug !== 'string' || !SLUG_RE.test(slug) || slug === 'topics' || slug === 'index') {
    fail('slug は小文字英数字とハイフンで指定してください。');
  }
  return slug;
}

function validateLocale(locale) {
  if (!LOCALES.has(locale)) fail('locale は en または ja を指定してください。');
  return locale;
}

function validateFormat(format) {
  if (format !== 'markdown' && format !== 'html') fail('format は markdown または html を指定してください。');
  return format;
}

function hasHeaderBreak(value) {
  return typeof value !== 'string' || value.length === 0 || /[\r\n\0]/.test(value);
}

export async function loadCredentials({ env = process.env, home = homedir() } = {}) {
  const envId = env.CF_ACCESS_CLIENT_ID;
  const envSecret = env.CF_ACCESS_CLIENT_SECRET;
  if (envId !== undefined || envSecret !== undefined) {
    if (hasHeaderBreak(envId) || hasHeaderBreak(envSecret)) {
      fail('CF_ACCESS_CLIENT_ID と CF_ACCESS_CLIENT_SECRET の両方を環境変数に設定してください。');
    }
    return { id: envId, secret: envSecret };
  }

  const path = resolve(home, '.config/takumaru-notes/credentials.json');
  let file;
  try {
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);
    file = await open(path, flags);
  } catch {
    fail('認証情報がありません。環境変数か ~/.config/takumaru-notes/credentials.json を設定してください。');
  }
  let info;
  try {
    info = await file.stat();
  } catch {
    await file.close();
    fail('認証情報ファイルの属性を確認できません。');
  }
  if (!info.isFile() || (info.mode & 0o777) !== 0o600) {
    await file.close();
    fail('認証情報ファイルは通常ファイルで、権限を 0600 にしてください。');
  }
  let parsed;
  try {
    parsed = JSON.parse(await file.readFile('utf8'));
  } catch {
    fail('認証情報ファイルを読み取れません。JSON とキー名を確認してください。');
  } finally {
    await file.close();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      Object.keys(parsed).sort().join(',') !== 'CF_ACCESS_CLIENT_ID,CF_ACCESS_CLIENT_SECRET' ||
      hasHeaderBreak(parsed.CF_ACCESS_CLIENT_ID) || hasHeaderBreak(parsed.CF_ACCESS_CLIENT_SECRET)) {
    fail('認証情報ファイルには CF_ACCESS_CLIENT_ID と CF_ACCESS_CLIENT_SECRET を設定してください。');
  }
  return { id: parsed.CF_ACCESS_CLIENT_ID, secret: parsed.CF_ACCESS_CLIENT_SECRET };
}

function redact(value, credentials) {
  if (typeof value === 'string') {
    let result = value;
    for (const secret of [credentials.id, credentials.secret]) {
      if (secret) result = result.split(secret).join('[REDACTED]');
    }
    return result;
  }
  if (Array.isArray(value)) return value.map((part) => redact(part, credentials));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, redact(part, credentials)]));
  }
  return value;
}

function makeUrl(path, query = {}) {
  if (typeof path !== 'string' || !path.startsWith(`${API_ROOT}/`) || path.startsWith('//') || path.includes('\\')) {
    fail('API パスが不正です。');
  }
  const url = new URL(path, ORIGIN);
  if (url.origin !== ORIGIN || !url.pathname.startsWith(`${API_ROOT}/`)) fail('API の接続先が不正です。');
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url;
}

export async function apiRequest(path, { method = 'GET', query, body, contentType = 'application/json', credentials, fetchImpl = fetch } = {}) {
  const url = makeUrl(path, query);
  const headers = new Headers({
    Accept: 'application/json',
    Origin: ORIGIN,
    'CF-Access-Client-Id': credentials.id,
    'CF-Access-Client-Secret': credentials.secret,
  });
  const init = { method, headers, redirect: 'manual' };
  if (body !== undefined) {
    headers.set('Content-Type', contentType);
    init.body = body;
  }

  let response;
  try {
    response = await fetchImpl(url, init);
  } catch {
    fail('takumaru.dev への接続に失敗しました。');
  }
  if (response.status >= 300 && response.status < 400) fail('リダイレクトを拒否しました。固定の本番オリジンを確認してください。');
  let data;
  try {
    data = await response.json();
  } catch {
    fail(`API が JSON 以外を返しました（HTTP ${response.status}）。`);
  }
  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error : `API error (HTTP ${response.status}).`;
    fail(redact(message, credentials));
  }
  return redact(data, credentials);
}

function parseArgs(args) {
  const positional = [];
  const options = {};
  const switches = new Set(['--publish', '--allow-live']);
  for (let index = 0; index < args.length; index += 1) {
    const part = args[index];
    if (!part.startsWith('--')) {
      positional.push(part);
    } else if (switches.has(part)) {
      options[part.slice(2)] = true;
    } else {
      const key = part.slice(2);
      if (!key || options[key] !== undefined || index + 1 >= args.length || args[index + 1].startsWith('--')) {
        fail(`オプション ${part} の値が不正です。`);
      }
      options[key] = args[++index];
    }
  }
  return { positional, options };
}

function requireOption(options, name) {
  if (options[name] === undefined || options[name] === '') fail(`--${name} を指定してください。`);
  return options[name];
}

function assertOptions(options, allowed) {
  const unexpected = Object.keys(options).find((name) => !allowed.has(name));
  if (unexpected) fail(`未対応のオプション --${unexpected} です。`);
}

async function jsonFile(path) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    fail('入力ファイルを読み取れません。');
  }
  try {
    const value = JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value !== 'object') fail('入力ファイルは JSON オブジェクトにしてください。');
    return value;
  } catch (error) {
    if (error instanceof SyntaxError) fail('入力ファイルの JSON が不正です。');
    throw error;
  }
}

function publicationFields(data) {
  return ['en', 'ja'].some((locale) => {
    const value = data?.[locale];
    return value && typeof value === 'object' && (Object.hasOwn(value, 'published') || Object.hasOwn(value, 'publishAt'));
  });
}

function requestsPublishing(data) {
  return ['en', 'ja'].some((locale) => {
    const value = data?.[locale];
    return value && typeof value === 'object' && (value.published === true || (value.publishAt !== undefined && value.publishAt !== null));
  });
}

function anyLocaleLive(item) {
  return Boolean(item?.en?.isLive || item?.ja?.isLive);
}

function assertCas(data) {
  if (!Number.isSafeInteger(data?.expectedRevision) || data.expectedRevision < 1 ||
      typeof data.expectedUpdatedAt !== 'string' || data.expectedUpdatedAt.length === 0) {
    fail('CAS のため expectedRevision と expectedUpdatedAt を指定してください。先に meta get で値を確認してください。');
  }
}

function parsePositiveInt(value) {
  if (!/^[1-9]\d*$/.test(value)) fail('expectedRevision は正の整数にしてください。');
  const number = Number(value);
  if (!Number.isSafeInteger(number)) fail('expectedRevision が大きすぎます。');
  return number;
}

function checkLocaleLive(item, locale, allowLive) {
  if (item?.[locale]?.isLive && !allowLive) {
    fail('公開中の記事を変更するには、明示的な意図を確認して --allow-live を指定してください。');
  }
}

function mediaType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0, 4)).toString() === 'RIFF' && Buffer.from(bytes.subarray(8, 12)).toString() === 'WEBP') return 'image/webp';
  fail('画像は JPEG、PNG、WebP のいずれかにしてください。');
}

export async function runCli(argv, { env = process.env, home = homedir(), fetchImpl = fetch } = {}) {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    return { usage: [
      'takumaru-notes list [--status draft|scheduled|published] [--locale en|ja] [--slug SLUG]',
      'takumaru-notes get SLUG --locale en|ja',
      'takumaru-notes meta get SLUG',
      'takumaru-notes topics',
      'takumaru-notes create --file note.json [--publish]',
      'takumaru-notes body update SLUG --locale en|ja --file body.md --format markdown|html --expected-revision N --expected-updated-at TIME [--allow-live]',
      'takumaru-notes meta update SLUG --file patch.json [--publish] [--allow-live]',
      'takumaru-notes media upload --file image.webp',
    ] };
  }
  const credentials = await loadCredentials({ env, home });

  const [command, subcommand, ...rest] = argv;
  if (command === 'list') {
    const { positional, options } = parseArgs([subcommand, ...rest].filter((part) => part !== undefined));
    if (positional.length) fail('list に位置引数は指定できません。');
    assertOptions(options, new Set(['status', 'locale', 'slug', 'deleted', 'includeDeleted']));
    if (options.locale !== undefined) validateLocale(options.locale);
    if (options.status !== undefined && !['draft', 'scheduled', 'published'].includes(options.status)) fail('status が不正です。');
    if (options.slug !== undefined) validateSlug(options.slug);
    return apiRequest(`${API_ROOT}/notes`, { query: options, credentials, fetchImpl });
  }

  if (command === 'topics') {
    if (subcommand !== undefined) fail('topics に追加引数は指定できません。');
    return apiRequest(`${API_ROOT}/topics`, { credentials, fetchImpl });
  }

  if (command === 'get') {
    const { positional, options } = parseArgs([subcommand, ...rest].filter((part) => part !== undefined));
    assertOptions(options, new Set(['locale']));
    const slug = validateSlug(positional[0]);
    if (positional.length !== 1) fail('get には slug を一つ指定してください。');
    const locale = validateLocale(requireOption(options, 'locale'));
    return apiRequest(`${API_ROOT}/notes/${encodeURIComponent(slug)}`, { query: { locale }, credentials, fetchImpl });
  }

  if (command === 'meta' && subcommand === 'get') {
    const { positional, options } = parseArgs(rest);
    assertOptions(options, new Set());
    const slug = validateSlug(positional[0]);
    if (positional.length !== 1) fail('meta get には slug を一つ指定してください。');
    return apiRequest(`${API_ROOT}/notes/${encodeURIComponent(slug)}/meta`, { credentials, fetchImpl });
  }

  if (command === 'create') {
    const { positional, options } = parseArgs([subcommand, ...rest].filter((part) => part !== undefined));
    assertOptions(options, new Set(['file', 'publish']));
    if (positional.length) fail('create には位置引数を指定できません。');
    const data = await jsonFile(requireOption(options, 'file'));
    for (const locale of ['en', 'ja']) {
      if (data[locale] !== undefined && (!data[locale] || typeof data[locale] !== 'object' || Array.isArray(data[locale]))) {
        fail(`${locale} は JSON オブジェクトにしてください。`);
      }
    }
    if (publicationFields(data) && requestsPublishing(data) && !options.publish) {
      fail('公開または予約を作成するには、明示的な意図を確認して --publish を指定してください。');
    }
    data.en ??= {};
    data.ja ??= {};
    data.en.published ??= false;
    data.ja.published ??= false;
    return apiRequest(`${API_ROOT}/notes`, { method: 'POST', body: JSON.stringify(data), credentials, fetchImpl });
  }

  if (command === 'body' && subcommand === 'update') {
    const { positional, options } = parseArgs(rest);
    assertOptions(options, new Set(['locale', 'format', 'expected-revision', 'expected-updated-at', 'file', 'allow-live']));
    const slug = validateSlug(positional[0]);
    if (positional.length !== 1) fail('body update には slug を一つ指定してください。');
    const locale = validateLocale(requireOption(options, 'locale'));
    const format = validateFormat(requireOption(options, 'format'));
    const expectedRevision = parsePositiveInt(requireOption(options, 'expected-revision'));
    const expectedUpdatedAt = requireOption(options, 'expected-updated-at');
    const source = await readFile(requireOption(options, 'file'), 'utf8').catch(() => fail('本文ファイルを読み取れません。'));
    const metadata = await apiRequest(`${API_ROOT}/notes/${encodeURIComponent(slug)}/meta`, { credentials, fetchImpl });
    checkLocaleLive(metadata.item, locale, options['allow-live']);
    return apiRequest(`${API_ROOT}/notes/${encodeURIComponent(slug)}`, {
      method: 'PUT', query: { locale }, body: JSON.stringify({ source, format, expectedRevision, expectedUpdatedAt }), credentials, fetchImpl,
    });
  }

  if (command === 'meta' && subcommand === 'update') {
    const { positional, options } = parseArgs(rest);
    assertOptions(options, new Set(['file', 'publish', 'allow-live']));
    const slug = validateSlug(positional[0]);
    if (positional.length !== 1) fail('meta update には slug を一つ指定してください。');
    const data = await jsonFile(requireOption(options, 'file'));
    assertCas(data);
    if (publicationFields(data) && !options.publish) fail('公開状態または予約を変更するには、明示的な意図を確認して --publish を指定してください。');
    const metadata = await apiRequest(`${API_ROOT}/notes/${encodeURIComponent(slug)}/meta`, { credentials, fetchImpl });
    if (anyLocaleLive(metadata.item) && !options['allow-live']) {
      fail('公開中の記事のメタデータを変更するには、明示的な意図を確認して --allow-live を指定してください。');
    }
    return apiRequest(`${API_ROOT}/notes/${encodeURIComponent(slug)}`, { method: 'PATCH', body: JSON.stringify(data), credentials, fetchImpl });
  }

  if (command === 'media' && subcommand === 'upload') {
    const { positional, options } = parseArgs(rest);
    assertOptions(options, new Set(['file']));
    if (positional.length) fail('media upload に位置引数は指定できません。');
    const bytes = await readFile(requireOption(options, 'file')).catch(() => fail('画像ファイルを読み取れません。'));
    if (bytes.byteLength > 1024 * 1024) fail('画像は 1 MiB 以下にしてください。');
    return apiRequest(`${API_ROOT}/media`, { method: 'POST', body: bytes, contentType: mediaType(bytes), credentials, fetchImpl });
  }

  fail('コマンドが不明です。--help で利用方法を確認してください。');
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (import.meta.url === invokedPath) {
  runCli(process.argv.slice(2))
    .then((result) => process.stdout.write(`${JSON.stringify(result, null, 2)}\n`))
    .catch((error) => {
      process.stderr.write(`Error: ${error instanceof Error ? error.message : '処理に失敗しました。'}\n`);
      process.exitCode = 1;
    });
}
