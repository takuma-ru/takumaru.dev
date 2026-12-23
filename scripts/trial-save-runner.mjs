#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wranglerBin = resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function parseArgs(argv) {
  const opts = {
    baseUrl: process.env.TRIAL_BASE_URL ?? '',
    workerName: process.env.TRIAL_WORKER_NAME ?? '',
    dbName: process.env.TRIAL_DB_NAME ?? '',
    tokenFile: process.env.TRIAL_SECRETS_FILE ?? '',
    wranglerConfig: process.env.TRIAL_WRANGLER_CONFIG ?? '',
    summaryOut: process.env.TRIAL_SUMMARY_OUT ?? '',
    initialRevision: 1,
    skipTelemetry: false,
    skipTail: false,
    telemetryWaitMs: 60_000,
    telemetryPollMs: 12_000,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--base-url') opts.baseUrl = argv[++i] ?? '';
    else if (flag === '--worker-name') opts.workerName = argv[++i] ?? '';
    else if (flag === '--db-name') opts.dbName = argv[++i] ?? '';
    else if (flag === '--token-file') opts.tokenFile = argv[++i] ?? '';
    else if (flag === '--wrangler-config') opts.wranglerConfig = argv[++i] ?? '';
    else if (flag === '--summary-out') opts.summaryOut = argv[++i] ?? '';
    else if (flag === '--initial-revision') opts.initialRevision = Number(argv[++i] ?? 1);
    else if (flag === '--telemetry-wait-ms') opts.telemetryWaitMs = Number(argv[++i] ?? 60_000);
    else if (flag === '--telemetry-poll-ms') opts.telemetryPollMs = Number(argv[++i] ?? 12_000);
    else if (flag === '--skip-telemetry') opts.skipTelemetry = true;
    else if (flag === '--skip-tail') opts.skipTail = true;
    else throw new Error(`Unknown option: ${flag}`);
  }

  if (!opts.baseUrl) throw new Error('--base-url is required.');
  if (!opts.tokenFile) throw new Error('--token-file is required.');
  return opts;
}

function readSecretToken(tokenFile) {
  const parsed = JSON.parse(readFileSync(resolve(tokenFile), 'utf8'));
  const token = typeof parsed?.TRIAL_SAVE_TOKEN === 'string' ? parsed.TRIAL_SAVE_TOKEN.trim() : '';
  if (token.length < 16) {
    throw new Error('TRIAL_SAVE_TOKEN in token file is missing or too short.');
  }
  return token;
}

