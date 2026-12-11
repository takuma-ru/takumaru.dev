-- Corrective migration fixing fabricated note permalinks inside works.body_html and works.body_html_ja.
-- Resolves target note slugs dynamically from the notes table by unambiguous (published_date, title/title_ja)
-- without assuming local and production note slugs are identical, preserving custom work edits and
-- safely handling unpublished or ambiguous note matches.

-- 1. dathra -> 2026-09-30 note ("Where the server hands off to the client")
UPDATE works
SET
  body_html = CASE
    WHEN (
      SELECT n.published
      FROM notes n
      WHERE n.published_date = '2026-09-30'
        AND (
          n.title = 'Where the server hands off to the client'
          OR n.title_ja = 'サーバー描画からクライアント起動への境界設計'
        )
    ) = 1
    THEN REPLACE(
      body_html,
      '/notes/where-the-server-hands-off-to-the-client',
      '/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2026-09-30'
          AND (
            n.title = 'Where the server hands off to the client'
            OR n.title_ja = 'サーバー描画からクライアント起動への境界設計'
          )
      )
    )
    ELSE REPLACE(
      body_html,
      '<li><a href="/notes/where-the-server-hands-off-to-the-client">Note: Where the server hands off to the client</a> (Proposal #260)</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'dathra'
  AND instr(COALESCE(body_html, ''), '/notes/where-the-server-hands-off-to-the-client') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2026-09-30'
      AND (
        n.title = 'Where the server hands off to the client'
        OR n.title_ja = 'サーバー描画からクライアント起動への境界設計'
      )
  ) = 1;

UPDATE works
SET
  body_html_ja = CASE
    WHEN (
      SELECT CASE
        WHEN n.published = 1
          AND n.published_ja = 1
          AND NULLIF(TRIM(COALESCE(n.title_ja, '')), '') IS NOT NULL
          AND NULLIF(TRIM(COALESCE(n.body_html_ja, '')), '') IS NOT NULL
        THEN 1
        ELSE 0
      END
      FROM notes n
      WHERE n.published_date = '2026-09-30'
        AND (
          n.title = 'Where the server hands off to the client'
          OR n.title_ja = 'サーバー描画からクライアント起動への境界設計'
        )
    ) = 1
    THEN REPLACE(
      body_html_ja,
      '/ja/notes/where-the-server-hands-off-to-the-client',
      '/ja/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2026-09-30'
          AND (
            n.title = 'Where the server hands off to the client'
            OR n.title_ja = 'サーバー描画からクライアント起動への境界設計'
          )
      )
    )
    ELSE REPLACE(
      body_html_ja,
      '<li><a href="/ja/notes/where-the-server-hands-off-to-the-client">ノート: サーバー描画からクライアント起動への境界設計</a>（Proposal #260）</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'dathra'
  AND instr(COALESCE(body_html_ja, ''), '/ja/notes/where-the-server-hands-off-to-the-client') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2026-09-30'
      AND (
        n.title = 'Where the server hands off to the client'
        OR n.title_ja = 'サーバー描画からクライアント起動への境界設計'
      )
  ) = 1;

-- 2. rlse-ts -> 2026-05-21 note ("Running release checks in parallel")
UPDATE works
SET
  body_html = CASE
    WHEN (
      SELECT n.published
      FROM notes n
      WHERE n.published_date = '2026-05-21'
        AND (
          n.title = 'Running release checks in parallel'
          OR n.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
        )
    ) = 1
    THEN REPLACE(
      body_html,
      '/notes/running-release-checks-in-parallel',
      '/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2026-05-21'
          AND (
            n.title = 'Running release checks in parallel'
            OR n.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
          )
      )
    )
    ELSE REPLACE(
      body_html,
      '<li><a href="/notes/running-release-checks-in-parallel">Note: Running release checks in parallel</a> (PR #42)</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'rlse-ts'
  AND instr(COALESCE(body_html, ''), '/notes/running-release-checks-in-parallel') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2026-05-21'
      AND (
        n.title = 'Running release checks in parallel'
        OR n.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
      )
  ) = 1;

UPDATE works
SET
  body_html_ja = CASE
    WHEN (
      SELECT CASE
        WHEN n.published = 1
          AND n.published_ja = 1
          AND NULLIF(TRIM(COALESCE(n.title_ja, '')), '') IS NOT NULL
          AND NULLIF(TRIM(COALESCE(n.body_html_ja, '')), '') IS NOT NULL
        THEN 1
        ELSE 0
      END
      FROM notes n
      WHERE n.published_date = '2026-05-21'
        AND (
          n.title = 'Running release checks in parallel'
          OR n.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
        )
    ) = 1
    THEN REPLACE(
      body_html_ja,
      '/ja/notes/running-release-checks-in-parallel',
      '/ja/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2026-05-21'
          AND (
            n.title = 'Running release checks in parallel'
            OR n.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
          )
      )
    )
    ELSE REPLACE(
      body_html_ja,
      '<li><a href="/ja/notes/running-release-checks-in-parallel">ノート: rlse.ts でリリース前チェックを並列実行する</a>（PR #42）</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'rlse-ts'
  AND instr(COALESCE(body_html_ja, ''), '/ja/notes/running-release-checks-in-parallel') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2026-05-21'
      AND (
        n.title = 'Running release checks in parallel'
        OR n.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
      )
  ) = 1;

