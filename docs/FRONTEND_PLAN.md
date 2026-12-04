# Frontend Plan — Alokdaar client

Scope of this plan: the **common frontend** (shared by all three members) plus the
features of **Rafi Uddin Auntik (22201075)** and **Naved Abrar Nibir (22201025)**.
Hemel's features (Document Vault, AI Assistant/Help desk) get a reserved folder
and placeholder routes only.

Sources: `docs/DESIGN.md` (tokens, screen inventory), `docs/RULES.md` (product
rules), Figma boards in `documents/Alokdaar — Assignment 02 (CSE471 Figma)/`,
API contracts in `documents/api-flows/*.md`.

---

## 1. Ownership & how to tell who built what

Each member's work is graded individually, so ownership is visible in three places:

1. **Folder:** `src/common/` = shared. Features are named by **feature, not by
   person** (team decision): `features/discovery` + `features/donations` (Rafi),
   `features/review` + `features/impact` (Naved), `features/vault` +
   `features/helpdesk` (Hemel). A feature folder never imports from another
   feature folder; features only share through `src/common/`.
2. **File header:** every file starts with an ownership block:
   ```js
   /**
    * OWNER: Rafi Uddin Auntik (22201075)
    * FEATURE: ① Scholarship Discovery & Application
    * FR: FR-DA-01, FR-DA-02 · Figma: R1-1
    * PURPOSE: Find scholarships page — search, filters, eligibility badges.
    */
   ```
   Common files use `OWNER: Common (shared by all members)`.
3. **Routes:** each feature folder exports its own route list
   (`features/<feature>/routes.jsx`). `src/app/router.jsx` only composes them and
   names the owner next to each import, so the mount points are visible in one place.

Translations are also split: `common/i18n/locales/{en,bn}.json` for the shell and
`features/<feature>/locales/{en,bn}.json` for each feature (i18next namespaces
`common`, `discovery`, `donations`, `review`, `impact`).

---

## 2. Design system (from DESIGN.md + Figma boards)

| Token (Tailwind) | Hex | Use |
|---|---|---|
| `cream` | `#F6F3EA` | page background |
| `surface` | `#FFFFFF` | cards |
| `line` | `#E7E2D6` | borders, dividers |
| `forest` | `#1F2A22` | sidebar, dark buttons, headings |
| `forest-2` | `#2C3B26` | footer band |
| `sage` | `#A9C89A` | hero, active nav item, photo placeholders |
| `sage-soft` | `#E3EEDB` | success panels, eligible pill bg |
| `leaf` | `#4A7A35` | progress fill, success text, eyebrow labels |
| `amber` | `#F0B429` (hover `#D69E1E`) | primary CTA (Donate, Start application) |
| `amber-soft` | `#FCEFD0` / text `#9A6B00` | warning, "6 days left", pending |
| `danger` | `#B4372B` / soft `#F9E1DE` | not-eligible, reject, failed |
| `info` | `#2F5A9E` / soft `#DDE8F7` | interview scheduled |
| `muted` | `#6B6F66` | secondary text |
| map scale | `#E3EDD9 → #C7DDB8 → #A9C89A → #7FA86A → #4A7A35 → #1F2A22` | tile map low→high |

- **Type:** headings *Plus Jakarta Sans* (600/700), body *Inter*, Bangla *Hind Siliguri*.
- **Shapes:** cards `rounded-2xl` + 1px `line` border, pills `rounded-full`,
  buttons pill-shaped (dark = secondary primary, amber = money/commit primary).
- **Patterns:** eyebrow label (uppercase, `leaf`, tracking-wide) above titles;
  sage gradient photo placeholders; status pills with leading dot; mono application IDs.
- Responsive: sidebar ≥1024px; below that a top bar + slide-in drawer; stacked cards on mobile.

---

## 3. Folder layout

