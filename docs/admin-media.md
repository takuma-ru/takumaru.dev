# Admin Media API

`src/lib/admin-media.ts` provides the upload and public-read handlers used by the admin media routes. The route layer is responsible for Cloudflare Access authentication and same-origin checks before it calls the upload handler.

## Upload

`POST /api/admin/media` accepts a raw request body with exactly one of these `Content-Type` values: `image/jpeg`, `image/png`, or `image/webp`. SVG and other formats are rejected. Uploads are read as a stream and stopped once they exceed 1 MiB. The handler checks the file signature and image dimensions, requiring dimensions from 1 through 16,384 pixels and no more than 40 million pixels total.

The SHA-256 digest of the uploaded bytes is stored as a lowercase 64-character hexadecimal `admin_media.id`. Inserts use bound values and ignore an existing ID, so identical uploads return the same path without replacing stored bytes. Successful responses are private and non-cacheable:

```json
{
  "ok": true,
  "id": "<lowercase sha256>",
  "thumbnailPath": "/media/<lowercase sha256>",
  "mediaType": "image/webp",
  "width": 640,
  "height": 480,
  "size": 12345
}
```

Migration `0012_admin_media.sql` creates the content-addressed BLOB table and constrains the stored ID, type, dimensions, and maximum byte length.

## Public reads

`GET /media/:id` serves a stored image only while its `/media/<id>` path appears in `thumbnail_path` from `cms_visible_works` or `cms_visible_notes`. The views define current public visibility; hidden or deleted content must not appear in them. A missing media row, an unreferenced row, a malformed ID, an unsupported stored type, or a query failure returns `404`.

Successful responses use the stored image type, include `X-Content-Type-Options: nosniff`, and require revalidation (`Cache-Control: public, max-age=0, must-revalidate`). Error and upload responses use `Cache-Control: private, no-store` or `no-store`.
