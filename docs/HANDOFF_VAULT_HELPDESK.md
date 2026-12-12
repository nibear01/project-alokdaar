# Handoff — Document Vault, Help Desk & remaining frontend work

**For:** Hemel Uddin Chowdhury (22299367) · **From:** Naved · **Date:** 2026-12-04

The frontend now exists (branch `feature/frontend`, see `docs/FRONTEND_PLAN.md`). Rafi's
and Naved's features are built; **your screens are placeholders**, and your backend APIs
are already in place. This doc lists what's left for you, in priority order.

---

## 0. Get set up (15 min)

```bash
git fetch && git switch feature/frontend      # until it is merged into main
npm install
npm run dev                                   # API :4000 + client :5173
npm run db:seed && npm run db:seed:demo       # demo logins + demo data (API must be running)
npm test                                      # 15 server unit tests
```

Logins (dev): `student@` / `provider@` / `admin@alokdaar.local`, password in README.
New sign-ups work too — without SendGrid the 6-digit code prints in the API terminal.

### How the client is organised (please keep to it — features are graded individually)

| Rule | Detail |
|---|---|
| **Folders are named by feature, never by person** | Your folders: `client/src/features/vault/` and `client/src/features/helpdesk/` (both exist with placeholder routes). |
| **Ownership header on every file** | Start each file with `/** OWNER: Hemel Uddin Chowdhury (22299367) · FEATURE: … · FR: … · FIGMA: … · API: … */` — copy the style from any file in `features/discovery/`. |
| **Features never import each other** | Only import from `client/src/common/` (UI kit, API client, auth, i18n, formatters). |
| **Routes** | Each feature exports `{ student, admin, provider, public, studentBare, landingSections }` from its `routes.jsx`; `src/app/router.jsx` mounts them. The sidebar already links to `/student/vault`, `/student/notifications`, `/student/assistant`, `/admin/documents`, `/admin/helpdesk`. |
| **Data fetching** | `useApi(path, query)` → `{ data, error, loading, reload }`; `api(path, { method, body })` for writes. Errors arrive as `{ message, code, details }`. |
| **States** | Every fetched view needs loading / empty / error: `SkeletonRows`, `EmptyState`, `ErrorState` (in `common/components/Feedback.jsx`). Show the server's exact reason (RULES §4). |
| **UI kit** | `Button`, `Card`, `Pill`, `StatusPill`, `StatCard`, `Tabs`, `Chip`, `Field/Input/Select/Textarea`, `Dialog`, `useToast`, `Banner`, `Icon` — see `common/components/`. Tokens (cream / forest / amber / sage) are in `client/tailwind.config.js`. |
| **Bangla / English** | No hard-coded UI text. Add `locales/en.json` + `bn.json` in your folder and call `registerLocales('vault', en, bn)` in `routes.jsx`; use `t('vault:…')`. |

---

## 1. Document Vault UI — **urgent** (M3.4, M3.6 · FR-DV-01..06)

**Why urgent:** most programmes require documents, and the application wizard only
attaches documents that are already in the vault. Right now a **new student cannot
submit any application that needs documents** (only seeded demo students can).

Folder: `features/vault/` · Figma: your boards H1-x / DESIGN.md screens 5.1–5.7, 5.10 ·
API: `documents/api-flows/documents.md` (your own doc).

- [x] **5.1 Vault list** (`/student/vault`) — stats + one row per kind (birth certificate,
      transcript, income certificate, institution ID) with status pills: processing /
      action_required / pending / verified / rejected. `GET /api/documents`.
- [x] **5.2 Upload** — kind, file, notes; client-side checks for PDF/JPG/PNG/WEBP ≤ 5 MB.
      Flow: `POST /documents/upload-sign` → if Cloudinary keys exist, POST the file to
      Cloudinary with the presigned fields, then `POST /documents` with `cloudinary_public_id`;
      if the response is `{ dev: true }`, register with a `file_url` instead (dev only).
      `409 DOCUMENT_EXISTS` → offer "Replace" (`replace: true`).
- [x] **5.3 "Reading your document…"** — poll `GET /documents/:id` while `status === 'processing'`.
- [x] **5.4 "Check what we read"** — for `action_required`: show extracted vs entered values and
      `POST /documents/:id/confirm { resolutions }`. Demo trick: a file name containing
      `mismatch` forces one mismatch with the dev OCR.