```text
client/src/
  main.jsx                 app entry
  app/
    App.jsx                providers (i18n, auth, toast) + router
    router.jsx             composes common + member routes
  common/                  ── OWNER: Common
    api/client.js          fetch wrapper: base URL, Bearer token, 401 → refresh → retry, error shape
    api/useApi.js          { data, error, loading, reload } hook
    auth/AuthContext.jsx   login/logout/me, access token in memory, refresh cookie
    auth/RequireRole.jsx   route guard by role
    i18n/                  i18next setup + common locales
    lib/format.js          ৳ money, dates, days-left, Bangla digits
    components/            Button, Card, Pill, StatusPill, StatCard, ProgressBar,
                           Tabs, Chip, Dialog, Toast, Skeleton, EmptyState, ErrorState,
                           Field/Input/Select/Textarea, PageHeader, Photo, Logo, LangToggle
    layouts/PublicLayout   top nav + footer (Landing, Donate pages)
    layouts/AppShell       sidebar shell, nav items by role (student/provider/admin)
    pages/                 Landing, Login (dev access), Dashboard (per role), NotFound
  features/                each has routes.jsx + locales/
    discovery/             ① Discovery & Application + records/ (FR-M1-03)  — Rafi
    donations/             ② Online Donations                               — Rafi
    review/                ③ Review & Smart Selection + programmes (FR-M1-02) — Naved
    impact/                ④ Regional Impact Map (+ landing impact section)  — Naved
    vault/                 ⑤ Document Vault — placeholder                    — Hemel
    helpdesk/              ⑥ AI Assistant & Help Desk — placeholder          — Hemel
```

Dependencies to add: `react-router-dom`, `i18next`, `react-i18next`. Nothing else;
no state library, data fetching is the small `useApi` hook.

---

## 4. Phases

### P0 — Common foundation
| # | Task |
|---|---|
| P0.1 | Deps, Tailwind tokens, Google Fonts, base CSS |
| P0.2 | API client with token refresh + error shape `{ error, code, details }` |
| P0.3 | AuthContext + RequireRole + Login page (dev; lists seeded demo accounts) |
| P0.4 | i18n (en/bn) with namespaces + LangToggle |
| P0.5 | UI kit components (list in §3) |
| P0.6 | PublicLayout (S-00 top nav/footer) + AppShell (S-01/S-02 sidebar, role-aware nav) |
| P0.7 | Landing page (hero, campaigns strip, trust section) + role dashboards + 404 |
| P0.8 | Router composing member route files; placeholders for Hemel routes |

### P1 — Rafi · Feature ① Scholarship Discovery & Application (FR-DA-01..07, FR-M1-03)
| Screen | Figma | API |
|---|---|---|
| Find scholarships (grid/list, filter chips, sort, eligibility badge, "See why") | R1-1, 1.1–1.3 | `GET /discovery/programs` |
| Loading skeleton + empty "No programmes match these filters" | 1.2 | — |
| Bookmarked (Apply / Remove) | R1-2 | `GET/PUT/DELETE /discovery/bookmarks` |
| Programme detail (stat cards, eligibility checklist, required docs, timeline, Ready-to-apply) | R1-3 | `GET /discovery/programs/:id` |
| Wizard steps 1–4 + confirm dialog + success | R1-4…R1-8 | `POST/PATCH/submit/DELETE /discovery/applications` |
| My applications (status tabs) | R1-9 | `GET /discovery/applications` |
| Application detail (timeline, interview block, Edit/Withdraw, edit-locked) + withdraw dialog | R1-10, R1-11 | `GET /discovery/applications/:id`, `POST /applications/:id/withdraw` |
| My records (academic terms + household) | FR-M1-03 | `/me/records`, `/me/academic`, `/me/household`, `/me/profile` |

### P2 — Rafi · Feature ② Online Donations (FR-DN-01..09)
| Screen | Figma | API |
|---|---|---|
| Campaigns (hero + month summary, filter chips, cards, featured, general fund) | R2-1 | `GET /campaigns`, `GET /impact/public` |
| Campaign detail (why, where money goes, ledger note, recent donations, side donate card) | R2-2 | `GET /campaigns/:id` |
| Checkout (one-time/monthly, amounts, donor details, summary with 5% tip) | R2-3 | `POST /donations/order` |
| Redirect / Verifying / Success / Pending / Failed | R2-4, R2-5 | `GET /donations/:id/status` (+ dev-confirm button in dev) |
| Printable receipt | R2-6 | `GET /donations/:id/receipt` + `window.print()` |
| My donations (totals, recurring pause/resume/cancel, history) | R2-7 | `GET /donations/mine`, `/recurring/*` |
| My impact (anonymised CGPA progress) | R2-8 | `GET /donations/impact` |
| Provider · Donations received + CSV | R2-9 | `GET /providers/donations` |

