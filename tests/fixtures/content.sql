-- Synthetic editorial records used only by local and automated tests.
-- Apply after migrations/0012_admin_media.sql; production D1 never loads this file.

INSERT INTO works (
  slug, kind, title, discipline, year, thumbnail_path, thumbnail_alt,
  summary, body_html, title_ja, discipline_ja, summary_ja, body_html_ja,
  sort_order, published, published_ja
) VALUES
  ('fixture-work-portfolio', 'selected', 'Fixture portfolio work', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用の制作実績', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 0, 1, 1),
  ('fixture-work-alpha', 'selected', 'Fixture selected work A', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用の制作実績 A', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 1, 1, 1),
  ('rlse-ts', 'selected', 'Fixture selected work B', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用の制作実績 B', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 2, 1, 1),
  ('auto-story-generator', 'selected', 'Fixture selected work C', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用の制作実績 C', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 3, 1, 1),
  ('vue-swipe-modal', 'selected', 'Fixture demo work', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用デモ実績', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 4, 1, 1),
  ('fixture-archive-alpha', 'archive', 'Fixture archive work A', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用アーカイブ A', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 1, 1, 1),
  ('fixture-archive-beta', 'archive', 'Fixture archive work B', 'Fixture discipline', '2000', '/background.webp', 'Synthetic fixture artwork', 'Synthetic summary for local rendering tests.', '<p>Synthetic fixture copy for local tests.</p>', 'テスト用アーカイブ B', 'テスト用分野', 'ローカルテスト用の説明です。', '<p>ローカルテスト用の本文です。</p>', 2, 1, 1);

INSERT INTO notes (
  slug, published_date, date_label, title, summary, body_html, thumbnail_path,
  date_label_ja, title_ja, summary_ja, body_html_ja,
  sort_order, published, published_ja
) VALUES
  ('fixture-note-alpha', '2026-01-02', 'Jan 02, 2026', 'Fixture note alpha', 'Synthetic note summary for local tests.', '<h2>Synthetic section A</h2><p>Synthetic note body for local tests.</p><h2>Synthetic section B</h2><p>Additional synthetic fixture text.</p>', '/background.webp', '2026年1月2日', 'テスト用ノート A', 'ローカル環境で一覧と詳細の表示を確認するための合成テスト用要約です。', '<h2>テスト用セクション A</h2><p>ローカルテスト用の本文です。</p><h2>テスト用セクション B</h2><p>追加の合成テスト用本文です。</p>', 1, 1, 1),
  ('fixture-note-beta', '2026-01-01', 'Jan 01, 2026', 'Fixture note beta', 'Synthetic note summary for local tests.', '<p>Synthetic note body for local tests.</p>', '/background.webp', '2026年1月1日', 'テスト用ノート B', 'ローカル環境で一覧と詳細の表示を確認するための合成テスト用要約です。', '<p>ローカルテスト用の本文です。</p>', 2, 1, 1),
  ('fixture-note-gamma', '2025-12-31', 'Dec 31, 2025', 'Fixture note gamma', 'Synthetic note summary for local tests.', '<p>Synthetic note body for local tests.</p>', '/background.webp', '2025年12月31日', 'テスト用ノート C', 'ローカル環境で一覧と詳細の表示を確認するための合成テスト用要約です。', '<p>ローカルテスト用の本文です。</p>', 3, 1, 1),
  ('fixture-note-delta', '2025-12-30', 'Dec 30, 2025', 'Fixture note delta', 'Synthetic note summary for local tests.', '<p>Synthetic note body for local tests.</p>', '/background.webp', '2025年12月30日', 'テスト用ノート D', 'ローカル環境で一覧と詳細の表示を確認するための合成テスト用要約です。', '<p>ローカルテスト用の本文です。</p>', 4, 1, 1);

INSERT INTO topics (slug, label, label_ja, description, description_ja)
VALUES ('fixture-topic', 'Fixture topic', 'テスト用トピック', 'Synthetic topic description.', 'ローカルテスト用の説明です。');

INSERT INTO note_topics (note_id, topic_slug)
SELECT id, 'fixture-topic' FROM notes;
