# API Flow — Interviews (M4.7 + M4.8 + M4.10)

Module: `server/src/modules/interviews/` · FR-RS-06, FR-RS-07, FR-RS-09
Roles: scheduling/list/reschedule/outcomes = `provider` (own program) / `admin` · student = own interviews only.

Statuses: `scheduled → reschedule_requested → scheduled` (after provider reschedule) · outcomes: `completed | no_show | cancelled`.

---

## 1. Weekly times (FR-RS-06) — optional

Providers don't need these: without any, section 2 offers office hours by itself. Add them only to
offer specific times instead. Slots in one programme can have different lengths.

```http
GET  /api/programs/:id/slots
POST /api/programs/:id/slots
```

**POST body**
```json
{ "weekday": 5, "start_time": "10:00", "duration_minutes": 30 }
```

| Field | Type | Rules |
|---|---|---|
| `weekday` | int | 0–6 (0 = Sunday) |
| `start_time` | `"HH:MM"` | Bangladesh wall-clock time (`APP_TIMEZONE`, default Asia/Dhaka) |
| `duration_minutes` | int | any whole number 5–480, default 30 |

One slot = one interview. The server sets `end_time` = start + minutes (an `end_time` sent by
older clients is ignored). 400 if it would run past midnight; 409 `SLOT_OVERLAP` if it overlaps
another slot on the same weekday.

**201** → `{ "slot": { … } }` · **200** GET → `{ "slots": [...] }`

```http
DELETE /api/slots/:id
```
**200** → `{ "deleted": true }` · 404 `SLOT_NOT_FOUND` · 403 not owner.

---

## 2. Free times (what the booking dialog shows)

