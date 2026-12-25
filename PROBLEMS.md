# Alokdaar: problems to fix

Reviewed at commit `2ea3f83` on `main`. All 244 server tests passed and the client build succeeded at that commit.

## Instructions for the agent fixing these

**Before you start**
- Read `README.md`, `docs/RULES.md` and `docs/MEMORY.md`.
- Line numbers are from commit `2ea3f83`. Search for the function name if they have moved.
- These findings come from reading the code. Nothing was run against a live app or database. **Confirm each problem in the code before changing it**, and report any that turn out to be wrong.
- `SM/` means `server/src/modules/`. `C/` means `client/src/`.

**Rules**
- Do not read, print or commit `.env` files.
- Do not run `db:migrate`, `db:seed` or `db:seed:demo` without asking. The configured database is a live, shared Neon database.
- Schema changes go in a new migration (next is `026_*.sql`). Never edit an applied one.
- The disbursement ledger is append-only and hash-chained. Do not rewrite entries or change how existing hashes are computed.
- Client features must not import each other. Shared code goes in `C/common/`.
- New user-facing text needs keys in both `en.json` and `bn.json`.
- Do not commit or push unless asked. Work on a branch, not `main`.
- Fix one problem at a time, add a test for it in `server/test/`, and run `npm test` and `npm run build -w client`.
- Items marked **ASK FIRST** need a decision from the project owner before any change.

**Order:** 1 to 6, then 7 to 9, then the rest.

---

## High

### 1. Anonymous donors can be identified by the provider
*Confidence: confirmed in code.*
- **Where:** `SM/donations/repository.js:295` (provider list selects `d.tran_id`), `SM/donations/service.js:461` (`receipt`), `service.js` around line 645 (CSV `reference` column).
- **Problem:** the provider list hides an anonymous donor's name and email but returns `id` and `tran_id`. `receipt` accepts `tran_id` as proof of access and returns the real email.
- **Scenario:** a provider calls `GET /api/donations/:id/receipt?tran_id=...` with values from their own list and reads the donor's email. For guest monthly gifts, `tran_id` is also the renewal token (`service.js:119`).
- **Fix:** remove `tran_id` from the provider JSON and CSV (use `receipt_no` if a reference is needed). Do not return the email of an anonymous gift to a caller who only has `tran_id`, unless you can show they are the donor. Check every other endpoint that accepts `tran_id`.
- **Done when:** no provider response contains `tran_id`, and a test covers the anonymous receipt. The donor and admin receipts still work, including the PDF.

### 2. A paid ShurjoPay donation can stay "pending" forever
*Confidence: traced in code.*
- **Where:** `SM/donations/service.js` (ShurjoPay return and status polling), `server/src/jobs/scheduler.js`.
- **Problem:** payment is settled only on the browser return or while the status page is open. There is no server callback or reconciliation job.
- **Scenario:** the donor pays and closes the tab before the redirect. They are charged, but the fund does not increase and no receipt is issued.
- **Fix:** add a scheduled job that re-verifies pending donations with `gateway_payload->>'sp_order_id'`, reusing the existing idempotent settle logic. Do not mark a payment failed just because verification is temporarily unavailable.
- **Done when:** a pending paid order is confirmed without any browser request, and running the job twice adds the money once.
- Also correct `documents/api-flows/donations.md` around line 21.

### 3. Vault documents have permanent public URLs
*Confidence: confirmed in code.*
- **Where:** `server/src/services/cloudinary.js:34` (`signUpload`) and `:67` (`urlFor`).
- **Problem:** uploads are not `authenticated` or `private`, and `urlFor` builds a plain delivery URL, despite its comment saying the folder is non-public.
- **Scenario:** anyone holding a link to a birth or income certificate can open it with no login. The links are also copied into ticket attachments.
- **Fix:** upload as private or authenticated and issue short-lived signed URLs after an ownership or role check. Check Cloudinary's current documentation; a signed URL does not necessarily expire. OCR must still be able to fetch the file.
- **ASK FIRST** how to migrate files already uploaded.

### 4. A verified document may be replaceable
*Confidence: code traced; Cloudinary's behaviour was not tested.*
- **Where:** `server/src/services/cloudinary.js:34`.
- **Problem:** the signature covers only `folder`, `public_id` and `timestamp`. Nothing forbids overwriting, and size and type checks use values the client declares.
- **Scenario:** a student keeps the signed fields, gets the document verified, then uploads a different file to the same `public_id` while the signature is still valid.
- **Fix:** include `overwrite=false` in the signed parameters and check the stored file's size and type on the server.

