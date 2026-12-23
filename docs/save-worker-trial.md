# Save Worker CPU Trial

Isolated experiment to measure real Cloudflare Workers request CPU time when executing the save-time content pipeline (`src/lib/render-content.ts`: Markdown parsing, `sanitize-html`, `detailOutline` + `getWorkOutlineLabels`, and uncached Shiki syntax highlighting) inside a Worker rather than the local Node CLI (`scripts/content-cli.mjs`).

## Isolation & Safety Guarantees

- **Production untouched:** `src/index.tsx`, `wrangler.jsonc`, and `.github/workflows/deploy.yml` are unchanged. The trial Worker lives separately in `src/trial/save-worker.ts` with template config `trial/wrangler.trial.jsonc`.
- **No production bindings:** The trial Worker has no `ASSETS` binding, no custom domain routes, and refuses to start (`503`) unless `TRIAL_MODE === "scratch"` and `TRIAL_DB_NAME` starts with `takumaru-dev-save-trial-` (explicitly rejecting `takumaru-dev-content`).
- **Fail-closed per-run authentication:** Every route (`/health`, `/save`, `/read`, and `/trial/:caseId/...`) requires `Authorization: Bearer <token>` matched in constant time against `TRIAL_SAVE_TOKEN` (minimum 16 characters; `503` if unset/too short, `401` if missing or invalid).
- **Secrets never logged:** The CI workflow generates a fresh random `TRIAL_SAVE_TOKEN` per run, masks it, writes it to `$RUNNER_TEMP/trial-secrets.json` (`0600`), and passes it via `wrangler deploy --secrets-file`. Neither the Worker nor the runner prints tokens or raw log payloads.
- **Free plan only:** Uses only Workers (`workers.dev`), D1, Workers Logs (`observability.logs` with `head_sampling_rate: 1`), GraphQL Analytics, and `wrangler tail`.

## Implemented Endpoints (`src/trial/save-worker.ts`)

- `POST /save` (or `POST /trial/:caseId/save`)
  - Validates `{ type, slug, locale, format, source, expectedRevision?, expectedUpdatedAt?, force? }`.
  - Resolves `beforeLabels` / `afterLabels` via `getWorkOutlineLabels` for `works` (matching `scripts/content-cli.mjs`).
  - Runs real `renderContent(...)` and `buildRenderedBodyMeta(...)`, rejects empty sanitized output (`422`), enforces the 900,000-byte D1 safe row budget (`413`), and performs a revision-guarded atomic `UPDATE ... WHERE id = ? AND content_revision = ? AND updated_at = ? RETURNING ...` (`409` on conflict).
- `GET /read` (or `GET /trial/:caseId/read`)
  - Returns raw D1 columns (`body_source*`, `body_format*`, `body_html*`, `body_rendered_html*`, `body_rendered_meta*`, `content_revision`, `updated_at`) alongside `getWorkDetail` / `getNoteDetail` output for D1 roundtrip verification.
- `GET /health` (or `GET /trial/:caseId/health`)
  - Runs `SELECT 1` against the scratch D1 binding.

## CI Workflow (`.github/workflows/save-worker-trial.yml`)

- **Trigger:** Runs **only** on `push` to branch `experiment/save-worker-cpu` (never on `main`).
- **Per-run throwaway resources:** Verifies absence of the prior trial Worker (`takumaru-dev-save-trial-51230649714-1`) via scoped Cloudflare REST API, creates a unique D1 database (`takumaru-dev-save-trial-db-<run_id>-<attempt>`) and unique Worker (`takumaru-dev-save-trial-<run_id>-<attempt>`), applies `migrations/` plus `trial/seed-scratch-fixture.sql`, deploys with `--secrets-file`, runs `scripts/trial-save-runner.mjs --skip-tail`, and always cleans up both resources (with REST `DELETE /workers/scripts/<name>` + verified 404 absence for the Worker and `wrangler d1 delete` for D1) plus temporary files via `scripts/trial-save-cleanup.mjs` under `if: always()`.
- **Existing secrets used:** `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.

## How CPU & Timings Are Measured (`scripts/trial-save-runner.mjs`)

1. **Client HTTP timings (separated first vs warm):**
   - `01-md-first` hits the freshly deployed cold isolate first with Markdown + inline HTML + XSS probes + an uncached TypeScript Shiki block.
   - `02-md-warm-uncached-ts` repeats a single-grammar uncached TypeScript save on the warm isolate.
   - `03-md-warm-multi-shiki` exercises multi-grammar uncached Shiki (`tsx`, `vue`, `css`, `json`, `shellscript`) on the warm isolate.
   - `04-html-warm-work-ja` exercises HTML + SQL-hostile characters + Japanese `vue-swipe-modal` Work outline + uncached Shiki.
   - `05-revision-conflict`, `06-auth-*`, and `07-roundtrip-*` verify concurrency control, fail-closed auth, safe markup, outlines, and D1 roundtrip parity.
   - Note: Worker-returned `workerWallMs` (`Date.now()`) is wall time across I/O inside `workerd` (where clocks do not advance during pure CPU), **not** Cloudflare billable/limit CPU time.
2. **Actual Cloudflare request CPU:**
   - **Workers Observability REST API** (`POST /accounts/{account_id}/workers/observability/telemetry/query`, `view: "events"`, `head_sampling_rate: 1`), scoped strictly to `$metadata.service == <unique-worker-name>` and matched to the probe `/trial/...` paths or ray IDs. Extracts `$workers.cpuTimeMs` (Cloudflare truncates to integer ms, so `0` means `< 1 ms`), `$workers.wallTimeMs`, `$metadata.outcome`, and status without printing raw logs.
   - **GraphQL Analytics API** (`workersInvocationsAdaptive`), queried as a best-effort supplement for `cpuTimeP50` / `P75` / `P90` / `P99` quantiles.
   - **Wrangler Tail** (`wrangler tail --format json`), parsed in memory only for sanitized per-path `outcome` (`ok`, `exceededCpu`, `exception`).
   - **CPU-limit errors (`1102` / `exceededCpu`)** are detected from both HTTP responses and telemetry/tail outcomes and reported in the summary table without hiding HTTP timings.
   - If `CLOUDFLARE_API_TOKEN` lacks telemetry or analytics read permissions, the runner reports `unavailable (permission_denied_or_unauthorized)` gracefully while keeping HTTP timings and functional assertions.

## Local Verification

```sh
pnpm run typecheck
pnpm run build
pnpm run test
pnpm run trial:dry-run
```