export function stripHtmlTagsAndEntities(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

export function classifyCpuLimitError({ status, contentType, bodyText }) {
  if (status === 503 || status === 500 || status === 502) {
    if (/\b1102\b|exceeded\s+cpu|cpu\s+time\s+limit/i.test(bodyText)) {
      return true;
    }
    if (status === 503 && contentType.includes('text/html') && /cloudflare/i.test(bodyText)) {
      return true;
    }
  }
  return false;
}

function assertCondition(cond, message) {
  if (!cond) {
    throw new Error(message);
  }
}

export function readTelemetryField(event, dottedKey) {
  if (!event || typeof event !== 'object') return undefined;
  if (dottedKey in event) {
    return event[dottedKey];
  }
  const parts = dottedKey.split('.');
  let current = event;
  for (const part of parts) {
    if (!current || typeof current !== 'object' || !(part in current)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

export function summarizeScopedTelemetryEvents(events, { workerName, allowedPaths, rayIds }) {
  const matched = [];
  for (const evt of events) {
    const service = readTelemetryField(evt, '$metadata.service');
    if (workerName && service && service !== workerName) {
      continue;
    }
    const rawPath = readTelemetryField(evt, '$workers.event.request.path');
    const rawUrl = readTelemetryField(evt, '$workers.event.request.url');
    let path = typeof rawPath === 'string' ? rawPath : null;
    if (!path && typeof rawUrl === 'string') {
      try {
        path = new URL(rawUrl).pathname;
      } catch {
        path = null;
      }
    }
    const rayId = readTelemetryField(evt, '$workers.event.rayId');
    const rayMatch = typeof rayId === 'string' && rayIds.has(rayId);
    const pathMatch = typeof path === 'string' && allowedPaths.has(path);
    if (!pathMatch && !rayMatch) {
      continue;
    }
    const cpuRaw = readTelemetryField(evt, '$workers.cpuTimeMs');
    const wallRaw = readTelemetryField(evt, '$workers.wallTimeMs');
    const statusRaw = readTelemetryField(evt, '$workers.event.response.status');
    const outcomeRaw =
      readTelemetryField(evt, '$metadata.outcome') ?? readTelemetryField(evt, '$workers.outcome');
    const coldStartRaw = readTelemetryField(evt, '$workers.event.coldStart');

    matched.push({
      path,
      rayId: typeof rayId === 'string' ? rayId : null,
      cpuTimeMs: typeof cpuRaw === 'number' ? cpuRaw : null,
      wallTimeMs: typeof wallRaw === 'number' ? wallRaw : null,
      status: typeof statusRaw === 'number' ? statusRaw : null,
      outcome: typeof outcomeRaw === 'string' ? outcomeRaw : null,
      coldStart: typeof coldStartRaw === 'boolean' ? coldStartRaw : null,
    });
  }
  return matched;
}

function startSanitizedTail({ workerName, wranglerConfig, allowedPaths }) {
  const records = [];
  let stderrSummary = '';
  let child = null;
  let buffer = '';

  try {
    child = spawn(
      process.execPath,
      [wranglerBin, 'tail', workerName, '--config', wranglerConfig, '--format', 'json'],
      {
        cwd: rootDir,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
  } catch (error) {
    return {
      async waitReady() {},
      async stop() {
        return {
          available: false,
          reason: error instanceof Error ? error.message : String(error),
          events: [],
        };
      },
    };
  }

  let settledExit = null;
  let connected = false;

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith('{')) continue;
      try {
        const parsed = JSON.parse(line);
        const rawUrl = parsed?.event?.request?.url;
        let pathname = null;
        if (typeof rawUrl === 'string') {
          try {
            pathname = new URL(rawUrl).pathname;
          } catch {
            pathname = null;
          }
        }
        if (!pathname || !allowedPaths.has(pathname)) {
          continue;
        }
        records.push({
          path: pathname,
          outcome: typeof parsed?.outcome === 'string' ? parsed.outcome : 'unknown',
          exceptionNames: Array.isArray(parsed?.exceptions)
            ? parsed.exceptions.map((e) => String(e?.name ?? 'Error')).slice(0, 5)
            : [],
        });
      } catch {
        // Ignore non-JSON preamble lines.
      }
    }
  });

  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8');
    if (/Connected to/i.test(text)) {
      connected = true;
    }
    if (stderrSummary.length < 400) {
      stderrSummary += text.replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]').slice(0, 400 - stderrSummary.length);
    }
  });

  child.on('exit', (code) => {
    settledExit = code;
  });

  return {
    async waitReady() {
      const deadline = Date.now() + 4500;
      while (Date.now() < deadline) {
        if (connected || settledExit !== null) break;
        await sleep(200);
      }
    },
    async stop() {
      if (child && settledExit === null) {
        child.kill('SIGTERM');
        await sleep(400);
        if (settledExit === null) {
          child.kill('SIGKILL');
        }
      }
      if (records.length === 0 && settledExit !== null && settledExit !== 0) {
        return {
          available: false,
          reason: `wrangler tail exited (${settledExit}): ${stderrSummary.trim() || 'no details'}`,
          events: [],
        };
      }
      return {
        available: records.length > 0 || connected,
        reason: connected ? 'ok' : records.length > 0 ? 'ok' : 'no_tail_events_captured',
        events: records,
      };
    },
  };
}