### 5. An unverified sign-up can be taken over
*Confidence: confirmed in code.*
- **Where:** `SM/auth/service.js:103`, `SM/auth/repository.js:82` (`replaceUnverifiedUser`), `verifyOtp` at `service.js:134`.
- **Problem:** anyone can re-register an unverified email with their own password and role.
- **Scenario:** the victim signs up, an attacker re-registers the same address, and the victim enters the newest code. The account is now verified with the attacker's password.
- **Fix:** bind verification to the registration that requested it, for example by also requiring the password at the code step. Keep the ability to restart an unfinished sign-up. Update `C/common/pages/VerifyEmail.jsx` and the tests to match.

### 6. Demo OCR can run in production
*Confidence: confirmed in code. The deployed settings were not checked.*
- **Where:** `server/src/services/ocr.js:25` (`provider`), `devExtract` around line 363.
- **Problem:** if `OCR_PROVIDER` and `GOOGLE_VISION_API_KEY` are both unset, OCR falls back to `dev` with no `NODE_ENV` check.
- **Scenario:** fields are copied from the student's profile (and some are invented), so every document looks clean.
- **Fix:** when `NODE_ENV=production`, never use `dev`. Send the document to manual review with no extracted values and log a warning at startup.

## Medium

### 7. Documents can stick in "processing"
- **Where:** `SM/documents/service.js:150`, `SM/documents/repository.js:161`, `service.js:374`.
- **Problem:** OCR runs in the background with no recovery. After a restart, the document is hidden from the admin queue and cannot be decided.
- **Fix:** a startup or scheduled sweep that retries, or moves to manual review, any document in `processing` for too long.

### 8. Ending a scholarship leaves the application "approved" (ASK FIRST)
- **Where:** `SM/renewals/service.js:199-262`, `SM/applications/repository.js:110-121` and `:251-256`.
- **Problem:** termination voids installments but changes neither status nor seat count. The ex-scholar is still flagged as funded and skipped by waitlist promotion.
- **Suggested fix:** exclude applications with a terminated renewal from the duplicate-aid and seat queries (`renewals/service.js:55` already does this). Ask whether the freed seat should be offered again.

### 9. The AI summary goes stale after a statement edit
- **Where:** `SM/discovery/service.js:158` (`saveStatement`), `SM/discovery/repository.js:213`, `SM/assistant/service.js:608`.
- **Problem:** editing a submitted statement does not clear the cached `ai_summary` or `ai_originality`.
- **Fix:** clear both when the statement changes and regenerate them.

### 10. Monthly gift reminders stop after one missed month
- **Where:** `SM/donations/repository.js:340`.
- **Problem:** `last_reminded_at` is compared only with the last paid date, so after one unpaid reminder no more are sent.
- **Fix:** base the next reminder on the later of the last payment and the last reminder, plus one month. Keep paused and cancelled gifts excluded.

### 11. Any token refresh failure signs the user out
- **Where:** `C/common/api/client.js:182`, `C/common/auth/AuthContext.jsx:19`.
- **Problem:** network errors, 429 and 5xx are treated like an expired session.
- **Fix:** sign out only on an authentication failure. Otherwise keep the session and allow a retry.

### 12. Browser tabs can mix two identities
- **Where:** `C/common/api/client.js:46`.
- **Problem:** a token broadcast from another tab is accepted without updating `user`. A tab can show one user while its requests run as another.
- **Fix:** send the user id with the broadcast; on a change, reload the user or reset the tab.

### 13. Draft programmes are readable by id
- **Where:** `SM/donations/repository.js:27-36` (public campaign detail), `SM/discovery/repository.js:111` (`p.*`, student detail).
- **Fix:** exclude drafts in both, and do not return the scoring configuration to students. Keep closed programmes visible where a student already applied.

### 14. Reviewer-only data is sent to students (ASK FIRST)
- **Where:** `SM/applications/service.js:108-155`, `SM/discovery/repository.js:200` (`a.*`).
- **Problem:** the applicant receives `ai_summary`, `ai_originality`, `force_reason` and the score breakdown.
- **Suggested fix:** strip reviewer-only fields when the caller is the student. Ask whether students should see the score breakdown.

