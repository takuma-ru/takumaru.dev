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

-- Historical topic labels and note mappings are editorial content and are not
-- copied into fresh local databases.
