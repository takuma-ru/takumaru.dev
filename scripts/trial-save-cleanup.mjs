#!/usr/bin/env node

import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wranglerBin = resolve(rootDir, 'node_modules/wrangler/bin/wrangler.js');

const PRODUCTION_WORKER_NAME = 'takumaru-dev';
const PRODUCTION_DB_NAME = 'takumaru-dev-content';
const PRODUCTION_DB_ID = 'c5ec1d7e-225d-409d-82d3-2767c4f15f39';
const WORKER_PREFIX = 'takumaru-dev-save-trial-';
const DB_PREFIX = 'takumaru-dev-save-trial-db-';

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

export function scrubErrorText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/(CLOUDFLARE_API_TOKEN|TRIAL_SAVE_TOKEN)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNotFoundOutput(text) {
  return /not\s*found|10007|7404|does\s+not\s+exist|couldn't\s+find|no\s+such/i.test(text);
}

export function assertSafeTrialResourceNames({ workerName, dbName }) {
  if (workerName) {
    if (workerName === PRODUCTION_WORKER_NAME || !workerName.startsWith(WORKER_PREFIX)) {
      throw new Error(`Refusing cleanup of non-trial Worker name: ${workerName}`);
    }
  }
  if (dbName) {
    if (
      dbName === PRODUCTION_DB_NAME ||
      dbName === PRODUCTION_DB_ID ||
      !dbName.startsWith(DB_PREFIX)
    ) {
      throw new Error(`Refusing cleanup of non-trial D1 database: ${dbName}`);
    }
  }
}

function summarizeApiErrors(parsed) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.errors)) {
    return '';
  }
  return parsed.errors
    .slice(0, 3)
    .map((e) => `${e?.code ?? 'err'}:${scrubErrorText(String(e?.message ?? '')).slice(0, 120)}`)
    .join(', ');
}

function isWorkerNotFoundApiResponse(status, parsed) {
  if (status === 404) return true;
  if (Array.isArray(parsed?.errors)) {
    return parsed.errors.some((e) => e?.code === 10007 || isNotFoundOutput(String(e?.message ?? '')));
  }
  return false;
}

