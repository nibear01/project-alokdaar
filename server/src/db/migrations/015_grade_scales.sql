-- 015_grade_scales.sql — GPA (out of 5, SSC/HSC) vs CGPA (out of 4, diploma/university)
-- FR-M1-03 records · FR-DA-02 eligibility · FR-RS-02 ranking. See server/src/lib/grades.js.



-- ============================================================================
-- WHICH SCALE A RESULT USES
-- ============================================================================
-- 1. Every academic record remembers which scale it was entered on.
--    Existing rows were all entered under the old 0–4 limit, so they stay on scale 4
--    (no values are converted or invented).
ALTER TABLE academic_records
  ADD COLUMN IF NOT EXISTS grade_scale SMALLINT NOT NULL DEFAULT 4;


-- Change the existing table academic_records.
ALTER TABLE academic_records DROP CONSTRAINT IF EXISTS academic_records_grade_scale_check;
ALTER TABLE academic_records
  ADD CONSTRAINT academic_records_grade_scale_check CHECK (grade_scale IN (4, 5));



-- ============================================================================
-- THE RESULT CANNOT BE ABOVE ITS SCALE
-- ============================================================================
-- 2. The value can never exceed its own scale (replaces the fixed 0–4 check).
ALTER TABLE academic_records DROP CONSTRAINT IF EXISTS academic_records_cgpa_check;
ALTER TABLE academic_records
  ADD CONSTRAINT academic_records_cgpa_check CHECK (cgpa >= 0 AND cgpa <= grade_scale);



-- ============================================================================
-- VIEW WITH THE NEW COLUMN
-- ============================================================================
-- 3. Expose the scale to everything that reads the latest record (new column appended last).
CREATE OR REPLACE VIEW latest_academic AS
SELECT DISTINCT ON (student_id)
  student_id, term, cgpa, attendance_pct, institution, grade_scale
FROM academic_records
ORDER BY student_id, term DESC, created_at DESC;



-- ============================================================================
-- FIX OLD PROGRAMMES
-- ============================================================================
-- 4. Programmes that admit SSC/HSC students but only had a CGPA minimum get a GPA minimum
--    so school students are not let in without any grade check: GPA = CGPA × 5/4 (providers can edit).
--    "Admits school students" = no level restriction, or ssc/hsc among education_levels.
UPDATE programs
SET criteria = criteria || jsonb_build_object('min_gpa', round((criteria->>'min_cgpa')::numeric * 5 / 4, 2))
WHERE criteria ? 'min_cgpa'
  AND NOT criteria ? 'min_gpa'
  AND (
    NOT criteria ? 'education_levels'
    OR jsonb_typeof(criteria->'education_levels') <> 'array'
    OR jsonb_array_length(criteria->'education_levels') = 0
    OR criteria->'education_levels' ?| ARRAY['ssc', 'hsc']
  );

-- 5. SSC/HSC-only programmes don't use a CGPA at all — drop it (its GPA equivalent was set in step 4).
UPDATE programs
SET criteria = criteria - 'min_cgpa'
WHERE criteria ? 'min_cgpa'
  AND jsonb_typeof(criteria->'education_levels') = 'array'
  AND jsonb_array_length(criteria->'education_levels') > 0
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(criteria->'education_levels') AS l(level)
    WHERE lower(l.level) NOT IN ('ssc', 'hsc')
  );
