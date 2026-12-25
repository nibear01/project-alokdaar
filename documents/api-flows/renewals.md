# Records & scholarship renewal — API flow (FR-M1-03, owner: Rafi Uddin Auntik 22201075)

Students keep term-wise academic results and household snapshots. Each new semester's
result renews their active scholarships. A result below the programme's renewal minimum
automatically holds the next installment, and the programme's provider (NGO) is notified.

## Who can do what

| Action | Student | Provider (NGO) | Admin |
|---|---|---|---|
| Add / edit / delete own academic & household records | ✅ | ❌ 403 | ❌ 403 |
| Upload a semester result (renewal) | ✅ | ❌ | ❌ |
| See renewals of own programmes, renew / hold / end | ❌ 403 | ✅ (own programmes only) | ❌ 403 |
| See own renewal status | ✅ `GET /api/me/renewals` | — | — |
| Pay a held installment | — | ❌ 409 | ❌ 409 |

## Records (student only)

| Endpoint | Notes |
|---|---|
| `GET /api/me/records` | `academic[]` (chronological, each with `locked`), `household[]` (newest first), `history[]` (last 100 changes) |
| `POST /api/me/academic { term, cgpa, attendance_pct, institution }` | New term → 201 (and renewal, see below). Same term again → edit (200) unless locked |
| `PUT /api/me/academic/:id` | Edit term name / grade / attendance / institution. `409 RECORD_LOCKED` if sent for renewal, `409 TERM_EXISTS` on a duplicate term |
| `DELETE /api/me/academic/:id` | `409 RECORD_LOCKED` if sent for renewal |
| `POST /api/me/household { family_size, earners, monthly_income, source }` | New snapshot. `earners ≤ family_size` |
| `PUT /api/me/household/:id` · `DELETE /api/me/household/:id` | Correct or remove a snapshot |

- **Full history:** every create / update / delete writes a `record_history` row with before/after snapshots (migration 016). The student sees it as "Change history".
- **Grade scale:** the server decides the scale. SSC/HSC results are a GPA out of 5; diploma and above are a CGPA out of 4. Above the scale → `400 GRADE_OUT_OF_RANGE`.
- **Term order:** terms sort by year, then spring → summer → fall → winter (`academic_term_key()`, migration 017). Text order would put "2026-fall" before "2026-spring".
- **Scores stay fresh:** after every change the student's open applications are re-ranked (merit + need score) and their dropout-risk case is recomputed.

## Renewal

1. **Threshold:** set on the programme as `criteria.renewal_min_cgpa` (out of 4) and/or `criteria.renewal_min_gpa` (out of 5). If unset, the eligibility minimum (`min_cgpa` / `min_gpa`) is used. Grades are never converted between scales. The scale rules match the eligibility minimums: `400 GRADE_CRITERIA_INVALID`.
2. **Trigger:** `POST /api/me/academic` adds a new term that is the student's **latest**. For every `approved` application without an ended renewal, a `renewals` row is opened in the same transaction, and the result is locked. Back-filling an older term does not trigger a renewal.
3. **Below threshold (or no grade):** the renewal starts with status `on_hold`. The next `scheduled` installment gets `on_hold = TRUE` with a reason. The provider is notified (`renewal_hold`) and so is the student (`renewal_hold_student`).
4. **At or above threshold:** the renewal starts as `pending` and the provider is notified (`renewal_submitted`).
5. **Payout guard:** `POST /api/installments/:id/disburse` refuses `409 INSTALLMENT_ON_HOLD`, `409 RENEWAL_ON_HOLD` (any installment of a scholarship with an on-hold renewal) and `409 SCHOLARSHIP_TERMINATED`. This applies to every role.

### NGO decisions — provider only

| Endpoint | Notes |
|---|---|
| `GET /api/renewals?status=&program_id=` | Renewals of my programmes plus their installments; `counts` per status |
| `POST /api/renewals/:id/decision { decision, note }` | `renew` (from pending/on_hold): releases all holds. `note` is required when the result was below the threshold. `hold` (from pending/renewed): holds the next installment; note required. `terminate`: voids the remaining unpaid installments (paid ones stay in the ledger); note required |

The student is notified of every decision (`renewal_renewed`, `renewal_on_hold`, `renewal_terminated`). Other providers get `403`, and so do admins.

## Screens

- Student: **My records** (`features/discovery/records/MyRecords.jsx`) has a renewal status card, edit/delete for academic terms (locked rows show "Sent for renewal"), edit/delete for household snapshots, and the change history.
- Provider: **Renewals** (`features/renewals/RenewalsQueue.jsx`, sidebar) has status counts, filters, installment chips and the Renew / Put on hold / End scholarship dialogs.
- Provider: **Programme form** has a "Renewal each semester" box with the renewal minimum per scale.
- Provider: **Applicant detail** shows the academic trend chart (chronological).
