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

async function runWranglerDelete(args) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [wranglerBin, ...args], {
      cwd: rootDir,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ok: true, alreadyAbsent: false, detail: (stdout || stderr || 'deleted').trim() };
  } catch (error) {
    const combined = `${error?.stdout ?? ''}\n${error?.stderr ?? ''}\n${error?.message ?? ''}`;
    if (isNotFoundOutput(combined)) {
      return { ok: true, alreadyAbsent: true, detail: 'already absent' };
    }
    return { ok: false, alreadyAbsent: false, detail: combined.trim().slice(0, 400) };
  }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = {
    workerName: process.env.TRIAL_WORKER_NAME ?? '',
    dbName: process.env.TRIAL_DB_NAME ?? '',
    secretsFile: process.env.TRIAL_SECRETS_FILE ?? '',
    configFile: process.env.TRIAL_WRANGLER_CONFIG ?? '',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--worker-name') opts.workerName = argv[++i] ?? '';
    else if (flag === '--db-name') opts.dbName = argv[++i] ?? '';
    else if (flag === '--secrets-file') opts.secretsFile = argv[++i] ?? '';
    else if (flag === '--config-file') opts.configFile = argv[++i] ?? '';
    else throw new Error(`Unknown option: ${flag}`);
  }

  assertSafeTrialResourceNames({ workerName: opts.workerName, dbName: opts.dbName });

  const results = {
    worker: null,
    d1: null,
    localTempCleaned: [],
  };

  if (opts.workerName) {
    results.worker = await runWranglerDelete(['delete', opts.workerName, '--force']);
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
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
