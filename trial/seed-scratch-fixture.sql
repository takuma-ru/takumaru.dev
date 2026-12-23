-- Minimal scratch fixture applied only to disposable CI/local trial D1 databases.
-- Guarantees the trial target slugs exist with published=1, published_ja=1, and content_revision=1
-- regardless of conditional migration baseline checks.

INSERT OR IGNORE INTO works (
  slug, kind, title, discipline, year, thumbnail_path, body_html,
  title_ja, discipline_ja, body_html_ja, sort_order, published, published_ja, content_revision
) VALUES (
  'vue-swipe-modal',
  'selected',
  'vue-swipe-modal',
  'Vue component',
  '2021',
  '/thumbnails/vue-swipe-modal.webp',
  '<p>Scratch fixture for vue-swipe-modal.</p>',
  'vue-swipe-modal',
  'Vue コンポーネント',
  '<p>vue-swipe-modal の検証用フィクスチャ。</p>',
  4,
  1,
  1,
  1
);

UPDATE works
SET published = 1, published_ja = 1
WHERE slug = 'vue-swipe-modal';

INSERT OR IGNORE INTO notes (
  slug, published_date, date_label, title, body_html,
  date_label_ja, title_ja, body_html_ja, sort_order, published, published_ja, content_revision
) VALUES
  (
    'banner-reload-flash',
    '2026-12-22',
    'Dec 22, 2026',
    'Deleting 23 lines to stop a banner flashing on reload',
    '<p>Scratch fixture for banner-reload-flash (563 px).</p>',
    '2026年12月22日',
    'バナーのちらつきを直すために23行削った',
    '<p>banner-reload-flash の検証用フィクスチャ。</p>',
    1,
    1,
    1,
    1
  ),
  (
    'font-transfer-unicode-range',
    '2026-12-22',
    'Dec 22, 2026',
    'Adding a Japanese font cut the transfer by about 800 KB',
    '<p>Scratch fixture for font-transfer-unicode-range.</p>',
    '2026年12月22日',
    '日本語フォントを追加して転送量が約800KB減った理由',
    '<p>font-transfer-unicode-range の検証用フィクスチャ。</p>',
    2,
    1,
    1,
    1
  ),
  (
    'webkit-view-transition-startup',
    '2026-12-22',
    'Dec 22, 2026',
    'Two ways a shared element transition can fail in WebKit',
    '<p>Scratch fixture for webkit-view-transition-startup.</p>',
    '2026年12月22日',
    'WebKit で View Transitions が動かなかった2つの理由',
    '<p>webkit-view-transition-startup の検証用フィクスチャ。</p>',
    3,
    1,
    1,
    1
  );

UPDATE notes
SET published = 1, published_ja = 1
WHERE slug IN ('banner-reload-flash', 'font-transfer-unicode-range', 'webkit-view-transition-startup');
