-- 024_bugfix_constraints.sql — auth session grace window & expiry (#5, #108),
-- allow re-applying after withdrawal (#25), and fix programs seat trigger + checks (#119).



-- ============================================================================
-- LOGIN SESSIONS: OLD TOKEN AND EXPIRY TIME
-- ============================================================================
-- #5 & #108: Track previous refresh token hash + rotation timestamp for multi-tab
-- grace window, and store explicit session expiry so expired sessions drop out.
ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS prev_refresh_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;


-- Correct the rows that are already in auth_sessions.
UPDATE auth_sessions
  SET expires_at = created_at + interval '7 days'
  WHERE expires_at IS NULL;


-- Change the existing table auth_sessions.
ALTER TABLE auth_sessions
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '7 days');


-- Index: makes searching by these columns faster.
CREATE INDEX IF NOT EXISTS idx_auth_sessions_active_expiry
  ON auth_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;



-- ============================================================================
-- A STUDENT MAY APPLY AGAIN AFTER WITHDRAWING
-- ============================================================================
-- #25: Drop unconditional UNIQUE (program_id, student_id) from 003_programs_apps.sql
-- so the partial unique index uniq_applications_active (WHERE status <> 'withdrawn')
-- from 012_discovery.sql actually permits students to re-apply after withdrawing.
ALTER TABLE applications
  DROP CONSTRAINT IF EXISTS applications_program_id_student_id_key;


-- Unique index: the database refuses a second row with the same values.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_applications_active
  ON applications (program_id, student_id)
  WHERE status <> 'withdrawn';



-- ============================================================================
-- TRIGGER: CORRECT FREE SEATS
-- ============================================================================
-- #119: Fix sync_seats_available() so UPDATE OF seats adjusts seats_available
-- when callers update seats without explicitly recalculating seats_available,
-- and add non-negative CHECK constraints (NOT VALID so legacy rows don't break deploy).
CREATE OR REPLACE FUNCTION sync_seats_available() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.seats_available IS NULL THEN
      NEW.seats_available := NEW.seats;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.seats IS DISTINCT FROM OLD.seats THEN
    IF NEW.seats_available IS NULL THEN
      NEW.seats_available := NEW.seats;
    ELSIF NEW.seats_available IS NOT DISTINCT FROM OLD.seats_available THEN
      NEW.seats_available := GREATEST(0, COALESCE(OLD.seats_available, OLD.seats) + (NEW.seats - OLD.seats));
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_programs_seats ON programs;


-- Trigger: the database runs the function by itself when rows change.
CREATE TRIGGER trg_programs_seats
  BEFORE INSERT OR UPDATE OF seats ON programs
  FOR EACH ROW EXECUTE FUNCTION sync_seats_available();



-- ============================================================================
-- NUMBERS MAY NOT BE NEGATIVE
-- CODE SEGMENT 341 - add a CHECK rule only if it does not exist yet, so the file is safe to run on any database.
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_seats_nonneg') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_seats_nonneg CHECK (seats >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_seats_available_nonneg') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_seats_available_nonneg CHECK (seats_available >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_total_fund_nonneg') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_total_fund_nonneg CHECK (total_fund >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programs_amount_per_student_nonneg') THEN
    ALTER TABLE programs ADD CONSTRAINT programs_amount_per_student_nonneg CHECK (amount_per_student >= 0) NOT VALID;
  END IF;
END $$;
