-- FR-M3-01 Disbursement & Installment Tracking — completion (Rafi Uddin Auntik, 22201075)
--
-- 1. Payment records can now be corrected with a reason ("edit") as well as voided.
--    Every correction appends an 'edit' entry to the hash-chained ledger; nothing is deleted.
-- 2. The award letter is issued automatically the moment an application becomes approved —
--    whatever path approved it (provider decision, bulk, waitlist promotion, auto-promotion
--    after a withdrawal). A trigger covers them all, so no code path can forget.

ALTER TYPE ledger_entry_type ADD VALUE IF NOT EXISTS 'edit';

ALTER TABLE disbursements
  ADD COLUMN IF NOT EXISTS edited_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS edit_count INT NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION issue_award_letter_on_approval() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    INSERT INTO award_letters (application_id, code)
    VALUES (NEW.id, replace(gen_random_uuid()::text, '-', ''))
    ON CONFLICT (application_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_award_letter_on_approval ON applications;
CREATE TRIGGER trg_award_letter_on_approval
  AFTER INSERT OR UPDATE OF status ON applications
  FOR EACH ROW EXECUTE FUNCTION issue_award_letter_on_approval();

-- Back-fill: scholars approved before this migration get their letter now.
INSERT INTO award_letters (application_id, code)
SELECT a.id, replace(gen_random_uuid()::text, '-', '')
FROM applications a
WHERE a.status = 'approved'
ON CONFLICT (application_id) DO NOTHING;
