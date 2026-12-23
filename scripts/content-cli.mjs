#!/usr/bin/env node

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const DEFAULT_DB_NAME = 'takumaru-dev-content';
const MAX_D1_SQL_BYTES = 95_000;
const MAX_D1_CHUNK_SQL_BYTES = 75_000;
const MAX_D1_ROW_BYTES = 900_000;

const TABLES = {
  work: 'works',
  note: 'notes',
};

function helpText() {
  return `Usage: node scripts/content-cli.mjs <command> [options]

Trusted Node content CLI backed by Wrangler D1 (local by default; --remote opts in).

Commands:
  get       Fetch canonical source, format, revision, and updated_at for an article
  save      Render (Markdown/HTML -> sanitize -> outline -> Shiki) and atomically save
  backfill  Idempotently populate pre-rendered D1 columns from current D1 rows

Common options:
  --local                 Target local Wrangler D1 state (default)
  --remote                Explicitly target remote production D1
  --persist-to <dir>      Local Wrangler D1 persistence directory (with --local)
  --db <name>             D1 database name or binding (default: ${DEFAULT_DB_NAME})
  --json                  Print machine-readable JSON output
  -h, --help              Show this help

get options:
  --type <work|note>      Target table (required)
  --slug <slug>           Article slug (required)
  --locale <en|ja>        Locale (default: en)
  --out <path>            Write canonical source text to file

save options:
  --type <work|note>      Target table (required)
  --slug <slug>           Article slug (required)
  --locale <en|ja>        Locale (default: en)
  --format <markdown|html> Source format (required)
  --file <path>           Read source from UTF-8 file
  --stdin                 Read source from stdin
  --expected-revision <n> Optimistic concurrency check against content_revision
  --expected-updated-at <ts> Optimistic concurrency check against updated_at
  --force                 Write even when source, format, and rendered metadata match
  --dry-run               Render and validate limits without modifying D1

backfill options:
  --dry-run               Plan backfill without modifying D1`;
}

export function encodeSqlString(value) {
  if (typeof value !== 'string') {
    throw new TypeError('SQL string value must be a string.');
  }
  if (value.includes('\0')) {
    throw new Error('SQL string value cannot contain NUL (\\0) bytes.');
  }
  return `'${value.replace(/'/g, "''")}'`;
}

export function encodeSqlInt(value, label = 'integer') {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`Invalid ${label}: ${String(value)}`);
  }
  return String(value);
}

export function chunkStringBySqlBytes(text, maxSqlBytes = MAX_D1_CHUNK_SQL_BYTES) {
  if (typeof text !== 'string') {
    throw new TypeError('Chunk input must be a string.');
  }
  if (text.includes('\0')) {
    throw new Error('SQL string value cannot contain NUL (\\0) bytes.');
  }
  const chunks = [];
  let current = '';
  let currentSqlBytes = 2;
  for (const ch of text) {
    const chBytes = ch === "'" ? 2 : Buffer.byteLength(ch, 'utf8');
    if (current.length > 0 && currentSqlBytes + chBytes > maxSqlBytes) {
      chunks.push(current);
      current = ch;
      currentSqlBytes = 2 + chBytes;
    } else {
      current += ch;
      currentSqlBytes += chBytes;
    }
  }
  if (current.length > 0 || chunks.length === 0) {
    chunks.push(current);
  }
  return chunks;
}

