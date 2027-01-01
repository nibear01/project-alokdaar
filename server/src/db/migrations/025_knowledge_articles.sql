-- ============================================================================
-- HELP ARTICLES
-- CODE SEGMENT 342 - a simple content table (title, body, published, who created it).
-- ============================================================================
-- 025_knowledge_articles.sql — help articles admins write from the dashboard.
-- The assistant merges these with the OKF markdown bundle in server/knowledge,
-- so new knowledge no longer needs a code change and a deploy.
CREATE TABLE IF NOT EXISTS knowledge_articles (
  id          BIGSERIAL PRIMARY KEY,
  lang        TEXT NOT NULL CHECK (lang IN ('en', 'bn')),
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tags        TEXT[] NOT NULL DEFAULT '{}',
  audience    TEXT[] NOT NULL DEFAULT '{}',
  body        TEXT NOT NULL,
  published   BOOLEAN NOT NULL DEFAULT TRUE,
  created_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
