/**
 * FEATURE: ⑥ AI Assistant & Help Desk — admin-managed help articles.
 * PURPOSE: Admins add, edit, hide and delete help articles from the dashboard.
 *          Published ones are merged into the assistant's OKF search index
 *          (services/knowledge.js) next to the markdown bundle in server/knowledge.
 */
import { query } from '../../config/db.js';
import { conceptFromArticle, extractAnswer, knowledge, search, sections, setExtraConcepts } from '../../services/knowledge.js';






// ============================================================================
// SETTINGS AND HELPER
// ============================================================================
const COLS = 'id, lang, title, description, tags, audience, body, published, created_at, updated_at';
const SYNC_MS = 60_000;
let syncedAt = 0;
let syncing = null;




// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}






// ============================================================================
// KEEP THE CHATBOT SEARCH UP TO DATE
// ============================================================================
/** Load published articles into the search index. */
export async function syncArticles() {
  const { rows } = await query(`SELECT ${COLS} FROM knowledge_articles WHERE published ORDER BY id`);
  setExtraConcepts(rows.map(conceptFromArticle));
  syncedAt = Date.now();
}




/**
 * Called before each assistant search. Re-reads the table at most once a minute,
 * so an edit made on another server instance shows up there within a minute.
 * A failed read keeps the last good index and never breaks the chat.
 */
export async function ensureFresh() {
  if (Date.now() - syncedAt < SYNC_MS) return;
  syncing ??= syncArticles()
    .catch((e) => { console.error('[knowledge] could not load admin articles:', e.message); syncedAt = Date.now(); })
    .finally(() => { syncing = null; });
  await syncing;
}






// ============================================================================
// ARTICLES: LIST, ADD, EDIT, DELETE
// ============================================================================
// A body with no text (only headings) would give the search nothing to answer from.
function assertBody(body) {
  if (!sections(body).some((s) => s.text.trim())) throw err('The article needs some text, not only headings', 'VALIDATION_ERROR');
}




// Database: reads knowledge_articles.
export async function list({ lang } = {}) {
  const { rows } = await query(
    `SELECT ${COLS} FROM knowledge_articles WHERE ($1::text IS NULL OR lang = $1) ORDER BY updated_at DESC`,
    [lang || null],
  );

  return { items: rows };
}




// CODE SEGMENT 400 - a simple create function. update() and remove() below complete the set.
export async function create(actor, data) {
  assertBody(data.body);

  const { rows } = await query(
    `INSERT INTO knowledge_articles (lang, title, description, tags, audience, body, published, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING ${COLS}`,
    [data.lang, data.title, data.description, data.tags, data.audience, data.body, data.published, actor.id],
  );

  await syncArticles();
  return rows[0];
}




// Database: changes knowledge_articles.
export async function update(actor, id, data) {
  assertBody(data.body);

  const { rows } = await query(
    `UPDATE knowledge_articles
     SET lang = $2, title = $3, description = $4, tags = $5, audience = $6, body = $7, published = $8,
         updated_by = $9, updated_at = now()
     WHERE id = $1 RETURNING ${COLS}`,
    [id, data.lang, data.title, data.description, data.tags, data.audience, data.body, data.published, actor.id],
  );

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!rows[0]) throw err('Article not found', 'NOT_FOUND', 404);
  await syncArticles();
  return rows[0];
}




// Database: deletes from knowledge_articles.
export async function remove(id) {
  const { rowCount } = await query('DELETE FROM knowledge_articles WHERE id = $1', [id]);
  if (!rowCount) throw err('Article not found', 'NOT_FOUND', 404);
  await syncArticles();
  return { ok: true };
}






// ============================================================================
// TRY A QUESTION
// ============================================================================
/**
 * Admin diagnostic: run the live hybrid OKF search against a sample question
 * so admins can confirm how well their articles match before students ask.
 */
export async function testSearch({ q, lang = 'en', role }) {
  await ensureFresh();
  const index = knowledge();
  const hits = search(index, q, { lang, role: role || undefined, k: 5 });

  const results = hits.map((hit) => {
    const id = hit.id;
    const concept = index.concepts.find((c) => c.id === id);
    const extracted = extractAnswer(index, q, id, { maxSummary: 2, maxSupport: 2 });
    const isAdmin = String(id).startsWith('admin/');

    // The answer that is sent back.
    return {
      id,
      article_id: isAdmin ? Number(String(id).split('/').pop()) || null : null,
      source: isAdmin ? 'admin' : 'builtin',
      title: concept?.title || hit.title,
      description: concept?.description || '',
      score: Number((hit.score ?? 0).toFixed(2)),
      audience: concept?.audience || [],
      matched_sections: extracted?.sections || [],
      excerpt: extracted?.text || concept?.description || '',
    };
  });

  return { q, lang, role: role || null, total: results.length, results };
}