function parseWranglerJson(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) {
    throw new Error('Wrangler D1 returned empty output.');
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

function resolveWranglerBin() {
  return resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');
}

async function runD1Sql(sql, target) {
  const byteLen = Buffer.byteLength(sql, 'utf8');
  if (byteLen > MAX_D1_SQL_BYTES) {
    throw new Error(
      `SQL statement exceeds D1 safety budget (${byteLen} bytes > ${MAX_D1_SQL_BYTES} bytes).`
    );
  }

  const wranglerBin = resolveWranglerBin();
  const args = [
    wranglerBin,
    'd1',
    'execute',
    target.db,
    target.remote ? '--remote' : '--local',
    '--json',
    '--yes',
    '--command',
    sql,
  ];
  if (!target.remote && target.persistTo) {
    args.push('--persist-to', target.persistTo);
  }

  const { stdout } = await execFileAsync(process.execPath, args, {
    cwd: rootDir,
    maxBuffer: 16 * 1024 * 1024,
  });
  const parsed = parseWranglerJson(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error('Unexpected Wrangler D1 response shape.');
  }
  for (const statementResult of parsed) {
    if (!statementResult?.success) {
      throw new Error(`Wrangler D1 query failed: ${JSON.stringify(statementResult)}`);
    }
  }
  return parsed;
}

async function loadRendererBundle() {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  const tempDir = mkdtempSync(join(tmpdir(), 'takumaru-content-cli-'));

  await esbuild.build({
    entryPoints: [
      resolve(rootDir, 'src/lib/render-content.ts'),
      resolve(rootDir, 'src/lib/work-outline.ts'),
    ],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    outdir: tempDir,
  });

  const renderMod = require(join(tempDir, 'render-content.js'));
  const workOutlineMod = require(join(tempDir, 'work-outline.js'));
  return {
    renderMod,
    workOutlineMod,
    cleanup() {
      rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

function columnNamesForLocale(locale) {
  if (locale === 'ja') {
    return {
      html: 'body_html_ja',
      source: 'body_source_ja',
      format: 'body_format_ja',
      rendered: 'body_rendered_html_ja',
      meta: 'body_rendered_meta_ja',
    };
  }
  return {
    html: 'body_html',
    source: 'body_source',
    format: 'body_format',
    rendered: 'body_rendered_html',
    meta: 'body_rendered_meta',
  };
}

function resolveCurrentLocaleState(row, locale, renderMod, workOutlineMod, table) {
  const cols = columnNamesForLocale(locale);
  const rawHtml = row[cols.html] ?? null;
  const rawSource = row[cols.source] ?? null;
  const storedFormat = row[cols.format] === 'markdown' ? 'markdown' : 'html';
  const meta = renderMod.parseRenderedBodyMeta(row[cols.meta]);
  const { beforeLabels, afterLabels } =
    table === 'works'
      ? workOutlineMod.getWorkOutlineLabels(row.slug, locale)
      : { beforeLabels: [], afterLabels: [] };

  let effectiveSource = null;
  let effectiveFormat = 'html';

  if (rawSource !== null && rawSource !== undefined) {
    const bodyHtmlChanged =
      storedFormat === 'html' &&
      rawHtml !== null &&
      meta !== null &&
      meta.bodyHtmlFp !== renderMod.computeStringFingerprint(rawHtml) &&
      meta.sourceFp ===
        renderMod.computeSourceFingerprint({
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
  };
}

function assertRowSizeWithinBudget(row, replacements) {
  const merged = { ...row, ...replacements };
  let totalBytes = 0;
  for (const value of Object.values(merged)) {
    if (typeof value === 'string') {
      totalBytes += Buffer.byteLength(value, 'utf8');
    }
  }
  if (totalBytes > MAX_D1_ROW_BYTES) {
    throw new Error(
      `Row payload exceeds D1 safe row budget (${totalBytes} bytes > ${MAX_D1_ROW_BYTES} bytes).`
    );
  }
}

async function fetchRowForEdit(table, slug, target) {
  const sql = `SELECT id, slug, title, title_ja, published, published_ja, content_revision, updated_at,
    body_html, body_source, body_format, (body_rendered_html IS NOT NULL) AS has_rendered_en, body_rendered_meta,
    body_html_ja, body_source_ja, body_format_ja, (body_rendered_html_ja IS NOT NULL) AS has_rendered_ja, body_rendered_meta_ja
    FROM ${table} WHERE slug = ${encodeSqlString(slug)} LIMIT 1;`;
  const [res] = await runD1Sql(sql, target);
  return res.results?.[0] ?? null;
}

async function writeRenderedLocaleUpdate({
  table,
  row,
  locale,
  source,
  format,
  legacyHtml,
  renderedHtml,
  metaJson,
  touchUpdatedAt,
  target,
}) {
  const cols = columnNamesForLocale(locale);
  const idLit = encodeSqlInt(row.id, 'id');
  const revLit = encodeSqlInt(row.content_revision, 'content_revision');
  const updatedAtClause = touchUpdatedAt ? ', updated_at = CURRENT_TIMESTAMP' : '';
  const whereClause = touchUpdatedAt
    ? `id = ${idLit} AND content_revision = ${revLit} AND updated_at = ${encodeSqlString(row.updated_at)}`
    : `id = ${idLit} AND content_revision = ${revLit}`;

  const assignments = [
    `${cols.source} = ${encodeSqlString(source)}`,
    `${cols.format} = ${encodeSqlString(format)}`,
  ];
  if (legacyHtml !== null) {
    assignments.push(`${cols.html} = ${encodeSqlString(legacyHtml)}`);
  }
  assignments.push(
    `${cols.rendered} = ${encodeSqlString(renderedHtml)}`,
    `${cols.meta} = ${encodeSqlString(metaJson)}`,
    'content_revision = content_revision + 1'
  );

  const singleSql = `UPDATE ${table} SET ${assignments.join(', ')}${updatedAtClause} WHERE ${whereClause} RETURNING id, slug, content_revision, updated_at;`;
  if (Buffer.byteLength(singleSql, 'utf8') <= MAX_D1_SQL_BYTES) {
    const [res] = await runD1Sql(singleSql, target);
    const updated = res.results?.[0] ?? null;
    if (!updated) {
      throw new Error(
        `Concurrency conflict on ${table} (${row.slug}): row was modified concurrently.`
      );
    }
    return updated;
  }

  // Fallback for large rendered payloads: clear rendered/meta atomically with CAS first,
  // then stream renderedHtml chunks and commit meta only after all chunks succeed.
  const step1Assignments = [
    `${cols.source} = ${encodeSqlString(source)}`,
    `${cols.format} = ${encodeSqlString(format)}`,
  ];
  if (legacyHtml !== null) {
    step1Assignments.push(`${cols.html} = ${encodeSqlString(legacyHtml)}`);
  }
  step1Assignments.push(
    `${cols.rendered} = NULL`,
    `${cols.meta} = NULL`,
    'content_revision = content_revision + 1'
  );
  const step1Sql = `UPDATE ${table} SET ${step1Assignments.join(', ')}${updatedAtClause} WHERE ${whereClause} RETURNING id, slug, content_revision, updated_at;`;
  if (Buffer.byteLength(step1Sql, 'utf8') > MAX_D1_SQL_BYTES) {
    throw new Error(
      `Source payload for ${table} (${row.slug}) exceeds D1 100 KB SQL statement limit.`
    );
  }

  const [step1Res] = await runD1Sql(step1Sql, target);
  const step1Row = step1Res.results?.[0] ?? null;
  if (!step1Row) {
    throw new Error(
      `Concurrency conflict on ${table} (${row.slug}): row was modified concurrently.`
    );
  }

  const nextRevLit = encodeSqlInt(step1Row.content_revision, 'content_revision');
  const chunks = chunkStringBySqlBytes(renderedHtml, MAX_D1_CHUNK_SQL_BYTES);
  const metaSql = encodeSqlString(metaJson);

  for (let i = 0; i < chunks.length; i += 1) {
    const isFirst = i === 0;
    const isLast = i === chunks.length - 1;
    const chunkExpr = isFirst
      ? encodeSqlString(chunks[i])
      : `${cols.rendered} || ${encodeSqlString(chunks[i])}`;
    const chunkAssignments = [`${cols.rendered} = ${chunkExpr}`];
    if (isLast) {
      chunkAssignments.push(`${cols.meta} = ${metaSql}`);
    }
    const chunkSql = `UPDATE ${table} SET ${chunkAssignments.join(', ')} WHERE id = ${idLit} AND content_revision = ${nextRevLit} RETURNING id;`;
    const [chunkRes] = await runD1Sql(chunkSql, target);
    if (!chunkRes.results?.[0]) {
      throw new Error(
        `Concurrency conflict while writing chunk ${i + 1}/${chunks.length} for ${table} (${row.slug}).`
      );
    }
  }

  return step1Row;
}

function parseCliArgs(argv) {
  const args = argv.filter((a, idx) => !(a === '--' && idx <= 1));
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
    return { command: 'help' };
  }

  const command = args[0];
  if (command !== 'get' && command !== 'save' && command !== 'backfill') {
    throw new Error(`Unknown command: ${command}`);
  }

  const opts = {
    command,
    local: false,
    remote: false,
    persistTo: null,
    db: DEFAULT_DB_NAME,
    json: false,
    type: null,
    slug: null,
    locale: 'en',
    format: null,
    file: null,
    stdin: false,
    out: null,
    expectedRevision: null,
    expectedUpdatedAt: null,
    force: false,
    dryRun: false,
  };

  for (let i = 1; i < args.length; i += 1) {
    const flag = args[i];
    if (flag === '--') continue;
    else if (flag === '-h' || flag === '--help') return { command: 'help' };
    else if (flag === '--local') opts.local = true;
    else if (flag === '--remote') opts.remote = true;
    else if (flag === '--json') opts.json = true;
    else if (flag === '--stdin') opts.stdin = true;
    else if (flag === '--force') opts.force = true;
    else if (flag === '--dry-run') opts.dryRun = true;
    else if (flag === '--persist-to') opts.persistTo = args[++i] ?? '';
    else if (flag === '--db') opts.db = args[++i] ?? '';
    else if (flag === '--type') opts.type = args[++i] ?? '';
    else if (flag === '--slug') opts.slug = args[++i] ?? '';
    else if (flag === '--locale') opts.locale = args[++i] ?? '';
    else if (flag === '--format') opts.format = args[++i] ?? '';
    else if (flag === '--file') opts.file = args[++i] ?? '';
    else if (flag === '--out') opts.out = args[++i] ?? '';
    else if (flag === '--expected-revision') {
      const parsed = Number(args[++i]);
      if (!Number.isSafeInteger(parsed) || parsed < 1) {
        throw new Error('--expected-revision must be a positive integer.');
      }
      opts.expectedRevision = parsed;
    } else if (flag === '--expected-updated-at') {
      opts.expectedUpdatedAt = args[++i] ?? '';
    } else {
      throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (opts.local && opts.remote) {
    throw new Error('Cannot specify both --local and --remote.');
  }
  if (opts.remote && opts.persistTo) {
    throw new Error('Cannot specify --persist-to with --remote.');
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(opts.db)) {
    throw new Error(`Invalid --db name: ${opts.db}`);
  }
  if (opts.locale !== 'en' && opts.locale !== 'ja') {
    throw new Error(`Invalid --locale: ${opts.locale}. Expected 'en' or 'ja'.`);
  }

  return opts;
}

async function readStdinUtf8() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function handleGet(opts, bundle) {
  const table = TABLES[opts.type];
  if (!table) throw new Error('--type must be "work" or "note".');
  if (!opts.slug) throw new Error('--slug is required.');

  const target = { db: opts.db, remote: opts.remote, persistTo: opts.persistTo };
  const row = await fetchRowForEdit(table, opts.slug, target);
  if (!row) {
    throw new Error(`Article not found: ${opts.type} "${opts.slug}".`);
  }

  const state = resolveCurrentLocaleState(
    row,
    opts.locale,
    bundle.renderMod,
    bundle.workOutlineMod,
    table
  );
  if (opts.out) {
    writeFileSync(resolve(opts.out), state.effectiveSource ?? '', 'utf8');
  }

  const payload = {
    ok: true,
    type: opts.type,
    slug: row.slug,
    locale: opts.locale,
    format: state.effectiveFormat,
    contentRevision: row.content_revision,
    updatedAt: row.updated_at,
    hasSource: state.effectiveSource !== null,
    ...(opts.out ? { outFile: resolve(opts.out) } : { source: state.effectiveSource }),
  };

  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(
      `${opts.type} "${row.slug}" (${opts.locale}) format=${state.effectiveFormat} revision=${row.content_revision} updated_at=${row.updated_at}`
    );
    if (!opts.out && state.effectiveSource !== null) {
      console.log('---');
      console.log(state.effectiveSource);
    }
  }
}

async function handleSave(opts, bundle) {
  const table = TABLES[opts.type];
  if (!table) throw new Error('--type must be "work" or "note".');
  if (!opts.slug) throw new Error('--slug is required.');
  if (opts.format !== 'markdown' && opts.format !== 'html') {
    throw new Error('--format must be "markdown" or "html".');
  }
  if ((opts.file && opts.stdin) || (!opts.file && !opts.stdin)) {
    throw new Error('Specify exactly one of --file <path> or --stdin.');
  }

  const source = opts.file ? readFileSync(resolve(opts.file), 'utf8') : await readStdinUtf8();
  if (source.includes('\0')) {
    throw new Error('Source cannot contain NUL (\\0) bytes.');
  }

  const target = { db: opts.db, remote: opts.remote, persistTo: opts.persistTo };
  const row = await fetchRowForEdit(table, opts.slug, target);
  if (!row) {
    throw new Error(`Article not found: ${opts.type} "${opts.slug}".`);
  }

  if (opts.expectedRevision !== null && row.content_revision !== opts.expectedRevision) {
    throw new Error(
      `Concurrency conflict on ${opts.type} "${row.slug}": expected revision ${opts.expectedRevision}, found ${row.content_revision}.`
    );
  }
  if (opts.expectedUpdatedAt !== null && row.updated_at !== opts.expectedUpdatedAt) {
    throw new Error(
      `Concurrency conflict on ${opts.type} "${row.slug}": expected updated_at "${opts.expectedUpdatedAt}", found "${row.updated_at}".`
    );
  }

  const { beforeLabels, afterLabels } =
    table === 'works'
      ? bundle.workOutlineMod.getWorkOutlineLabels(row.slug, opts.locale)
      : { beforeLabels: [], afterLabels: [] };

  const renderOpts = {
    source,
    format: opts.format,
    beforeLabels,
    afterLabels,
  };
  const rendered = await bundle.renderMod.renderContent(renderOpts);
  if (!rendered.safeHtml) {
    throw new Error(
      `Refusing to save ${opts.type} "${row.slug}" (${opts.locale}): sanitized body is empty.`
    );
  }

  const legacyHtml = rendered.safeHtml;
  const meta = bundle.renderMod.buildRenderedBodyMeta(rendered, renderOpts, legacyHtml);
  const metaJson = JSON.stringify(meta);

  const cols = columnNamesForLocale(opts.locale);
  const hasRenderedCol = opts.locale === 'ja' ? row.has_rendered_ja : row.has_rendered_en;
  assertRowSizeWithinBudget(row, {
    [cols.source]: source,
    [cols.html]: legacyHtml,
    [cols.rendered]: rendered.html,
    [cols.meta]: metaJson,
  });

  const unchanged =
    !opts.force &&
    row[cols.source] === source &&
    row[cols.format] === opts.format &&
    row[cols.html] === legacyHtml &&
    row[cols.meta] === metaJson &&
    hasRenderedCol === 1;

  if (unchanged) {
    const result = {
      ok: true,
      unchanged: true,
      type: opts.type,
      slug: row.slug,
      locale: opts.locale,
      format: opts.format,
      contentRevision: row.content_revision,
      updatedAt: row.updated_at,
    };
    console.log(opts.json ? JSON.stringify(result, null, 2) : `Unchanged: ${opts.type} "${row.slug}" (${opts.locale}).`);
    return;
  }

  if (opts.dryRun) {
    const result = {
      ok: true,
      dryRun: true,
      type: opts.type,
      slug: row.slug,
      locale: opts.locale,
      format: opts.format,
      renderedBytes: Buffer.byteLength(rendered.html, 'utf8'),
      sectionCount: rendered.sections.length,
      previousRevision: row.content_revision,
    };
    console.log(opts.json ? JSON.stringify(result, null, 2) : `Dry run OK: ${opts.type} "${row.slug}" (${opts.locale}), ${rendered.sections.length} sections, ${result.renderedBytes} bytes.`);
    return;
  }

  const updated = await writeRenderedLocaleUpdate({
    table,
    row,
    locale: opts.locale,
    source,
    format: opts.format,
    legacyHtml,
    renderedHtml: rendered.html,
    metaJson,
    touchUpdatedAt: true,
    target,
  });

  const result = {
    ok: true,
    unchanged: false,
    type: opts.type,
    slug: updated.slug,
    locale: opts.locale,
    format: opts.format,
    contentRevision: updated.content_revision,
    updatedAt: updated.updated_at,
    renderedBytes: Buffer.byteLength(rendered.html, 'utf8'),
    sectionCount: rendered.sections.length,
  };
  console.log(
    opts.json
      ? JSON.stringify(result, null, 2)
      : `Saved ${opts.type} "${updated.slug}" (${opts.locale}, ${opts.format}) -> revision ${updated.content_revision} (${result.renderedBytes} bytes).`
  );
}

async function fetchTableRowsForBackfill(table, target) {
  const [metaRes] = await runD1Sql(
    `SELECT id,
      LENGTH(COALESCE(body_html, '')) + LENGTH(COALESCE(body_source, '')) +
      LENGTH(COALESCE(body_html_ja, '')) + LENGTH(COALESCE(body_source_ja, '')) AS approx_bytes
     FROM ${table} ORDER BY id ASC;`,
    target
  );
  const items = metaRes.results ?? [];
  const rows = [];
  let batchIds = [];
  let batchBytes = 0;

  const flushSelectBatch = async () => {
    if (batchIds.length === 0) return;
    const idList = batchIds.map((id) => encodeSqlInt(id, 'id')).join(', ');
    const [res] = await runD1Sql(
      `SELECT id, slug, title, title_ja, published, published_ja, content_revision, updated_at,
        body_html, body_source, body_format, (body_rendered_html IS NOT NULL) AS has_rendered_en, body_rendered_meta,
        body_html_ja, body_source_ja, body_format_ja, (body_rendered_html_ja IS NOT NULL) AS has_rendered_ja, body_rendered_meta_ja
       FROM ${table} WHERE id IN (${idList}) ORDER BY id ASC;`,
      target
    );
    rows.push(...(res.results ?? []));
    batchIds = [];
    batchBytes = 0;
  };

  for (const item of items) {
    const approx = Number(item.approx_bytes ?? 0) + 1024;
    if (batchIds.length > 0 && (batchBytes + approx > 250_000 || batchIds.length >= 25)) {
      await flushSelectBatch();
    }
    batchIds.push(item.id);
    batchBytes += approx;
  }
  await flushSelectBatch();
  return rows;
}

function buildSingleLocaleUpdateSql({
  table,
  id,
  slug,
  expectedRevision,
  locale,
  source,
  format,
  legacyHtml,
  renderedHtml,
  metaJson,
  touchUpdatedAt,
  expectedUpdatedAt,
}) {
  const cols = columnNamesForLocale(locale);
  const idLit = encodeSqlInt(id, 'id');
  const revLit = encodeSqlInt(expectedRevision, 'content_revision');
  const updatedAtClause = touchUpdatedAt ? ', updated_at = CURRENT_TIMESTAMP' : '';
  const whereClause = touchUpdatedAt
    ? `id = ${idLit} AND content_revision = ${revLit} AND updated_at = ${encodeSqlString(expectedUpdatedAt)}`
    : `id = ${idLit} AND content_revision = ${revLit}`;

  const assignments = [
    `${cols.source} = ${encodeSqlString(source)}`,
    `${cols.format} = ${encodeSqlString(format)}`,
  ];
  if (legacyHtml !== null) {
    assignments.push(`${cols.html} = ${encodeSqlString(legacyHtml)}`);
  }
  assignments.push(
    `${cols.rendered} = ${encodeSqlString(renderedHtml)}`,
    `${cols.meta} = ${encodeSqlString(metaJson)}`,
    'content_revision = content_revision + 1'
  );

  return `UPDATE ${table} SET ${assignments.join(', ')}${updatedAtClause} WHERE ${whereClause} RETURNING id, slug, content_revision, updated_at;`;
}

async function handleBackfill(opts, bundle) {
  const target = { db: opts.db, remote: opts.remote, persistTo: opts.persistTo };
  const summary = {
    ok: true,
    dryRun: opts.dryRun,
    remote: opts.remote,
    scanned: 0,
    updated: 0,
    skipped: 0,
    entries: [],
  };

  let pendingBatch = [];
  let pendingBatchBytes = 0;

  const flushUpdateBatch = async () => {
    if (pendingBatch.length === 0) return;
    const combinedSql = pendingBatch.map((item) => item.sql).join('\n');
    const results = await runD1Sql(combinedSql, target);
    for (let i = 0; i < pendingBatch.length; i += 1) {
      if (!results[i]?.results?.[0]) {
        const item = pendingBatch[i];
        throw new Error(
          `Concurrency conflict on ${item.table} (${item.slug}, ${item.locale}): row was modified concurrently.`
        );
      }
    }
    pendingBatch = [];
    pendingBatchBytes = 0;
  };

  for (const table of ['works', 'notes']) {
    const rows = await fetchTableRowsForBackfill(table, target);

    for (let row of rows) {
      for (const locale of ['en', 'ja']) {
        const state = resolveCurrentLocaleState(
          row,
          locale,
          bundle.renderMod,
          bundle.workOutlineMod,
          table
        );
        if (state.effectiveSource === null) {
          continue;
        }
        summary.scanned += 1;

        const expectedSourceFp = bundle.renderMod.computeSourceFingerprint({
          source: state.effectiveSource,
          format: state.effectiveFormat,
          beforeLabels: state.beforeLabels,
          afterLabels: state.afterLabels,
        });
        const expectedBodyHtmlFp = bundle.renderMod.computeStringFingerprint(state.rawHtml ?? '');
        const hasRenderedCol = locale === 'ja' ? row.has_rendered_ja : row.has_rendered_en;
        const isFresh =
          state.meta !== null &&
          state.meta.sourceFp === expectedSourceFp &&
          state.meta.bodyHtmlFp === expectedBodyHtmlFp &&
          hasRenderedCol === 1;

        if (isFresh) {
          summary.skipped += 1;
          continue;
        }

        const renderOpts = {
          source: state.effectiveSource,
          format: state.effectiveFormat,
          beforeLabels: state.beforeLabels,
          afterLabels: state.afterLabels,
        };
        const rendered = await bundle.renderMod.renderContent(renderOpts);
        const nextLegacyHtml =
          state.effectiveFormat === 'markdown' ? rendered.safeHtml : null;
        const bodyHtmlForFp = nextLegacyHtml ?? state.rawHtml ?? '';
        const meta = bundle.renderMod.buildRenderedBodyMeta(rendered, renderOpts, bodyHtmlForFp);
        const metaJson = JSON.stringify(meta);

        assertRowSizeWithinBudget(row, {
          [state.cols.source]: state.effectiveSource,
          ...(nextLegacyHtml !== null ? { [state.cols.html]: nextLegacyHtml } : {}),
          [state.cols.rendered]: rendered.html,
          [state.cols.meta]: metaJson,
        });

        if (!opts.dryRun) {
          const singleSql = buildSingleLocaleUpdateSql({
            table,
            id: row.id,
            slug: row.slug,
            expectedRevision: row.content_revision,
            locale,
            source: state.effectiveSource,
            format: state.effectiveFormat,
            legacyHtml: nextLegacyHtml,
            renderedHtml: rendered.html,
            metaJson,
            touchUpdatedAt: false,
          });
          const sqlBytes = Buffer.byteLength(singleSql, 'utf8');

          if (sqlBytes <= MAX_D1_SQL_BYTES) {
            if (
              pendingBatch.length > 0 &&
              (pendingBatchBytes + sqlBytes + 1 > MAX_D1_SQL_BYTES || pendingBatch.length >= 20)
            ) {
              await flushUpdateBatch();
            }
            pendingBatch.push({ sql: singleSql, table, slug: row.slug, locale });
            pendingBatchBytes += sqlBytes + 1;
            row = { ...row, content_revision: row.content_revision + 1 };
          } else {
            await flushUpdateBatch();
            const updated = await writeRenderedLocaleUpdate({
              table,
              row,
              locale,
              source: state.effectiveSource,
              format: state.effectiveFormat,
              legacyHtml: nextLegacyHtml,
              renderedHtml: rendered.html,
              metaJson,
              touchUpdatedAt: false,
              target,
            });
            row = { ...row, content_revision: updated.content_revision };
          }
        }

        summary.updated += 1;
        summary.entries.push({
          table,
          slug: row.slug,
          locale,
          format: state.effectiveFormat,
          renderedBytes: Buffer.byteLength(rendered.html, 'utf8'),
        });
      }
    }
  }

  if (!opts.dryRun) {
    await flushUpdateBatch();
  }

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `Backfill ${opts.dryRun ? '(dry-run) ' : ''}complete: scanned=${summary.scanned} updated=${summary.updated} skipped=${summary.skipped}.`
    );
  }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseCliArgs(argv);
  if (opts.command === 'help') {
    console.log(helpText());
    return;
  }

  const bundle = await loadRendererBundle();
  try {
    if (opts.command === 'get') {
      await handleGet(opts, bundle);
    } else if (opts.command === 'save') {
      await handleSave(opts, bundle);
    } else if (opts.command === 'backfill') {
      await handleBackfill(opts, bundle);
    }
  } finally {
    bundle.cleanup();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
