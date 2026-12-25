# API Flow — Ranking Weights & Scoring (M4.3)

Module: `server/src/modules/ranking/` · FR-RS-02
Base: `/api/programs/:id/weights` · Roles: `provider` (own), `admin`

**Formula** (config-driven, no hardcoded constants):

```
score = (w_merit · merit + w_need · need + w_attendance · attendance) / 100
```

- Weights are integers **summing to exactly 100** (zod + DB CHECK).
- Scoring params live per-program in `scoring_config` JSONB:
  - `max_cgpa` (default 4.0) — merit = cgpa / max_cgpa × 100
  - `attendance_max` (default 100) — attendance = value / attendance_max × 100
  - **Financial need** uses income, earning members and family size (Module 2 requirement):
    - `need_reference_income` (default **10000** ৳ per member/month) — income part = clamp(1 − (income ÷ family size) / ref) × 100
    - `dependency_max` (default **6**) — dependency part = clamp((family size ÷ earners − 1) / (dependency_max − 1)) × 100; no earning member → 100
    - `need_income_share` (default **0.7**) — need = share × income part + (1 − share) × dependency part
    - earners unknown → need = income part only
    - e.g. 5 people, 1 earner, ৳7,000 → income part 86, dependency part 80 → need = 0.7·86 + 0.3·80 = **84.2**;
      the same family with 2 earners → dependency 30 → need **69.2**
- Every ranked row persists `score`, `rank`, `score_breakdown` (per part: `normalized` 0–100, `weight`, `points`;
  the `need` part also stores `income_per_member`, `earners`, `members_per_earner`, `income_component`,
  `dependency_component`, `income_share` — shown in the provider's "Why this rank?" panel).
- Scores are recomputed when weights are saved (`PUT /weights`). The formula change of 2026-12-06 was applied
  to every programme with a one-time re-rank.

---

## 1. Get weights + scoring config

```http
GET /api/programs/:id/weights
```

**200**
```json
{
  "weights": { "merit": 50, "need": 30, "attendance": 20 },
  "scoring": { "max_cgpa": 4.0, "need_reference_income": 10000, "attendance_max": 100 }
}
```

| Case | Status | `code` |
|---|---|---|
| Not found | 404 | `PROGRAM_NOT_FOUND` |
| Not owner | 403 | `FORBIDDEN` |
| Student | 403 | `FORBIDDEN` |

---

## 2. Save weights + re-rank (PUT)

```http
PUT /api/programs/:id/weights
Content-Type: application/json

{
  "merit": 50,
  "need": 30,
  "attendance": 20,
  "scoring": {                    // optional; omit → keep current config
    "max_cgpa": 3.3,
    "need_reference_income": 25000,
    "attendance_max": 100
  }
}
```

| Field | Type | Required | Rules |
|---|---|---|---|
| `merit` `need` `attendance` | int | **yes** | 0–100, **Σ = 100** |
| `scoring` | object | no | `.strict()` — unknown keys rejected; all members optional |

**200**
```json
{
  "weights": { "merit": 50, "need": 30, "attendance": 20 },
  "scoring": { "max_cgpa": 3.3, "...": "..." },
  "reranked": 3,
  "rankings": [
    { "application_id": 1, "rank": 1, "score": 68.4,
      "score_breakdown": {
        "total": 68.4,
        "merit": { "raw": 3.8, "weight": 50, "points": 47.5 },
        "need":  { "raw": 0.6, "weight": 30, "points": 18.0 },
        "attendance": { "raw": 92, "weight": 20, "points": 18.4 }
      }
    }
  ]
}
```

| Case | Status | `code` |
|---|---|---|
| Σ ≠ 100 | 400 | `WEIGHTS_SUM` |
| Validation (range/strict scoring) | 400 | `VALIDATION_ERROR` + `details` |
| Not owner | 403 | `FORBIDDEN` |

**Server-side notes**
- Save and re-rank run in **one transaction** — stored scores/breakdowns always match the weights that produced them (RULES: every displayed rank has a stored breakdown).
- Re-rank covers all non-withdrawn applications of the program; queue/`GET /:id/applications` reads these persisted values.

---

## Example: hand-check one score

merit=50, need=30, attendance=20; student cgpa 3.8 / max 4.0, income 4000 / default ref 10000, attendance 92:

```
merit     = 3.8/4.0 × 100 = 95  → 95 × 0.50 = 47.5
need      = (1 − 4000/10000) = 0.6 → 60 × 0.30 = 18.0
attendance= 92/100 × 100 = 92    → 92 × 0.20 = 18.4
total     = 83.9
```

## When scores are recomputed

Scores are stored on each application and refreshed automatically (`refreshRanking` in `modules/ranking/service.js`):

- **Application submitted:** that programme is re-ranked before the response, so the new applicant shows up in the queue with a rank and a score breakdown straight away.
- **Student edits records** (academic or household): every programme where the student has an open application is re-ranked.
- **Approval:** the duplicate-aid flag is rechecked on all of that student's other applications.
- **Withdrawal:** the programme is re-ranked, and flags are rechecked for the withdrawn and the promoted student.
- **Weights saved:** the programme is re-ranked, as before.

## Auto-promotion and duplicate aid

When an approved student withdraws, the freed seat goes to the first waitlisted applicant who does **not** already hold an active scholarship. Waitlisted applicants with a conflict are skipped: they stay on the waitlist, flagged, for the provider to decide manually. The provider's withdrawal notification lists them, and the withdraw response includes `skipped_duplicate_aid`. If nobody conflict-free is left, the seat stays open.
