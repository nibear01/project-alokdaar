-- 018_profile_change_requests.sql — students ask, an admin approves (My profile)
-- Name, phone and the eligibility fields (district, upazila, education level,
-- institution) decide which scholarships a student qualifies for, so once set
-- they only change after an admin approves. A field that is still empty can be
-- filled directly (first-time setup), which is handled in the API, not here.



-- ============================================================================
-- CHANGE REQUESTS
-- CODE SEGMENT 337 - a request + approval table: status, reviewer_id, review_note, decided_at.
-- ============================================================================
CREATE TABLE IF NOT EXISTS profile_change_requests (
  id           BIGSERIAL PRIMARY KEY,
  student_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  changes      JSONB  NOT NULL,          -- { field: new value } — only fields that differ
  previous     JSONB  NOT NULL,          -- { field: value at request time } for the reviewer
  reason       TEXT,
  status       TEXT   NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewer_id  BIGINT REFERENCES users(id),
  review_note  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at   TIMESTAMPTZ
);



-- ============================================================================
-- ONLY ONE OPEN REQUEST PER STUDENT
-- ============================================================================
-- At most one open request per student.
CREATE UNIQUE INDEX IF NOT EXISTS profile_change_requests_one_pending
  ON profile_change_requests (student_id) WHERE status = 'pending';


-- Index: makes searching by these columns faster.
CREATE INDEX IF NOT EXISTS profile_change_requests_status
  ON profile_change_requests (status, created_at);
