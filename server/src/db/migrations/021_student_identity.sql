-- 021_student_identity.sql — first-login onboarding (Common: My profile)
-- A new student uploads an NID or birth certificate (the vault's
-- birth_certificate slot takes either), OCR pre-fills these fields, the student
-- checks and edits them, and onboarded_at records that setup is finished.
-- Once set, they change through profile_change_requests like district/institution.



-- ============================================================================
-- IDENTITY COLUMNS
-- ============================================================================
ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS father_name   TEXT,
  ADD COLUMN IF NOT EXISTS mother_name   TEXT,
  ADD COLUMN IF NOT EXISTS id_kind       TEXT CHECK (id_kind IN ('nid', 'birth_certificate')),
  ADD COLUMN IF NOT EXISTS id_number     TEXT,
  ADD COLUMN IF NOT EXISTS onboarded_at  TIMESTAMPTZ;



-- ============================================================================
-- OLD STUDENTS SKIP THE SETUP
-- ============================================================================
-- Students who already filled in their profile are not sent through setup again.
UPDATE student_profiles SET onboarded_at = now()
WHERE onboarded_at IS NULL AND district IS NOT NULL;
