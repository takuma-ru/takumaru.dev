CREATE TABLE topics (
  slug TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  label_ja TEXT NOT NULL,
  description TEXT NOT NULL,
  description_ja TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1))
);

CREATE TABLE note_topics (
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  topic_slug TEXT NOT NULL REFERENCES topics(slug) ON DELETE CASCADE,
  PRIMARY KEY (note_id, topic_slug)
);
CREATE INDEX idx_note_topics_topic ON note_topics(topic_slug, note_id);

INSERT INTO topics (slug, label, label_ja, description, description_ja) VALUES
  ('client-side-development', 'Client-side development', 'クライアント側の実装',
   'How client code takes over after server rendering, handles native dialog events, and animates navigation between pages.',
   'サーバー描画後のクライアント処理、ダイアログのイベント処理、ページ遷移のアニメーションを扱います。'),
  ('ui-animation', 'UI animation', 'UI アニメーション',
   'Implementation notes on animating accordion panels in React and keeping thumbnails in motion across page loads on Android.',
   'React のアコーディオンを開閉する方法と、Android でページをまたいでサムネイルを動かす方法を紹介します。'),
  ('developer-tools', 'Developer tools', '開発ツール',
   'Notes on automating release checks and finding component files across platforms when generating Storybook stories.',
   'リリース前のチェックを並列実行する方法と、Storybook 用のファイル生成で Windows のパスを扱う方法を紹介します。');

-- Both the original production slugs and the clean-install seed slugs are in use.
WITH assignments(slug, topic) AS (VALUES
  ('android-chrome-thumbnail-view-transitions', 'ui-animation'),
  ('android-chrome-thumbnail-view-transitions', 'client-side-development'),
  ('animating-a-react-accordion', 'ui-animation'),
  ('four-ways-to-animate-a-react-accordion', 'ui-animation'),
  ('vue-dialog-cancel', 'client-side-development'),
  ('keeping-a-vue-modal-in-sync-with-escape', 'client-side-development'),
  ('dathra-server-client-boundary', 'client-side-development'),
  ('where-the-server-hands-off-to-the-client', 'client-side-development'),
  ('rlse-parallel-steps', 'developer-tools'),
  ('running-release-checks-in-parallel', 'developer-tools'),
  ('storybook-windows-paths', 'developer-tools'),
  ('finding-storybook-components-on-windows', 'developer-tools')
)
INSERT INTO note_topics (note_id, topic_slug)
SELECT n.id, a.topic FROM assignments a JOIN notes n ON n.slug = a.slug;