- [x] **5.5 Error states** — no file / too large / wrong type / processing failed.
- [x] **5.6 Preview + replace / delete** · **5.7 Rejected → reason + re-upload**.
- [ ] **5.10 Mobile** — check at 390 px (no horizontal scroll).

Already wired for you: the wizard's step 2 and the programme detail page link to
`/student/vault`, and step 2 has a "Re-check vault" button — nothing to change there.

## 2. Admin document verification (M3.5 · FR-DV-05)

- [x] **5.8 Queue** (`/admin/documents`) — counts (pending / approved / rejected / mismatch),
      filters, oldest first. `GET /api/documents/queue`.
- [x] **5.9 Detail** — extracted fields, mismatch reasons, history; Verify / Reject (reason ≥ 5
      chars). `POST /documents/:id/verify|reject`.

## 3. Notification centre + preferences (M6.9 UI · FR-M2-03)

API: `documents/api-flows/notifications.md`. Placeholder route lives in `features/helpdesk/`
today — move it into its own folder (e.g. `features/notifications/`) if you prefer.

- [x] `/student/notifications` — list, unread filter, mark read / read all.
- [x] Preferences — email / SMS toggles (`GET/PUT /notifications/preferences`).
- [ ] Optional: an unread-count bell in the top bar. That bar is shared code
      (`common/layouts/AppShell.jsx`) — agree the change with the team first.

## 4. AI assistant & help desk (M6.12–M6.16 · FR-AI-01..05)

Backend **merged to main 2026-12-05** (`modules/tickets`, `modules/assistant`, see `documents/api-flows/tickets-ai.md`). Placeholders:
`/student/assistant`, `/admin/helpdesk`.

- [x] Gemini assistant using live programme data + "Not the answer? Create a ticket".
- [x] Tickets: create (category, description, attachments), My tickets, thread, admin queue, resolve/close.
- [x] **AI reviewer (FR-AI-04):** Naved's applicant detail page already shows an "AI summary"
      panel that renders `application.ai_summary` (newline-separated lines). You only need
      to fill that column. The **originality flag** isn't shown yet — agree a field name
      with Naved and he will add it to the panel.
- [ ] Mobile screens (6.8).

## 5. Also on your list

- [x] **Dropout risk UI (M6.11 · FR-M3-05)** — the API is done (`/api/dropout/*`, see
      `impact-dropout.md`) but there is no screen. Needs a provider/admin page (cases,
      factors, notes, recommend programmes) in a feature-named folder, e.g. `features/dropout/`.
- [ ] **M1.8** — CI now exists (`.github/workflows/ci.yml`: tests + client build). Remaining:
      turn on GitHub branch protection for `main` requiring that check.
- [ ] **SendGrid (optional, you own email):** add `SENDGRID_API_KEY` + `SENDGRID_FROM_EMAIL` to
      `server/.env` so sign-up codes arrive by email. Steps are in the team chat / ask Naved.

---

## Things that will save you time

- Response shapes sometimes differ from the flow docs — check a real response first
  (e.g. discovery returns `{ application }` wrappers; ranking breakdown uses `normalized`).
- Bad ids now return **400 `INVALID_INPUT`** (shared error handler), not 500.
- Run `npx vite build` in `client/` before pushing; CI runs it too.
- Commit under your own name, one commit per screen group, with FR IDs in the message
  (RULES §3) — that's what the graders look at.
- Questions about the shared shell or conventions → Naved. Update `docs/TASKS.md`
  statuses (M3.4–M3.6, M6.9, M6.11–M6.16) as you go.

---

## Status (Hemel, 2026-12-05) — branch `feature/vault-helpdesk-ui`

Done and browser-tested: §1 (5.1–5.7), §2, §3 (own folder `features/notifications/`), §4 (assistant, tickets, admin
help desk), §5 dropout UI (`features/dropout/`, sidebar link for provider + admin). The bell in the shared top bar was
**not** added (needs team agreement). For the AI panel: `application.ai_summary` is now newline text as your panel
expects, and the originality flag is in **`application.ai_originality`** = `{ flagged, confidence, note, advisory }`.
Still open: 5.10 / 6.8 checked only at desktop and narrow-pane widths, not on a phone; M1.8 branch protection; SendGrid.
