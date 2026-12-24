# Production Admin Save API (`takumaru.dev`)

The main Cloudflare Worker (`src/index.tsx`) exposes same-origin authenticated JSON endpoints under `/api/admin/*` (`src/lib/admin-save.ts`) for reading canonical article source and saving rendered Markdown/HTML updates directly into production D1 (`takumaru-dev-content`, binding `DB`).

Ordinary public routes (`/`, `/works/*`, `/notes/*`, `/ja/*`, `/robots.txt`, `/sitemap.xml`) bypass admin authentication and request validation completely.

## Endpoints

- `GET /api/admin/{notes|works}/:slug?locale=en|ja`
  - Returns the canonical editable `source`, `format` (`"markdown"` or `"html"`), `contentRevision`, and `updatedAt` for an existing localized body.
  - Returns `404` if the row does not exist or the requested locale has no existing localized body/title.
- `PUT /api/admin/{notes|works}/:slug?locale=en|ja`
  - Requires `Content-Type: application/json`, `Origin: https://takumaru.dev`, and a JSON object body:
    ```json
    {
      "source": "## Updated heading\n\nBody text.",
      "format": "markdown",
      "expectedRevision": 1,
      "expectedUpdatedAt": "2026-12-24 00:00:00"
    }
    ```
  - `source` (non-empty string), `format` (`"markdown"` or `"html"`), and `expectedRevision` (positive integer) are mandatory. `expectedUpdatedAt` and matching `locale` are optional; unsupported fields (such as `title`, `title_ja`, `published`, `published_ja`, or `force`) are rejected with `400`.
  - Runs the shared `renderContent` + `getWorkOutlineLabels` pipeline (Markdown/HTML -> `sanitize-html` -> outline IDs -> Shiki highlighting) **before** any D1 write.
  - Rejects empty, whitespace-only, or XSS-stripped empty bodies with `422` so published bodies cannot be blanked accidentally.
  - Bounds request bodies (`512 KiB`) and total D1 row size (`900,000` bytes across all columns) with `413`.
  - Returns `200` with `{ "ok": true, "unchanged": true, ... }` without incrementing `content_revision` when canonical source, format, sanitized HTML, and rendered metadata match the stored row.
  - Performs an atomic compare-and-swap update (`WHERE id = ? AND content_revision = ? AND updated_at = ?`) that increments `content_revision` and updates `updated_at = CURRENT_TIMESTAMP`, never modifying `published`, `published_ja`, `title`, or `title_ja`. Returns `409` on revision/timestamp mismatch or concurrent modification.

## Security & Cloudflare Access

- **Existing Google-only Access policy**: Both `/api/admin/notes/*` and `/api/admin/works/*` path trees are protected at the edge by the existing Google-only Cloudflare Access policy on `takumaru.dev`.
- **Cryptographic JWT verification (`jose`)**: Every `/api/admin/*` request verifies the `Cf-Access-Jwt-Assertion` header against `https://takumaru-dev-pages.cloudflareaccess.com/cdn-cgi/access/certs` (`RS256`/`ES256`, exact `issuer`, exact `ACCESS_AUD` audience, required `exp` and `email` claims, `clockTolerance: 0`), followed by a constant-time lowercase email match against `ACCESS_ALLOWED_EMAIL`.
- **No bypasses**: `Authorization: Bearer ...` headers, cookies without `Cf-Access-Jwt-Assertion`, and dev bypasses are rejected (`401`). Missing or malformed `ACCESS_AUD` / `ACCESS_ALLOWED_EMAIL` / `DB` configuration fails closed with `503` before touching D1.
- **Same-origin & response hardening**: Requests must target `https://takumaru.dev` (`403` otherwise), `PUT` requires `Origin: https://takumaru.dev`, any non-matching `Origin` or cross-site `Sec-Fetch-Site` is rejected (`403`), no CORS headers are emitted, all responses carry `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`, raw exceptions are never leaked, and no admin HTML or trial endpoints exist.

## Browser `fetch` Example

Run from a signed-in browser session on `https://takumaru.dev` (Cloudflare Access attaches `Cf-Access-Jwt-Assertion` automatically on authenticated same-origin requests):

```js
async function editLocalizedArticle({ type, slug, locale, nextSource, nextFormat }) {
  const endpoint = `/api/admin/${type}/${encodeURIComponent(slug)}?locale=${encodeURIComponent(locale)}`;

  const getRes = await fetch(endpoint, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const current = await getRes.json();
  if (!getRes.ok) {
    throw new Error(`GET ${getRes.status}: ${current.error}`);
  }

  const putRes = await fetch(endpoint, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      source: nextSource,
      format: nextFormat ?? current.format,
      expectedRevision: current.contentRevision,
      expectedUpdatedAt: current.updatedAt,
    }),
  });
  const result = await putRes.json();
  if (putRes.status === 409) {
    throw new Error(`Conflict at revision ${result.currentRevision}; re-fetch and retry.`);
  }
  if (!putRes.ok) {
    throw new Error(`PUT ${putRes.status}: ${result.error}`);
  }
  return result;
}

// Example: update Japanese Note body
await editLocalizedArticle({
  type: 'notes',
  slug: 'banner-reload-flash',
  locale: 'ja',
  nextFormat: 'markdown',
  nextSource: '## 更新した見出し\n\n日本語の本文を更新しました。',
});
```

## Deployment Secrets (`.github/workflows/deploy.yml`)

Configure these two GitHub repository secrets separately before running the deploy workflow (never commit real owner emails, tokens, or AUD values into repository files or logs):

- `ACCESS_AUD`: Cloudflare Access Application Audience (AUD) tag for `https://takumaru-dev-pages.cloudflareaccess.com`.
- `ACCESS_ALLOWED_EMAIL`: Single owner Google account email authorized to call `/api/admin/*`.

The workflow validates all required secrets before applying D1 migrations, writes `ACCESS_AUD` and `ACCESS_ALLOWED_EMAIL` into a `0600` temporary JSON file cleaned up on exit, and passes it to `wrangler deploy --secrets-file` so Worker code and secrets deploy atomically without printing secret values.
