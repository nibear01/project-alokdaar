# AI Assistant & Help Desk — API Flows (M6.12–M6.15 · FR-AI-01..04)

Owner: Hemel (22299367). Gemini behind `services/gemini.js` (timeout, REST, key
`GEMINI_API_KEY`); without a key the assistant and reviewer produce deterministic
answers from the SAME live retrieval, so every flow runs in dev.

## Assistant (FR-AI-01, H2-1)

`POST /api/assistant/chat` (any role) — `{ message, history?, locale: en|bn }` →
`{ reply, provider: gemini|dev, programs: [cards], sources: [{ id, title, description, excerpt, stale }], suggest_ticket }`.

Retrieval before answering (RAG, "answer before ticket creation", ARCH §5.8), from two places:

1. **The user's live records:** open programmes matching the question, plus the student's documents,
   applications and payment schedule.
2. **Help articles:** an [OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md)
   bundle in `server/knowledge/` (15 topics × English + Bangla, `type: Help Article`).
   `server/src/services/knowledge.js` parses the frontmatter, rejects non-conformant files, splits each
   article by heading and ranks the sections with BM25 in memory. This needs no embeddings API, no vector
   database and no cost. Bangla is matched in Bangla, with light suffix stripping. An English question
   asked in the Bangla UI falls back to the article's Bangla translation. Deprecated articles are skipped,
   and articles past `stale_after` are flagged.

Gemini (free tier) writes the answer from both and cites articles as `[1]`; only the cited articles come
back in `sources`. Without a Gemini key, the deterministic answer uses the account facts plus the best
article's text. A question that matches neither gets "create a ticket" (`suggest_ticket: true`).
Programme cards are returned only when the question or answer is about programmes.

**Adding or changing an article:** edit or add `server/knowledge/{en,bn}/<topic>.md`. Every file needs
frontmatter with `type`; give it `title`, `description`, `tags`, `lang`, `translation` (the path of the
other-language copy) and `generated`/`stale_after`. Add a line to that folder's `index.md` and an entry to
`log.md`. `npm test` (test/knowledge.test.js) checks conformance, en/bn pairs and links.

## Tickets (FR-AI-02/03, H2-2..H2-6)

| Endpoint | Role | Notes |
|---|---|---|
| `POST /api/tickets` | any | category/subject/body (+ priority, application_id, `chat_transcript` from the assistant, attachments) → 201, notify. Vault files are attached as `{ document_id }` (own, current documents only → else 400 `INVALID_ATTACHMENT`) because file links expire |
| `GET /api/tickets/mine?status` | any | H2-3 tabs |
| `GET /api/tickets/:id` | owner/admin | Thread; **internal notes hidden from the owner**. Vault attachments return `{ document_id, name, available }`; the client opens the document page for a fresh link |
| `POST /api/tickets/:id/messages` | owner/admin | `internal: true` admin-only; admin reply notifies; owner reply on `resolved` **reopens**; `closed` → 409 `TICKET_CLOSED` |
| `GET /api/tickets?status&category&priority&assignee=unassigned\|me` | admin | Inbox + `counts { open, in_progress, overdue(48h), avg_rating }` |
| `POST /api/tickets/:id/assign` | admin | Empty body = assign to me; open → in_progress |
| `POST /api/tickets/:id/status` | admin | resolve notifies + requests a rating |
| `POST /api/tickets/:id/rate` | owner | 1–5 + comment, only after resolve (409 `NOT_RATEABLE`) |

## Reviewer panel (FR-AI-04, H2-7 → N1-3)

`GET /api/applications/:id/ai-summary[?refresh=true]` (provider-own/admin) —
≤3-line summary + originality `{ flagged, confidence, note, advisory }`, cached in
`applications.ai_summary`. Dev heuristic: coaching-template phrase match + word
repetition. The advisory string repeats the RULES line: never reject on this alone.

## Admin help articles (added 2026-12-19, Rafi; editor upgraded 2026-12-25, Hemel)

Admins manage the assistant's help articles from **Admin → Help articles**
(`/admin/knowledge`) without a code change. Articles from the database are merged with
the built-in bundle in `server/knowledge/` and searched the same way.

| Endpoint (admin only) | Notes |
|---|---|
| `GET /api/admin/knowledge` | List articles (en + bn) |
| `GET /api/admin/knowledge/test?q=` | Try a question and see which article the assistant would answer from |
| `POST /api/admin/knowledge` | Create: `lang`, `title`, `description`, `tags`, `audience`, `body`, `published` |
| `PUT /api/admin/knowledge/:id` | Edit |
| `DELETE /api/admin/knowledge/:id` | Delete |

The statement summary and originality flag are cleared when a student edits their
statement, and regenerated; the originality flag is shown to reviewers only, marked advisory.

## Migrations

- `014_tickets_ai.sql` — `tickets`, `ticket_messages` (internal flag), `applications.ai_summary`.
- `025_knowledge_articles.sql` — `knowledge_articles` (admin-managed help articles).

## Verified on Neon (2026-11-14, 7-stage E2E)

chat (dev provider, programme cards) → escalate with transcript → mine → admin
inbox/filters/assign-to-me → reply + internal note hidden from owner → resolve →
rate 4/5 → owner reply reopens → close blocks replies → reviewer summary generated,
cached on second read, 403 for students.