-- 3. auto-story-generator -> 2024-04-14 note ("Finding Storybook components on Windows")
UPDATE works
SET
  body_html = CASE
    WHEN (
      SELECT n.published
      FROM notes n
      WHERE n.published_date = '2024-04-14'
        AND (
          n.title = 'Finding Storybook components on Windows'
          OR n.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
        )
    ) = 1
    THEN REPLACE(
      body_html,
      '/notes/finding-storybook-components-on-windows',
      '/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2024-04-14'
          AND (
            n.title = 'Finding Storybook components on Windows'
            OR n.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
          )
      )
    )
    ELSE REPLACE(
      body_html,
      '<li><a href="/notes/finding-storybook-components-on-windows">Note: Finding Storybook components on Windows</a> (PR #76)</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'auto-story-generator'
  AND instr(COALESCE(body_html, ''), '/notes/finding-storybook-components-on-windows') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2024-04-14'
      AND (
        n.title = 'Finding Storybook components on Windows'
        OR n.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
      )
  ) = 1;

UPDATE works
SET
  body_html_ja = CASE
    WHEN (
      SELECT CASE
        WHEN n.published = 1
          AND n.published_ja = 1
          AND NULLIF(TRIM(COALESCE(n.title_ja, '')), '') IS NOT NULL
          AND NULLIF(TRIM(COALESCE(n.body_html_ja, '')), '') IS NOT NULL
        THEN 1
        ELSE 0
      END
      FROM notes n
      WHERE n.published_date = '2024-04-14'
        AND (
          n.title = 'Finding Storybook components on Windows'
          OR n.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
        )
    ) = 1
    THEN REPLACE(
      body_html_ja,
      '/ja/notes/finding-storybook-components-on-windows',
      '/ja/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2024-04-14'
          AND (
            n.title = 'Finding Storybook components on Windows'
            OR n.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
          )
      )
    )
    ELSE REPLACE(
      body_html_ja,
      '<li><a href="/ja/notes/finding-storybook-components-on-windows">ノート: Windows 環境で Storybook 用コンポーネントを正しく検出する</a>（PR #76）</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'auto-story-generator'
  AND instr(COALESCE(body_html_ja, ''), '/ja/notes/finding-storybook-components-on-windows') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2024-04-14'
      AND (
        n.title = 'Finding Storybook components on Windows'
        OR n.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
      )
  ) = 1;

-- 4. vue-swipe-modal -> 2024-05-09 note ("Keeping a Vue modal in sync with Escape")
UPDATE works
SET
  body_html = CASE
    WHEN (
      SELECT n.published
      FROM notes n
      WHERE n.published_date = '2024-05-09'
        AND (
          n.title = 'Keeping a Vue modal in sync with Escape'
          OR n.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
        )
    ) = 1
    THEN REPLACE(
      body_html,
      '/notes/keeping-a-vue-modal-in-sync-with-escape',
      '/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2024-05-09'
          AND (
            n.title = 'Keeping a Vue modal in sync with Escape'
            OR n.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
          )
      )
    )
    ELSE REPLACE(
      body_html,
      '<li><a href="/notes/keeping-a-vue-modal-in-sync-with-escape">Note: Keeping a Vue modal in sync with Escape</a> (PR #107)</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'vue-swipe-modal'
  AND instr(COALESCE(body_html, ''), '/notes/keeping-a-vue-modal-in-sync-with-escape') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2024-05-09'
      AND (
        n.title = 'Keeping a Vue modal in sync with Escape'
        OR n.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
      )
  ) = 1;

UPDATE works
SET
  body_html_ja = CASE
    WHEN (
      SELECT CASE
        WHEN n.published = 1
          AND n.published_ja = 1
          AND NULLIF(TRIM(COALESCE(n.title_ja, '')), '') IS NOT NULL
          AND NULLIF(TRIM(COALESCE(n.body_html_ja, '')), '') IS NOT NULL
        THEN 1
        ELSE 0
      END
      FROM notes n
      WHERE n.published_date = '2024-05-09'
        AND (
          n.title = 'Keeping a Vue modal in sync with Escape'
          OR n.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
        )
    ) = 1
    THEN REPLACE(
      body_html_ja,
      '/ja/notes/keeping-a-vue-modal-in-sync-with-escape',
      '/ja/notes/' || (
        SELECT n.slug
        FROM notes n
        WHERE n.published_date = '2024-05-09'
          AND (
            n.title = 'Keeping a Vue modal in sync with Escape'
            OR n.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
          )
      )
    )
    ELSE REPLACE(
      body_html_ja,
      '<li><a href="/ja/notes/keeping-a-vue-modal-in-sync-with-escape">ノート: Vue モーダルで Escape キーと v-model を同期する</a>（PR #107）</li>',
      ''
    )
  END,
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'vue-swipe-modal'
  AND instr(COALESCE(body_html_ja, ''), '/ja/notes/keeping-a-vue-modal-in-sync-with-escape') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.published_date = '2024-05-09'
      AND (
        n.title = 'Keeping a Vue modal in sync with Escape'
        OR n.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
      )
  ) = 1;