### P3 — Naved · Feature ③ Review & Smart Selection (FR-RS-01..09, FR-M1-02)
| Screen | Figma | API |
|---|---|---|
| Programmes list + create/edit draft + lifecycle actions | FR-M1-02 | `/programs`, publish/pause/resume/close |
| Review queue (rank table, breakdown bar, tabs, filters, bulk shortlist/reject, duplicate badge; mobile cards) | N1-1 | `GET /programs/:id/applications`, `bulk-decide` |
| Ranking weights (sliders, Σ=100 validation, top-5 preview, reset/save & re-rank) | N1-2 | `GET/PUT /programs/:id/weights` |
| Applicant detail ("Why this rank?", academic trend, timeline, actions) | N1-3 | `GET /applications/:id` |
| Duplicate-aid conflict modal + Approve / Reject / Waitlist modals | N1-4, N1-5 | `pre-approve-check`, `decide` |
| Interview scheduling (weekly slots + new interview) + interviews list | N1-6, N1-7 | `/slots`, `/slots/available`, `/applications/:id/interview`, `/programs/:id/interviews`, reschedule/status |
| Waitlist (order, promote, reorder) | N1-8 | `/programs/:id/waitlist*` |
| Student interview view (countdown, Join Meet, request slot) | N1-9 | `GET /interviews/mine`, `request-slot` |

### P4 — Naved · Feature ④ Regional Impact Map (FR-IM-01..07)
| Screen | Figma | API |
|---|---|---|
| Impact map (summary cards, metric tabs, filters, 64-district geographic map, top districts, unmet-need CTA) | N2-1 | `GET /impact/summary` |
| Bangla version (locale switch, Bangla digits) | N2-1 bn | — |
| District panel + upazila drill-down + CSV | N2-2, N2-3 | `GET /impact/districts/:d`, `?format=csv` |
| Mobile map layout | N2-4 | — |
| Map states: loading / no data / error with table fallback | N2-5 | — |
| Public landing impact section (exported component used by Landing) | 4.6 | `GET /impact/public` |

### P5 — Demo data & verification
- `server/src/db/seed-demo.js` (common): programmes across districts, students with
  profiles/records/vault docs, applications in every status, donations, so all
  screens have data. Dev-only, idempotent.
- Run server + client against Neon; click through each flow; `vite build` must pass.

### P6 — Stretch (if time allows)
- Rafi FR-M3-01: student payments & award letter, provider installments/disburse/ledger views.
- Naved FR-M3-04: analytics dashboard + CSV.
- Hemel's screens are left to Hemel.

---

## 4b. Progress (2026-12-03)

| Phase | Status |
|---|---|
| P0 Common foundation | done |
| P1 Discovery & Application (Rafi) | done — click-tested incl. wizard, blocked submit, withdraw dialog |
| P2 Online Donations (Rafi) | done — checkout → verifying → dev IPN → success → receipt tested |
| P3 Review & Smart Selection (Naved) | done — queue, weights preview, detail, conflict/decision modals, interviews, waitlist, student view |
| P4 Regional Impact Map (Naved) | done — geographic district choropleth (real BBS boundaries via geoBoundaries, CC BY 3.0 IGO, credited under the map), EN/BN, district panel, table fallback, states, mobile, landing section |
| P5 Demo data & verification | done — `npm run db:seed:demo`; `vite build` passes; no horizontal overflow at 390px |
| P6 Stretch | not started (disbursement/ledger UI, analytics dashboard) |

## 5. Conventions

- Function components + hooks only; Tailwind classes, no inline style objects.
- All user-facing strings through `t()`; money via `formatTaka()` (respects bn digits).
- Every fetched view handles **loading (skeleton) / empty / error (retry)** states.
- Show the server's exact reason (eligibility rule, `code` message) — never a bare "error".
- Never show success for a donation until the status poll says `confirmed` (RULES §2).
- Login page exists only so the app is usable; it is *not* a Figma lab screen.

## 6. Git attribution note

Commits are per member (RULES §3). `features/discovery` + `features/donations`
should be committed under Rafi's identity (`git commit --author="Rafi … <email>"`)
or by Rafi, `features/review` + `features/impact` under Naved's — the ownership
headers do not replace that.