### 15. Every provider is labelled "Verified provider" (ASK FIRST)
- **Where:** `C/features/donations/CampaignDetail.jsx:133`.
- **Problem:** anyone can register as a provider and there is no approval step.
- **Options:** remove the label (small), or add admin approval (new feature).

### 16. The database pool may deadlock under load (suspected)
- **Where:** `SM/applications/service.js:328-350`, `:355-412`, `:425-568`; `SM/renewals/service.js:275`; `server/src/config/db.js:20`.
- **Problem:** `refreshRanking` uses the pool while the caller still holds a client. The pool has 10 connections and no connection timeout.
- **Fix:** release the client before those calls and set `connectionTimeoutMillis`.

### 17. The originality flag is never shown
- **Where:** requirement FR-AI-04; the server returns `ai_originality` but no client file reads it.
- **Fix:** show it to reviewers only, marked as advisory.

### 18. Sign-in rate limits may be shared by all users (suspected)
- **Where:** `SM/auth/routes.js:18-32`, `server/src/index.js` (`trust proxy = 1`).
- **Problem:** limits are per IP. Behind a hosting rewrite, `req.ip` may be the proxy's address.
- **Fix:** **ASK FIRST** for the request headers seen on the deployed host before changing `trust proxy`.

## Low

- `committed_amount` is documented in `decisions.md` and accepted by `SM/applications/schemas.js:22` and `:67`, but never used. **ASK FIRST**: implement or remove.
- `C/common/pages/Dashboard.jsx:295`: an all-time aid total is labelled "this year".
- `C/features/review/ReviewQueue.jsx:101-112`: the CSV does not escape quotes or formulas and stops at 100 rows.
- `ReviewQueue.jsx`: selection survives page changes, so hidden applicants can be bulk rejected.
- `SM/disbursements/service.js:73`: the existing-schedule check is outside the transaction, so a double submit can return a 500.
- `SM/tickets/repository.js:133`: reopening a ticket does not clear `resolved_at`.
- `server/src/config/db.js:18`: hosted database connections use `rejectUnauthorized: false`.
- `server/src/services/gemini.js:60`: the API key is sent in the URL. Send it in a header.
- `SM/assistant/service.js:98`: account context gathered for the prompt includes interview Meet links.
- Suspected: `SM/disbursements/routes.js:30` allows more than 2 decimals, which could cause a false ledger mismatch.
- Suspected: retrying a lost refresh response after 15 s triggers `TOKEN_REUSE` and signs out every device.
- Suspected: `requestSlot` (interviews) updates without a row lock and could revive a cancelled interview.
- **ASK FIRST**: unreviewed (`pending`) documents satisfy required documents (`SM/discovery/repository.js:14`).
- **ASK FIRST**: records edited after the deadline still re-rank applicants (`SM/records/routes.js:98`).

## Dependencies

`npm audit` reports 8 vulnerabilities (1 critical, 3 high, 4 moderate):

- `vite` (critical): affects a development server exposed to a network.
- `react-router` / `react-router-dom` (high): open redirect that can lead to script injection. This ships to users. Whether the app's redirects are exposed was not checked.
- `minimatch` (via `nodemon`), `postcss-selector-parser`, `semver`: see the `npm audit` output.

Run `npm audit fix` **without** `--force`, then the tests and the build.

## Also

- The main client bundle is 1,122 kB (319 kB gzipped). `docs/MEMORY.md` records about 266 kB gzipped. Consider loading routes lazily.
- `README.md` says 118 tests (now 244) and migrations 001–023 (now 025). `docs/MEMORY.md` also says 118.
- `documents/api-flows/documents.md` mentions only Google Vision; `.env.example` defaults to Tesseract.
- `documents/api-flows/ranking.md` examples use a reference income of 30000; the default is 10000.
- `documents/api-flows/decisions.md` does not say auto-promotion skips applicants who already hold aid.
- `client/vercel.json:6` still contains `REPLACE-WITH-RENDER-SERVICE`.
- There are no client tests, and no test runs against a real Postgres.

## Not reviewed

The landing page, shared UI components, `C/features/discovery/shared.jsx`, `ChatbotLauncher.jsx`, most locale files and `server/knowledge/` were not read. The dropout, analytics and impact screens were only skimmed.
