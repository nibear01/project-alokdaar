-- 016_renewals.sql — FR-M1-03: record edit/delete history + scholarship renewal hold
--
-- 1. record_history: every create / update / delete of an academic or household
--    record is kept (before/after snapshots), so edits and deletes never lose history.
-- 2. renewals: one row per (approved application, semester result). The result is
--    compared with the programme's renewal threshold; below it → status 'on_hold'
--    and the next installment is held until the provider (NGO) decides.
-- 3. installments: hold flags (status enum unchanged so existing code keeps working).



-- ============================================================================
-- HISTORY OF RESULTS AND HOUSEHOLD CHANGES
-- ============================================================================
CREATE TABLE IF NOT EXISTS record_history (
  id           BIGSERIAL PRIMARY KEY,
  student_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_type  TEXT NOT NULL CHECK (record_type IN ('academic', 'household')),
  record_id    BIGINT NOT NULL,
  action       TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  before       JSONB,
  after        JSONB,
  actor_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- Index: makes searching by these columns faster.
CREATE INDEX IF NOT EXISTS idx_record_history_student ON record_history (student_id, created_at DESC);



-- ============================================================================
-- START THE HISTORY FOR ROWS THAT ALREADY EXIST
-- ============================================================================
-- existing records start their history with a 'create' entry
INSERT INTO record_history (student_id, record_type, record_id, action, after, actor_id, created_at)
SELECT student_id, 'academic', id, 'create',
       jsonb_build_object('term', term, 'cgpa', cgpa, 'grade_scale', grade_scale,
                          'attendance_pct', attendance_pct, 'institution', institution),
       student_id, created_at
FROM academic_records;


-- Add starting rows to record_history.
INSERT INTO record_history (student_id, record_type, record_id, action, after, actor_id, created_at)
SELECT student_id, 'household', id, 'create',
       jsonb_build_object('family_size', family_size, 'earners', earners,
                          'monthly_income', monthly_income, 'source', source),
       student_id, created_at
FROM household_records;



-- ============================================================================
-- RENEWALS
-- ============================================================================
CREATE TABLE IF NOT EXISTS renewals (
  id                 BIGSERIAL PRIMARY KEY,
  application_id     BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  academic_record_id BIGINT REFERENCES academic_records(id) ON DELETE SET NULL,
  term               TEXT NOT NULL,
  grade              NUMERIC(3, 2),
  grade_scale        SMALLINT NOT NULL CHECK (grade_scale IN (4, 5)),
  threshold          NUMERIC(3, 2),          -- NULL = programme has no renewal minimum for this scale
  below_threshold    BOOLEAN NOT NULL DEFAULT FALSE,
  status             TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'on_hold', 'renewed', 'terminated')),
  decision_note      TEXT,
  decided_by         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  decided_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (application_id, term)
);


-- Index: makes searching by these columns faster.
CREATE INDEX IF NOT EXISTS idx_renewals_status ON renewals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_renewals_record ON renewals (academic_record_id);



-- ============================================================================
-- HOLD FLAG ON INSTALLMENTS
-- ============================================================================
ALTER TABLE installments
  ADD COLUMN IF NOT EXISTS on_hold         BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS hold_reason     TEXT,
  ADD COLUMN IF NOT EXISTS held_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS hold_renewal_id BIGINT REFERENCES renewals(id) ON DELETE SET NULL;