export async function deleteAndVerifyWorkerScript({
  accountId,
  apiToken,
  workerName,
  apiBaseUrl = 'https://api.cloudflare.com/client/v4',
  verifyAttempts = 3,
  verifyDelayMs = 1000,
}) {
  if (!accountId || !apiToken) {
    return {
      ok: false,
      alreadyAbsent: false,
      verifiedAbsent: false,
      detail: 'Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN for REST worker delete.',
    };
  }

  const scriptUrl = `${apiBaseUrl.replace(/\/+$/, '')}/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}`;
  const headers = { Authorization: `Bearer ${apiToken}` };

  let alreadyAbsent = false;
  try {
    const delRes = await fetch(`${scriptUrl}?force=true`, {
      method: 'DELETE',
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    let delJson = null;
    try {
      delJson = await delRes.json();
    } catch {
      delJson = null;
    }

    if (isWorkerNotFoundApiResponse(delRes.status, delJson)) {
      alreadyAbsent = true;
    } else if (!delRes.ok || (delJson && delJson.success === false)) {
      const errSummary = summarizeApiErrors(delJson) || `HTTP ${delRes.status}`;
      return {
        ok: false,
        alreadyAbsent: false,
        verifiedAbsent: false,
        detail: `REST DELETE worker failed (${delRes.status}): ${scrubErrorText(errSummary)}`,
      };
    }
  } catch (error) {
    return {
      ok: false,
      alreadyAbsent: false,
      verifiedAbsent: false,
      detail: `REST DELETE worker error: ${scrubErrorText(error instanceof Error ? error.message : String(error))}`,
    };
  }

  for (let attempt = 1; attempt <= verifyAttempts; attempt += 1) {
    try {
      const getRes = await fetch(scriptUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(10_000),
      });
      const contentType = getRes.headers.get('content-type') ?? '';
      let getJson = null;
      if (contentType.includes('application/json')) {
        try {
          getJson = await getRes.json();
        } catch {
          getJson = null;
        }
      } else {
        await getRes.arrayBuffer();
      }

      if (isWorkerNotFoundApiResponse(getRes.status, getJson)) {
        return {
          ok: true,
          alreadyAbsent,
          verifiedAbsent: true,
          detail: alreadyAbsent ? 'already absent (verified 404)' : 'deleted and verified absent (404)',
        };
      }

      if (!getRes.ok) {
        const errSummary = summarizeApiErrors(getJson) || `HTTP ${getRes.status}`;
        return {
          ok: false,
          alreadyAbsent,
          verifiedAbsent: false,
          detail: `REST GET verify failed (${getRes.status}): ${scrubErrorText(errSummary)}`,
        };
      }

      if (attempt < verifyAttempts) {
        await sleep(verifyDelayMs);
      }
    } catch (error) {
      return {
        ok: false,
        alreadyAbsent,
        verifiedAbsent: false,
        detail: `REST GET verify error: ${scrubErrorText(error instanceof Error ? error.message : String(error))}`,
      };
    }
  }

  return {
    ok: false,
    alreadyAbsent,
    verifiedAbsent: false,
    detail: `Worker ${workerName} still present after DELETE and ${verifyAttempts} verification checks.`,
  };
}

async function runWranglerDelete(args) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [wranglerBin, ...args], {
      cwd: rootDir,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ok: true, alreadyAbsent: false, detail: scrubErrorText(stdout || stderr || 'deleted').slice(0, 300) };
  } catch (error) {
    const combined = `${error?.stdout ?? ''}\n${error?.stderr ?? ''}\n${error?.message ?? ''}`;
    if (isNotFoundOutput(combined)) {
      return { ok: true, alreadyAbsent: true, detail: 'already absent' };
    }
    return { ok: false, alreadyAbsent: false, detail: scrubErrorText(combined).slice(0, 300) };
  }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = {
    workerName: process.env.TRIAL_WORKER_NAME ?? '',
    dbName: process.env.TRIAL_DB_NAME ?? '',
    secretsFile: process.env.TRIAL_SECRETS_FILE ?? '',
    configFile: process.env.TRIAL_WRANGLER_CONFIG ?? '',
    apiBaseUrl: process.env.CLOUDFLARE_API_BASE_URL ?? 'https://api.cloudflare.com/client/v4',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--worker-name') opts.workerName = argv[++i] ?? '';
    else if (flag === '--db-name') opts.dbName = argv[++i] ?? '';
    else if (flag === '--secrets-file') opts.secretsFile = argv[++i] ?? '';
    else if (flag === '--config-file') opts.configFile = argv[++i] ?? '';
    else if (flag === '--api-base-url') opts.apiBaseUrl = argv[++i] ?? opts.apiBaseUrl;
    else throw new Error(`Unknown option: ${flag}`);
  }

  assertSafeTrialResourceNames({ workerName: opts.workerName, dbName: opts.dbName });

  const results = {
    worker: null,
    d1: null,
    localTempCleaned: [],
  };

  if (opts.workerName) {
    results.worker = await deleteAndVerifyWorkerScript({
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? '',
      apiToken: process.env.CLOUDFLARE_API_TOKEN ?? '',
      workerName: opts.workerName,
      apiBaseUrl: opts.apiBaseUrl,
    });
  }

  if (opts.dbName) {
    results.d1 = await runWranglerDelete(['d1', 'delete', opts.dbName, '--skip-confirmation']);
  }

  for (const tempPath of [opts.secretsFile, opts.configFile]) {
    if (tempPath) {
      rmSync(tempPath, { force: true });
      results.localTempCleaned.push(tempPath);
    }
  }

  console.log(JSON.stringify(results, null, 2));

  if ((results.worker && !results.worker.ok) || (results.d1 && !results.d1.ok)) {
    throw new Error('Failed to clean up one or more trial Cloudflare resources.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(scrubErrorText(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}
