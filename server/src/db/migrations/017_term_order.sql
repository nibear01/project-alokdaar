-- 017_term_order.sql — chronological ordering of academic terms (FR-M1-03)
-- Terms are free text like "2026-spring" / "2026-fall". Sorting them as text put
-- "2026-fall" BEFORE "2026-spring", so the "latest" result, trend charts, dropout
-- trends and renewals could pick the wrong semester. academic_term_key() orders by
-- year, then season (spring/Jan < summer < fall/autumn < winter). Mirrors
-- client/src/common/lib/terms.js (client-side sorting).



-- ============================================================================
-- FUNCTION: TURN A TERM NAME INTO A NUMBER THAT CAN BE SORTED
-- ============================================================================
CREATE OR REPLACE FUNCTION academic_term_key(t TEXT) RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(substring(t FROM '(\d{4})')::int, 0) * 10 +
         CASE
           WHEN t ~* '(spring|jan)' THEN 1
           WHEN t ~* '(summer|may|jun)' THEN 2
           WHEN t ~* '(fall|autumn|sep)' THEN 3
           WHEN t ~* '(winter|dec)' THEN 4
           ELSE 0
         END
$$;



-- ============================================================================
-- VIEW THAT USES THE NEW ORDER
-- ============================================================================
CREATE OR REPLACE VIEW latest_academic AS
SELECT DISTINCT ON (student_id)
  student_id, term, cgpa, attendance_pct, institution, grade_scale
FROM academic_records
ORDER BY student_id, academic_term_key(term) DESC, created_at DESC;
