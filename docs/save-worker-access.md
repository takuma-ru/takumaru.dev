# Staging Save Worker with Cloudflare Access (Google OAuth Only)

This setup tests Cloudflare Access authentication in front of the staging save Worker (`src/trial/save-worker.ts`) against scratch D1 only. Production source (`src/index.tsx`, `wrangler.jsonc`, `takumaru-dev-content`) is untouched and never bound.

## 1. Preflight Permission Probe

- Workflow: [save-access-check.yml](../.github/workflows/save-access-check.yml)
- Trigger: `push` to `experiment/save-access-check` only.
- Uses existing repository secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` with strictly read-only `GET` requests.
- Reports only HTTP status codes, `success` booleans, and existence booleans (`team_present`, `otp_enabled`, `google_idp_enabled`, `google_workspace_idp_enabled`, `google_any_idp_enabled`, `takumaru_dev_zone_present`, and `admin.takumaru.dev` collision booleans across Access apps, Worker domains, and zone DNS). No identifiers, emails, secrets, or raw API payloads are printed.

## 2. Cloudflare Access Application Policy Requirements

When configuring the staging Access application for the custom domain (for example, `admin.takumaru.dev` once preflight confirms no collision):

- **Login method (`allowed_idps`)**: Restrict `allowed_idps` explicitly to the single configured **Google** (`type: "google"`) or **Google Workspace** (`type: "google-apps"`) Identity Provider ID.
- **No OTP or other login fallback**: Do **not** enable One-Time PIN (`onetimepin`) or any other identity provider in `allowed_idps`. Disable auto-redirect only if not desired, or set `allowed_idps` strictly to the single Google IdP ID so no fallback login button appears.
- **Single exact email allowlist**: Configure a single **Allow** policy matching only the exact owner email address (`email: { email: "<owner-email-from-secret>" }`), stored privately in Cloudflare Access / secret storage and never hardcoded or committed in repository files.
- **Exposure lockdown**: Keep `"workers_dev": false` and `"preview_urls": false` in [wrangler.trial.jsonc](../trial/wrangler.trial.jsonc) so requests cannot bypass the Access-protected custom domain via `*.workers.dev` or preview URLs.

## 3. Staging Worker Verification (`src/trial/save-worker.ts`)

Every route (`/health`, `/save`, `/read`, and `/trial/:caseId/...`) enforces fail-closed authentication and scratch isolation before accessing D1:

- **No Bearer fallback**: Only the `Cf-Access-Jwt-Assertion` request header is accepted (`Authorization: Bearer ...`, cookies, and query tokens are ignored and rejected).
- **Required configuration (fail closed `503`)**:
  - `ACCESS_TEAM_DOMAIN`: Exact HTTPS origin (`https://<team>.cloudflareaccess.com`, no path/query/hash/userinfo).
  - `ACCESS_AUD`: Non-empty Cloudflare Access Application Audience (AUD) tag.
  - `ACCESS_ALLOWED_EMAIL`: Single owner email address provided as a private Worker secret (comma/semicolon/multi-address strings are rejected).
  - `TRIAL_MODE === "scratch"` and `TRIAL_DB_NAME` starting with `takumaru-dev-save-trial-` (never `takumaru-dev-content`).
- **Cryptographic JWT verification via `jose`**:
  - Fetches and caches keys from `${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs` via `createRemoteJWKSet`.
  - Verifies signature with `jwtVerify` pinned to asymmetric algorithms (`RS256`, `ES256`), exact `issuer`, exact `audience`, zero `clockTolerance`, and required `exp` and `email` claims.
  - Compares the normalized `email` claim against `ACCESS_ALLOWED_EMAIL` in constant time (`401` on missing/invalid/expired JWT, `403` on valid JWT with a non-matching email, `503` if configuration or JWKS fetch is unavailable).
- **Privacy**: No email address, secret, or raw JWT claim is hardcoded in source/config or emitted in responses or logs.
