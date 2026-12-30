-- FR-M3-04 Analytics Dashboard & Report Export (Naved Abrar Nibir, 22201025)
-- Saved report configurations: a named set of analytics filters a provider or admin
-- can reload, edit or delete, and regenerate as a dashboard / CSV / PDF later.
-- filters = { program_ids: [int], districts: [text], from: 'YYYY-MM-DD', to: 'YYYY-MM-DD',
--             granularity: 'week' | 'month' }  (validated by the API, see modules/analytics)



-- ============================================================================
-- SAVED REPORTS
-- ============================================================================
CREATE TABLE report_configs (
  id          BIGSERIAL PRIMARY KEY,
  owner_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  filters     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);



-- ============================================================================
-- UNIQUE NAME PER OWNER
-- ============================================================================
-- One name per owner (case-insensitive), so "Q1 report" can't be saved twice.
CREATE UNIQUE INDEX report_configs_owner_name ON report_configs (owner_id, lower(btrim(name)));


-- Index: makes searching by these columns faster.
CREATE INDEX report_configs_owner ON report_configs (owner_id, updated_at DESC);



-- ============================================================================
-- INDEXES FOR THE ANALYTICS QUERIES
-- ============================================================================
-- Analytics reads applications by submission / decision time and payouts by paid_at.
CREATE INDEX IF NOT EXISTS idx_applications_submitted_at ON applications (submitted_at);
CREATE INDEX IF NOT EXISTS idx_application_events_to_status ON application_events (to_status, created_at);
CREATE INDEX IF NOT EXISTS idx_disbursements_paid_at ON disbursements (paid_at) WHERE NOT voided;
