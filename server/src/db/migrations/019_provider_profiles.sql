-- 019_provider_profiles.sql — organisation details for scholarship providers
-- Until now a provider was only a name, email and phone. Students and donors
-- trust providers with applications and money, so the organisation behind them
-- should be described: type, registration, where it is, what it does, who to
-- contact. Drives the provider's "profile complete" meter on My profile.



-- ============================================================================
-- ORGANISATION DETAILS
-- CODE SEGMENT 338 - extra details for one kind of user (one row per user).
-- ============================================================================
CREATE TABLE IF NOT EXISTS provider_profiles (
  user_id          BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  org_type         TEXT CHECK (org_type IN ('ngo', 'trust', 'university', 'company', 'government', 'individual')),
  registration_no  TEXT,          -- NGO Affairs Bureau / RJSC / UGC number
  district         TEXT,
  address          TEXT,
  website          TEXT,          -- website or Facebook page
  about            TEXT,
  contact_name     TEXT,          -- person students/donors can reach
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