async function timedRequest(baseUrl, path, init, { retryColdEdge = false } = {}) {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
  const maxAttempts = retryColdEdge ? 6 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const started = performance.now();
    try {
      const res = await fetch(url, init);
      const bodyText = await res.text();
      const httpDurationMs = Math.round((performance.now() - started) * 100) / 100;
      const contentType = res.headers.get('content-type') ?? '';
      const cfRay = res.headers.get('cf-ray') ?? null;

      // Retry only if workers.dev DNS/routing has not yet propagated after fresh deploy.
      const isEdgeNotPropagated =
        retryColdEdge &&
        attempt < maxAttempts &&
        (res.status === 530 || (res.status === 404 && contentType.includes('text/html')));
      if (isEdgeNotPropagated) {
        await sleep(2000);
        continue;
      }

      let json = null;
      if (contentType.includes('application/json')) {
        try {
          json = JSON.parse(bodyText);
        } catch {
          json = null;
        }
      }

      const cpuLimitError = classifyCpuLimitError({ status: res.status, contentType, bodyText });
      return {
        path,
        httpDurationMs,
        status: res.status,
        cfRay,
        contentType,
        json,
        cpuLimitError,
        errorSnippet: !res.ok && !json ? bodyText.slice(0, 160).replace(/\s+/g, ' ').trim() : null,
      };
    } catch (error) {
      if (retryColdEdge && attempt < maxAttempts) {
        await sleep(2000);
        continue;
      }
      throw error;
    }
  }
  throw new Error(`Exhausted attempts for ${path}`);
}