```http
GET /api/programs/:id/slots/available?from=2026-11-13T00:00:00Z&to=2026-11-21T00:00:00Z
```
All optional: `from`/`to` (default now → now+14d, at most 31 days), `duration_minutes` (5–480),
`student_id` or `application_id` (also skip that student's interviews), `exclude_id` (the interview being moved).

**200**
```json
{ "source": "weekly", "slots": [
  { "slot_start": "2026-11-14T09:00:00Z", "duration_minutes": 30, "template_id": 2 },
  { "slot_start": "2026-11-20T10:00:00Z", "duration_minutes": 30, "template_id": 1 }
] }
```
| `source` | Times |
|---|---|
| `weekly` | the programme's own weekly times, if any are free |
| `auto` | otherwise Sunday–Thursday, 10 AM–1 PM and 2–5 PM, at least 24 h ahead (`AUTO_*` in `interviews/service.js`) |

Slot times are converted from Dhaka time to real instants (16:30 Dhaka → `10:30Z`), so
the server's own zone (UTC on Render) doesn't shift them.

Filters out: past datetimes and overlaps with the provider's or student's interviews. The dialog picks
the first free time by itself; the provider can also type any future date and time.

---

## 3. Schedule interview (FR-RS-06)

```http
POST /api/applications/:id/interview
Content-Type: application/json

{
  "slot_start": "2026-11-14T09:30:00Z",   // ISO, future
  "duration_minutes": 30,                   // optional: else the weekly slot's length, else 30
  "mode": "online",                         // online | in_person | phone, default online
  "notes": "Intro round"                    // optional
}
```

**201**
```json
{
  "interview": { "id": 1, "status": "scheduled", "slot_start": "…",
                 "mode": "online", "meet_link": "https://meet.google.com/abc-defg-hij" },
  "meet_link": "https://meet.google.com/abc-defg-hij"
}
```

| Case | Status | `code` |
|---|---|---|
| Application not `shortlisted` | 409 | `INVALID_APPLICATION_STATUS` |
| Overlaps provider **or** student interview | 409 | `SLOT_CONFLICT` (+`details.conflicts[]`) |
| Past `slot_start` | 400 | `PAST_SLOT` |
| Not owner / student role | 403 | `FORBIDDEN` |

**Server-side (one tx):** conflict query (interval overlap, `scheduled|reschedule_requested` only) → insert interview → generate Meet stub link (`mode=online`) → fan-out notifications (`interview_scheduled`: in_app sent, email/sms skipped until creds).

> Google Calendar/Meet API and SMS gateway are **stubs** — link is generated locally; wire real integrations when credentials exist.

---

## 4. Interview for an application

```http
GET /api/applications/:id/interview
```
**200** → `{ "interviews": [ … ] }` — student may only read own application (403 otherwise).

---

## 5. Interviews list with buckets (FR-RS-07)

```http
GET /api/programs/:id/interviews?bucket=upcoming
```

| `bucket` | Rows |
|---|---|
| `upcoming` (default) | `status=scheduled` **and** not finished yet (start + minutes > now) |
| `past` | time passed or `completed`/`cancelled`, not upcoming |
| `no_show` | `status=no_show` |
| `reschedule_requested` | student asked for another slot |

**200** → `{ "bucket": "upcoming", "interviews": [ { …, "student_id", "student_name", "student_email" } ] }`

**Student's own list (FR-RS-09 countdown source):**
```http
GET /api/interviews/mine
```
**200** → `{ "interviews": [ { …, "program_title", "application_id" } ] }` · 403 for non-students.

---

## 6. Provider reschedule (FR-RS-07)

```http
POST /api/interviews/:id/reschedule
Content-Type: application/json

{ "slot_start": "2026-11-16T14:00:00Z", "duration_minutes": 30, "mode": "online", "notes": "…" }
```

**200** → `{ "interview": { …, "status": "scheduled", "proposed_slot_start": null }, "calendar": "google" }`

- Clears any student `reschedule_requested` + `proposed_slot_start`.
- Conflict check excludes the interview itself; back-to-back (14:00–14:30 then 14:30) is **not** a conflict — true overlap is.
- 409 `INVALID_TRANSITION` if status ∉ {scheduled, reschedule_requested} · 409 `SLOT_CONFLICT` · 400 `PAST_SLOT`.

---

## 7. Mark outcome (FR-RS-07)

```http
POST /api/interviews/:id/status
Content-Type: application/json

{ "status": "completed", "notes": "strong fit" }   // completed | no_show | cancelled
```

**200** → `{ "interview": { … } }` · 409 `INVALID_TRANSITION` unless currently scheduled/reschedule_requested.

---

## 8. Student requests another slot (FR-RS-09)

```http
POST /api/interviews/:id/request-slot
Authorization: Bearer <student token>
Content-Type: application/json

{ "proposed_slot_start": "2026-11-15T10:00:00Z", "note": "class clash" }
```

**200** → interview with `status: "reschedule_requested"`, `proposed_slot_start` set.
Provider sees it under `bucket=reschedule_requested` and answers via **reschedule**.

| Case | Status | `code` |
|---|---|---|
| Not the student's interview | 403 | `FORBIDDEN` |
| Status ≠ scheduled | 409 | `INVALID_TRANSITION` |

---

## Notification kinds written

| Kind | Trigger |
|---|---|
| `interview_scheduled` | schedule |
| `interview_rescheduled` | provider reschedule |

Channels per event: `in_app` = `sent`, `email` = `pending→sent/failed` (only when email is configured, see `services/email.js`), `sms` = `skipped` (no gateway yet).

---

## Example flow (FR-RS-06 → 07)

```bash
POST /api/programs/3/slots                     { "weekday": 6, "start_time": "09:00", "duration_minutes": 30 }
GET  /api/programs/3/slots/available           → pick 2026-11-14T09:30:00Z
POST /api/applications/3/interview             { "slot_start": "2026-11-14T09:30:00Z" }
GET  /api/programs/3/interviews?bucket=upcoming
# student: GET /api/interviews/mine → countdown; POST /interviews/1/request-slot if clash
# provider: POST /api/interviews/1/reschedule { "slot_start": "…" } → student notified
# provider: POST /api/interviews/1/status { "status": "completed" }
```

---

## Google Calendar + Meet (real invites)

`server/src/services/calendar.js` · Module 2 "External API: Google Calendar".

| When Calendar is… | Schedule | Reschedule | Cancel / withdraw |
|---|---|---|---|
| **connected** (3 env vars set) | creates a Calendar event with a **real Meet link**, invites the **student and provider** (Google emails them); stores `calendar_event_id` | moves the event (guests get an update); creates one if the interview predates the connection or the event was deleted in Google; moved back if saving fails | deletes the event (guests get a cancellation) — best effort |
| **not connected** | placeholder Meet link (demo only), in-app/SMS notice | keeps the link | DB only |

If Calendar is connected but Google fails, scheduling is refused with **502 `CALENDAR_UNAVAILABLE`** and
nothing is saved — a fake link is never shown while real invites are expected. Responses include
`calendar: "google" | "placeholder"` (and `calendar_link`).

### One-time setup

1. Google Cloud Console → create/select a project → **APIs & Services → Library → Google Calendar API → Enable**.
2. **OAuth consent screen**: User type *External*; add scope `.../auth/calendar.events`; while in *Testing*
   add the calendar account as a **Test user**. *Testing* refresh tokens expire after **7 days** — click
   **Publish app** (no verification needed for your own account; Google shows an "unverified app" warning you can accept).
3. **Credentials → Create credentials → OAuth client ID → Web application**, Authorized redirect URIs:
   - local: `http://localhost:4000/api/integrations/google/callback`
   - production: `https://<render-service>.onrender.com/api/integrations/google/callback`
4. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `server/.env`, start the API, run
   **`npm run google:connect`**, open the printed link, sign in with the calendar account, allow access.
   The callback page shows `GOOGLE_REFRESH_TOKEN=…` → paste into `server/.env`, restart the API.
5. Production: copy the same three values (+ `GOOGLE_OAUTH_REDIRECT_URI` if you reconnect there) into Render's environment.

Admin check: `GET /api/integrations/google/status` → `{ configured, calendar_id, redirect_uri }`.
