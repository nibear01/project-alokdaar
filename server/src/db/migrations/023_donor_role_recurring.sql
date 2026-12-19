-- 023: Donor accounts + monthly recurring gifts (FR-M3-02 / FR-DN-06).
--
-- 1. A 'donor' account role: individual donors sign up as donors (not students)
--    to see their donation history, receipts and impact.
-- 2. Monthly gifts: SSLCommerz/ShurjoPay sandboxes have no card-on-file
--    subscription, so each month the donor gets a reminder with a pay link.
--    Each month's payment is its own donation row pointing at the first
--    ("root") donation of the series via renewal_of. The root keeps the
--    recurring state (active/paused/cancelled).

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'donor';

ALTER TABLE donations
  ADD COLUMN IF NOT EXISTS renewal_of BIGINT REFERENCES donations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_reminded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_donations_renewal_of ON donations (renewal_of, status);
-- The reminder job scans active monthly series.
CREATE INDEX IF NOT EXISTS idx_donations_recurring_active
  ON donations (recurring_state) WHERE recurring AND renewal_of IS NULL;