async function queryObservabilityTelemetry({
  accountId,
  apiToken,
  workerName,
  startMs,
  endMs,
  allowedPaths,
  rayIds,
  waitMs,
  pollMs,
}) {
  if (!accountId || !apiToken || !workerName) {
    return { available: false, reason: 'missing_credentials_or_worker_name', events: [] };
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workers/observability/telemetry/query`;
  const deadline = Date.now() + waitMs;
  let lastMatched = [];
  let lastStatus = null;

  while (true) {
    const payload = {
      queryId: `save-worker-trial-${Date.now()}`,
      view: 'events',
      dry: true,
      timeframe: {
        from: startMs - 60_000,
        to: Math.max(endMs, Date.now()) + 60_000,
      },
      limit: 100,
      parameters: {
        datasets: ['cloudflare-workers'],
        filterCombination: 'and',
        filters: [
          {
            key: '$metadata.service',
            operation: 'eq',
            type: 'string',
            value: workerName,
          },
        ],
      },
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    lastStatus = res.status;

    if (res.status === 401 || res.status === 403) {
      return {
        available: false,
        httpStatus: res.status,
        reason: 'permission_denied_or_unauthorized',
        events: [],
      };
    }

    if (!res.ok) {
      return {
        available: false,
        httpStatus: res.status,
        reason: `telemetry_http_${res.status}`,
        events: [],
      };
    }

    const parsed = await res.json();
    const rawEvents = Array.isArray(parsed?.result?.events?.events)
      ? parsed.result.events.events
      : Array.isArray(parsed?.result?.events)
        ? parsed.result.events
        : [];
    lastMatched = summarizeScopedTelemetryEvents(rawEvents, { workerName, allowedPaths, rayIds });

    const seenPaths = new Set(lastMatched.map((e) => e.path).filter(Boolean));
    if (seenPaths.size >= allowedPaths.size || Date.now() >= deadline) {
      return {
        available: true,
        httpStatus: res.status,
        reason: lastMatched.length > 0 ? 'ok' : 'no_events_within_wait',
        events: lastMatched,
      };
    }

    await sleep(Math.min(pollMs, Math.max(1000, deadline - Date.now())));
  }
}

async function queryGraphqlCpu({ accountId, apiToken, workerName, startMs, endMs }) {
  if (!accountId || !apiToken || !workerName) {
    return { available: false, reason: 'missing_credentials_or_worker_name' };
  }

  const query = `query SaveWorkerTrialCpu($accountTag: String!, $datetimeStart: Time!, $datetimeEnd: Time!, $scriptName: String!) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        workersInvocationsAdaptive(
          limit: 50
          filter: {
            scriptName: $scriptName
            datetime_geq: $datetimeStart
            datetime_leq: $datetimeEnd
          }
        ) {
          sum {
            requests
            errors
            subrequests
          }
          quantiles {
            cpuTimeP50
            cpuTimeP75
            cpuTimeP90
            cpuTimeP99
          }
          dimensions {
            status
          }
        }
      }
    }
  }`;

  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query,
      variables: {
        accountTag: accountId,
        datetimeStart: new Date(startMs - 120_000).toISOString(),
        datetimeEnd: new Date(endMs + 120_000).toISOString(),
        scriptName: workerName,
      },
    }),
  });

  if (res.status === 401 || res.status === 403) {
    return { available: false, httpStatus: res.status, reason: 'permission_denied_or_unauthorized' };
  }
  if (!res.ok) {
    return { available: false, httpStatus: res.status, reason: `graphql_http_${res.status}` };
  }

  const body = await res.json();
  if (Array.isArray(body?.errors) && body.errors.length > 0) {
    return {
      available: false,
      httpStatus: res.status,
      reason: String(body.errors[0]?.message ?? 'graphql_error').slice(0, 120),
    };
  }

  const rows = body?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive ?? [];
  return {
    available: true,
    httpStatus: res.status,
    reason: rows.length > 0 ? 'ok' : 'no_rows_yet',
    rows: rows.map((row) => ({
      status: row?.dimensions?.status ?? null,
      requests: row?.sum?.requests ?? 0,
      errors: row?.sum?.errors ?? 0,
      subrequests: row?.sum?.subrequests ?? 0,
      cpuTimeP50: row?.quantiles?.cpuTimeP50 ?? null,
      cpuTimeP75: row?.quantiles?.cpuTimeP75 ?? null,
      cpuTimeP90: row?.quantiles?.cpuTimeP90 ?? null,
      cpuTimeP99: row?.quantiles?.cpuTimeP99 ?? null,
    })),
  };
}

function buildProbeCases(runTag, initialRevision) {
  const mdFirstSnippet = `const coldTrialId: string = "${runTag}-first";\nexport const coldRatio: number = 2;`;
  const mdWarmTsSnippet = `const warmTrialId: string = "${runTag}-warm-ts";\nexport const warmScale: number = 3;`;
  const mdMultiSnippets = {
    tsx: `export const TrialBadge = ({ label }: { label: string }) => <span data-run="${runTag}">${'{label}'}</span>;`,
    vue: `<template><button type="button">${runTag}</button></template>`,
    css: `.trial-${runTag.replace(/[^a-z0-9-]/gi, '')} { color: CanvasText; }`,
    json: `{"trialRun":"${runTag}","ok":true}`,
    bash: `echo "${runTag}" && pnpm run typecheck`,
  };
  const htmlWorkSnippet = `const modalTrialTag: string = "${runTag}-work-ja";`;

  return {
    mdFirstSnippet,
    mdWarmTsSnippet,
    mdMultiSnippets,
    htmlWorkSnippet,
    mdFirstSource: [
      '## Trial Markdown Heading',
      '',
      'Edited in Markdown with **safe emphasis**, <del>inline HTML</del>, and [external ref](https://example.com/ref).',
      '',
      '<script>alert("xss")</script>',
      '<img src="https://example.com/ok.png" onerror="alert(1)" alt="Diagram">',
      '',
      '[bad](javascript:alert(1))',
      '',
      '<h3>Inline HTML Subheading</h3>',
      '',
      '```ts',
      mdFirstSnippet,
      '```',
    ].join('\n'),
    mdWarmTsSource: [
      '## Warm Single Shiki Section',
      '',
      'Warm isolate save with uncached TypeScript snippet.',
      '',
      '```ts',
      mdWarmTsSnippet,
      '```',
    ].join('\n'),
    mdMultiSource: [
      '## Multi-Grammar Shiki Section',
      '',
      '<p>Inline HTML paragraph for warm multi-grammar save.</p>',
      '',
      '```tsx',
      mdMultiSnippets.tsx,
      '```',
      '',
      '```vue',
      mdMultiSnippets.vue,
      '```',
      '',
      '```css',
      mdMultiSnippets.css,
      '```',
      '',
      '```json',
      mdMultiSnippets.json,
      '```',
      '',
      '```bash',
      mdMultiSnippets.bash,
      '```',
    ].join('\n'),
    htmlWorkJaSource: [
      `<p>SQL テスト: 'single' "double" ; -- /* */ \\slash \${tmpl} (${runTag})</p>`,
      '<h3>実装メモ</h3>',
      '<script>alert(1)</script>',
      `<pre><code class="language-ts">${htmlWorkSnippet}</code></pre>`,
    ].join(''),
    initialRevision,
  };
}

function formatMarkdownSummary(report) {
  const lines = [
    '## Save Worker CPU Trial Report',
    '',
    `- Worker: \`${report.workerName || 'local'}\``,
    `- Scratch D1: \`${report.dbName || 'local'}\``,
    `- CPU-limit errors observed: **${report.cpuLimitErrorCount}**`,
    `- Observability REST telemetry: \`${report.telemetry.observability.available ? 'available' : `unavailable (${report.telemetry.observability.reason})`}\``,
    `- GraphQL Analytics: \`${report.telemetry.graphql.available ? 'available' : `unavailable (${report.telemetry.graphql.reason})`}\``,
    `- Wrangler Tail outcomes: \`${report.telemetry.tail.available ? 'available' : `unavailable (${report.telemetry.tail.reason})`}\``,
    '',
    '| Case | Phase | HTTP Status | HTTP Wall (ms) | Worker Wall (ms) | CF CPU (ms) | CF Outcome | CPU Limit |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- | --- |',
  ];

  for (const item of report.cases) {
    const cfCpu =
      item.telemetryCpuTimeMs === null || item.telemetryCpuTimeMs === undefined
        ? 'n/a'
        : item.telemetryCpuTimeMs === 0
          ? '0 (<1 ms)'
          : String(item.telemetryCpuTimeMs);
    lines.push(
      `| \`${item.id}\` | ${item.phase} | ${item.status} | ${item.httpDurationMs.toFixed(2)} | ${item.workerWallMs ?? 'n/a'} | ${cfCpu} | ${item.telemetryOutcome ?? 'n/a'} | ${item.cpuLimitError ? 'YES' : 'no'} |`
    );
  }

  if (report.telemetry.graphql.available && Array.isArray(report.telemetry.graphql.rows) && report.telemetry.graphql.rows.length > 0) {
    lines.push('', '### GraphQL `workersInvocationsAdaptive` Quantiles', '');
    lines.push('| Status | Requests | Errors | P50 CPU (ms) | P75 CPU (ms) | P90 CPU (ms) | P99 CPU (ms) |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const row of report.telemetry.graphql.rows) {
      lines.push(
        `| ${row.status ?? 'all'} | ${row.requests} | ${row.errors} | ${row.cpuTimeP50 ?? 'n/a'} | ${row.cpuTimeP75 ?? 'n/a'} | ${row.cpuTimeP90 ?? 'n/a'} | ${row.cpuTimeP99 ?? 'n/a'} |`
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const token = readSecretToken(opts.tokenFile);
  const runTag = `${opts.workerName || 'local'}-${Date.now().toString(36)}`;
  const fixtures = buildProbeCases(runTag, opts.initialRevision);

  const probePaths = new Set([
    '/trial/01-md-first/save',
    '/trial/02-md-warm-uncached-ts/save',
    '/trial/03-md-warm-multi-shiki/save',
    '/trial/04-html-warm-work-ja/save',
    '/trial/05-revision-conflict/save',
    '/trial/06-auth-missing/save',
    '/trial/06-auth-wrong/save',
    '/trial/06-auth-read/read',
    '/trial/07-roundtrip-note-en/read',
    '/trial/07-roundtrip-work-ja/read',
  ]);

  const tailHandle =
    !opts.skipTelemetry && !opts.skipTail && opts.workerName && opts.wranglerConfig
      ? startSanitizedTail({
          workerName: opts.workerName,
          wranglerConfig: opts.wranglerConfig,
          allowedPaths: probePaths,
        })
      : null;

  if (tailHandle) {
    await tailHandle.waitReady();
  }

  const startMs = Date.now();
  const cases = [];
  const rayIds = new Set();
  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let mdFirstSucceeded = false;
  let htmlWorkJaSucceeded = false;

  try {
    // 1. Cold first request: Markdown + inline HTML + XSS stripping + uncached Shiki TS
    const c1 = await timedRequest(
      opts.baseUrl,
      '/trial/01-md-first/save',
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          type: 'note',
          slug: 'banner-reload-flash',
          locale: 'en',
          format: 'markdown',
          source: fixtures.mdFirstSource,
          expectedRevision: fixtures.initialRevision,
        }),
      },
      { retryColdEdge: true }
    );
    if (c1.cfRay) rayIds.add(c1.cfRay.split('-')[0]);
    if (!c1.cpuLimitError) {
      assertCondition(c1.status === 200 && c1.json?.ok === true, `Case 01 failed: HTTP ${c1.status}`);
      assertCondition(c1.json.unchanged === false, 'Case 01 expected unchanged=false');
      assertCondition(c1.json.contentRevision === fixtures.initialRevision + 1, 'Case 01 revision did not increment');
      assertCondition(c1.json.sectionCount === 2, 'Case 01 expected 2 outline sections');
      mdFirstSucceeded = true;
    }
    cases.push({ id: '01-md-first', phase: 'first', ...c1 });

    // 2. Warm single-grammar uncached Shiki TS
    const c2 = await timedRequest(opts.baseUrl, '/trial/02-md-warm-uncached-ts/save', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'note',
        slug: 'font-transfer-unicode-range',
        locale: 'en',
        format: 'markdown',
        source: fixtures.mdWarmTsSource,
        expectedRevision: fixtures.initialRevision,
      }),
    });
    if (c2.cfRay) rayIds.add(c2.cfRay.split('-')[0]);
    if (!c2.cpuLimitError) {
      assertCondition(c2.status === 200 && c2.json?.ok === true, `Case 02 failed: HTTP ${c2.status}`);
      assertCondition(c2.json.contentRevision === fixtures.initialRevision + 1, 'Case 02 revision did not increment');
    }
    cases.push({ id: '02-md-warm-uncached-ts', phase: 'warm', ...c2 });

    // 3. Warm multi-grammar uncached Shiki (tsx, vue, css, json, shellscript)
    const c3 = await timedRequest(opts.baseUrl, '/trial/03-md-warm-multi-shiki/save', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'note',
        slug: 'webkit-view-transition-startup',
        locale: 'en',
        format: 'markdown',
        source: fixtures.mdMultiSource,
        expectedRevision: fixtures.initialRevision,
      }),
    });
    if (c3.cfRay) rayIds.add(c3.cfRay.split('-')[0]);
    if (!c3.cpuLimitError) {
      assertCondition(c3.status === 200 && c3.json?.ok === true, `Case 03 failed: HTTP ${c3.status}`);
      assertCondition(c3.json.contentRevision === fixtures.initialRevision + 1, 'Case 03 revision did not increment');
    }
    cases.push({ id: '03-md-warm-multi-shiki', phase: 'warm', ...c3 });

    // 4. Warm HTML + Japanese Work outline + SQL-hostile characters + uncached Shiki
    const c4 = await timedRequest(opts.baseUrl, '/trial/04-html-warm-work-ja/save', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'work',
        slug: 'vue-swipe-modal',
        locale: 'ja',
        format: 'html',
        source: fixtures.htmlWorkJaSource,
        expectedRevision: fixtures.initialRevision,
      }),
    });
    if (c4.cfRay) rayIds.add(c4.cfRay.split('-')[0]);
    if (!c4.cpuLimitError) {
      assertCondition(c4.status === 200 && c4.json?.ok === true, `Case 04 failed: HTTP ${c4.status}`);
      assertCondition(
        JSON.stringify(c4.json.beforeIds) === JSON.stringify(['section-ライブデモ', 'section-最小限の-vue-実装例']),
        'Case 04 expected JA work beforeIds'
      );
      htmlWorkJaSucceeded = true;
    }
    cases.push({ id: '04-html-warm-work-ja', phase: 'warm', ...c4 });

    // 5. Revision-guard conflict
    const staleExpectedRevision = mdFirstSucceeded ? fixtures.initialRevision : fixtures.initialRevision + 99;
    const c5 = await timedRequest(opts.baseUrl, '/trial/05-revision-conflict/save', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        type: 'note',
        slug: 'banner-reload-flash',
        locale: 'en',
        format: 'markdown',
        source: fixtures.mdFirstSource,
        expectedRevision: staleExpectedRevision,
      }),
    });
    if (c5.cfRay) rayIds.add(c5.cfRay.split('-')[0]);
    assertCondition(c5.status === 409 && c5.json?.ok === false, `Case 05 expected 409, got ${c5.status}`);
    cases.push({ id: '05-revision-conflict', phase: 'warm', ...c5 });

    // 6. Auth fail closed
    const c6a = await timedRequest(opts.baseUrl, '/trial/06-auth-missing/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'note', slug: 'banner-reload-flash', format: 'markdown', source: 'x' }),
    });
    assertCondition(c6a.status === 401, `Case 06a expected 401, got ${c6a.status}`);
    cases.push({ id: '06-auth-missing', phase: 'warm', ...c6a });

    const c6b = await timedRequest(opts.baseUrl, '/trial/06-auth-wrong/save', {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-token-value-1234', 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'note', slug: 'banner-reload-flash', format: 'markdown', source: 'x' }),
    });
    assertCondition(c6b.status === 401, `Case 06b expected 401, got ${c6b.status}`);
    cases.push({ id: '06-auth-wrong', phase: 'warm', ...c6b });

    const c6c = await timedRequest(
      opts.baseUrl,
      '/trial/06-auth-read/read?type=note&slug=banner-reload-flash&locale=en',
      { method: 'GET' }
    );
    assertCondition(c6c.status === 401, `Case 06c expected 401, got ${c6c.status}`);
    cases.push({ id: '06-auth-read', phase: 'warm', ...c6c });

    // 7. D1 roundtrip assertions
    if (mdFirstSucceeded) {
      const c7a = await timedRequest(
        opts.baseUrl,
        '/trial/07-roundtrip-note-en/read?type=note&slug=banner-reload-flash&locale=en',
        { method: 'GET', headers: { Authorization: `Bearer ${token}` } }
      );
      if (c7a.cfRay) rayIds.add(c7a.cfRay.split('-')[0]);
      assertCondition(c7a.status === 200 && c7a.json?.ok === true, `Case 07a failed: HTTP ${c7a.status}`);
      assertCondition(c7a.json.raw.bodySource === fixtures.mdFirstSource, 'Case 07a bodySource mismatch');
      assertCondition(c7a.json.raw.bodyFormat === 'markdown', 'Case 07a bodyFormat mismatch');
      const renderedHtml = c7a.json.raw.bodyRenderedHtml ?? '';
      assertCondition(
        !/<script|onerror=|javascript:/i.test(renderedHtml),
        'Case 07a rendered HTML failed XSS check'
      );
      assertCondition(
        renderedHtml.includes('id="section-trial-markdown-heading"') &&
          renderedHtml.includes('id="section-inline-html-subheading"'),
        'Case 07a missing expected outline heading IDs'
      );
      assertCondition(
        renderedHtml.includes('data-lang="typescript"') &&
          stripHtmlTagsAndEntities(renderedHtml).includes(fixtures.mdFirstSnippet),
        'Case 07a missing uncached Shiki TS output or plaintext fidelity'
      );
      assertCondition(
        c7a.json.detail?.safeBodyHtml === renderedHtml,
        'Case 07a detail readback did not match stored pre-rendered HTML'
      );
      cases.push({ id: '07-roundtrip-note-en', phase: 'warm', ...c7a });
    }

    if (htmlWorkJaSucceeded) {
      const c7b = await timedRequest(
        opts.baseUrl,
        '/trial/07-roundtrip-work-ja/read?type=work&slug=vue-swipe-modal&locale=ja',
        { method: 'GET', headers: { Authorization: `Bearer ${token}` } }
      );
      if (c7b.cfRay) rayIds.add(c7b.cfRay.split('-')[0]);
      assertCondition(c7b.status === 200 && c7b.json?.ok === true, `Case 07b failed: HTTP ${c7b.status}`);
      assertCondition(c7b.json.raw.bodySource === fixtures.htmlWorkJaSource, 'Case 07b bodySource mismatch');
      const renderedHtml = c7b.json.raw.bodyRenderedHtml ?? '';
      assertCondition(!/<script/i.test(renderedHtml), 'Case 07b rendered HTML contains script tag');
      assertCondition(
        renderedHtml.includes('id="section-実装メモ"') &&
          renderedHtml.includes('data-lang="typescript"') &&
          stripHtmlTagsAndEntities(renderedHtml).includes(fixtures.htmlWorkSnippet),
        'Case 07b missing Japanese outline ID or uncached Shiki output'
      );
      assertCondition(
        JSON.stringify(c7b.json.detail?.beforeIds) ===
          JSON.stringify(['section-ライブデモ', 'section-最小限の-vue-実装例']),
        'Case 07b work outline beforeIds mismatch'
      );
      cases.push({ id: '07-roundtrip-work-ja', phase: 'warm', ...c7b });
    }
  } finally {
    // Allow brief window for tail buffer flush before closing tail process.
    if (tailHandle) {
      await sleep(1500);
    }
  }

  const endMs = Date.now();
  const tailSummary = tailHandle
    ? await tailHandle.stop()
    : { available: false, reason: 'skipped', events: [] };

  const sentPaths = new Set(cases.map((c) => c.path));
  const observabilitySummary = opts.skipTelemetry
    ? { available: false, reason: 'skipped', events: [] }
    : await queryObservabilityTelemetry({
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? '',
        apiToken: process.env.CLOUDFLARE_API_TOKEN ?? '',
        workerName: opts.workerName,
        startMs,
        endMs,
        allowedPaths: sentPaths,
        rayIds,
        waitMs: opts.telemetryWaitMs,
        pollMs: opts.telemetryPollMs,
      });

  const graphqlSummary = opts.skipTelemetry
    ? { available: false, reason: 'skipped' }
    : await queryGraphqlCpu({
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? '',
        apiToken: process.env.CLOUDFLARE_API_TOKEN ?? '',
        workerName: opts.workerName,
        startMs,
        endMs,
      });

  const obsByPath = new Map();
  for (const evt of observabilitySummary.events ?? []) {
    if (evt.path) obsByPath.set(evt.path, evt);
  }
  const tailByPath = new Map();
  for (const evt of tailSummary.events ?? []) {
    if (evt.path) tailByPath.set(evt.path, evt);
  }

  const enrichedCases = cases.map((item) => {
    const obs = obsByPath.get(item.path);
    const tail = tailByPath.get(item.path);
    const telemetryOutcome = obs?.outcome ?? tail?.outcome ?? null;
    const cpuLimitError = item.cpuLimitError || telemetryOutcome === 'exceededCpu';
    return {
      id: item.id,
      path: item.path,
      phase: item.phase,
      status: item.status,
      httpDurationMs: item.httpDurationMs,
      workerWallMs: item.json?.workerWallMs ?? null,
      telemetryCpuTimeMs: obs?.cpuTimeMs ?? null,
      telemetryWallTimeMs: obs?.wallTimeMs ?? null,
      telemetryOutcome,
      cpuLimitError,
      cfRay: item.cfRay,
    };
  });

  const report = {
    ok: true,
    workerName: opts.workerName,
    dbName: opts.dbName,
    cpuLimitErrorCount: enrichedCases.filter((c) => c.cpuLimitError).length,
    cases: enrichedCases,
    telemetry: {
      observability: {
        available: observabilitySummary.available,
        httpStatus: observabilitySummary.httpStatus ?? null,
        reason: observabilitySummary.reason,
        matchedCount: observabilitySummary.events?.length ?? 0,
      },
      graphql: graphqlSummary,
      tail: {
        available: tailSummary.available,
        reason: tailSummary.reason,
        matchedCount: tailSummary.events?.length ?? 0,
      },
    },
  };

  if (opts.summaryOut) {
    writeFileSync(resolve(opts.summaryOut), JSON.stringify(report, null, 2), 'utf8');
  }

  const markdown = formatMarkdownSummary(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, markdown, { flag: 'a', encoding: 'utf8' });
  }

  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
