import { getClient } from '../../config/db.js';
import { notify, notifyAfterCommit } from '../../lib/notify.js';
import * as repo from './repository.js';






// ============================================================================
// HELPERS
// ============================================================================
/** Same display code as the client (helpdesk/helpdeskUi.jsx ticketCode). */
const code = (id, date) => `TKT-${new Date(date || Date.now()).getFullYear()}-${String(id).padStart(5, '0')}`;




// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}






// ============================================================================
// ATTACHMENTS
// ============================================================================
/**
 * Vault attachments are stored as { document_id, name }, never as a link: file links
 * expire after 15 minutes. Only the owner's current documents can be attached.
 */
async function storableAttachments(user, attachments = []) {
  const ids = attachments.filter((a) => a.document_id).map((a) => a.document_id);
  if (!ids.length) return attachments;
  const docs = new Map((await repo.documentsByIds(ids)).map((d) => [Number(d.id), d]));

  return attachments.map((a) => {
    if (!a.document_id) return a;
    const doc = docs.get(a.document_id);

    // Checks. The function stops here with an error if one fails: INVALID_ATTACHMENT.
    if (!doc || !doc.available || Number(doc.student_id) !== Number(user.id)) {
      throw err('That document is not in your vault', 'INVALID_ATTACHMENT', 400);
    }
    return { document_id: a.document_id, name: doc.file_name || doc.kind };
  });
}




/** Mark vault attachments whose file was since replaced or deleted. */
async function withAvailability(messages) {
  const ids = messages.flatMap((m) => (m.attachments || []).filter((a) => a.document_id).map((a) => a.document_id));
  if (!ids.length) return messages;
  const available = new Set((await repo.documentsByIds(ids)).filter((d) => d.available).map((d) => Number(d.id)));

  return messages.map((m) => ({
    ...m,
    attachments: (m.attachments || []).map((a) => (
      a.document_id ? { ...a, available: available.has(Number(a.document_id)) } : a
    )),
  }));
}






// ============================================================================
// CREATE AND READ TICKETS
// ============================================================================
/** Create a ticket (H2-2) — optionally carrying the assistant chat transcript. */
export async function create(user, data) {
  if (data.application_id != null) {
    const app = await repo.findApplicationOwner(data.application_id);

    // Checks. The function stops here with an error if one fails: NOT_FOUND, FORBIDDEN.
    if (!app) throw err('Application not found', 'NOT_FOUND', 404);
    if (user.role === 'student' && Number(app.student_id) !== user.id) {
      throw err('Not your application', 'FORBIDDEN', 403);
    }
    if (user.role === 'provider' && Number(app.provider_id) !== user.id) {
      throw err('Not your programme', 'FORBIDDEN', 403);
    }
    if (user.role !== 'admin' && user.role !== 'student' && user.role !== 'provider') {
      throw err('Cannot link an application to this ticket', 'FORBIDDEN', 403);
    }
  }

  const attachments = await storableAttachments(user, data.attachments);

  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    const ticket = await repo.insertTicket(client, {
      user_id: user.id,
      category: data.category,
      subject: data.subject,
      priority: data.priority,
      application_id: data.application_id,
      chat_transcript: data.chat_transcript,
    });

    // Ask the database: insert message (repo.insertMessage, in repository.js).
    await repo.insertMessage(client, {
      ticketId: ticket.id, authorId: user.id, body: data.body, attachments,
    });

    // Tell the user with a notification.
    await notify(client, {
      userId: user.id,
      kind: `ticket_created:${ticket.id}`,
      title: `Ticket ${code(ticket.id, ticket.created_at)} created`,
      body: `"${data.subject}" — the help desk usually replies within one working day.`,
    });

    // Everything worked: save it.
    await client.query('COMMIT');

    notifyAfterCommit({
      toAdmins: true, kind: `ticket_new:${ticket.id}`,
      title: `New help-desk ticket ${code(ticket.id, ticket.created_at)}`,
      body: `${user.name || 'A user'}: "${data.subject}"${data.priority ? ` (priority: ${data.priority})` : ''}`,
    });

    return ticket;
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}




export async function listMine(user, filters) {
  const rows = await repo.listMine(user.id, filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;
  return { items: rows.map(({ total_count, ...t }) => t), page: filters.page, limit: filters.limit, total };
}




export async function getTicket(user, id) {
  // Ask the database: find ticket (repo.findTicket, in repository.js).
  const t = await repo.findTicket(id);
  if (!t) throw err('Ticket not found', 'NOT_FOUND', 404);
  const isAdmin = user.role === 'admin';

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (!isAdmin && Number(t.user_id) !== user.id) throw err('Not your ticket', 'FORBIDDEN', 403);
  const messages = await withAvailability(await repo.messagesFor(id, { includeInternal: isAdmin }));
  if (!isAdmin) delete t.user_email;
  return { ticket: t, messages };
}






// ============================================================================
// REPLY
// ============================================================================
/** Reply (owner or admin). Owner reply on a resolved ticket reopens it. */
// internal = true is a note for admins only. The student never gets to see it.
export async function reply(user, id, { body, internal = false, attachments = [] }) {
  const t = await repo.findTicket(id);

  // Checks. The function stops here with an error if one fails: NOT_FOUND, FORBIDDEN, TICKET_CLOSED.
  if (!t) throw err('Ticket not found', 'NOT_FOUND', 404);
  const isAdmin = user.role === 'admin';
  if (!isAdmin && Number(t.user_id) !== user.id) throw err('Not your ticket', 'FORBIDDEN', 403);
  if (internal && !isAdmin) throw err('Internal notes are admin-only', 'FORBIDDEN', 403);
  if (t.status === 'closed') throw err('Ticket is closed', 'TICKET_CLOSED', 409);
  const stored = await storableAttachments(user, attachments);

  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const message = await repo.insertMessage(client, {
      ticketId: id, authorId: user.id, body, internal, attachments: stored,
    });
    let status = t.status;

    if (!internal) {
      if (!isAdmin && t.status === 'resolved') status = 'in_progress'; // reopen
      if (isAdmin && t.status === 'open') status = 'in_progress';
      if (status !== t.status) await repo.setStatus(client, id, status);

      if (isAdmin) {
        // Tell the user with a notification.
        await notify(client, {
          userId: t.user_id,
          kind: `ticket_reply:${id}:${message.id}`,
          title: `Help desk replied — ${code(id, t.created_at)}`,
          body: body.slice(0, 200),
        });
      }
    }

    // Everything worked: save it.
    await client.query('COMMIT');

    if (!internal && !isAdmin) {
      // Tell the user, but only after the data is really saved.
      notifyAfterCommit({
        toAdmins: true, kind: `ticket_user_reply:${id}:${message.id}`,
        title: `New reply on ${code(id, t.created_at)}`,
        body: body.slice(0, 200),
      });
    }

    return { message, status };
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}






// ============================================================================
// ADMIN ACTIONS AND RATING
// ============================================================================
/** Admin: open | in_progress | resolved | closed; resolve notifies + asks for a rating. */
export async function setStatus(admin, id, { status }) {
  const t = await repo.findTicket(id);

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!t) throw err('Ticket not found', 'NOT_FOUND', 404);
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const updated = await repo.setStatus(client, id, status);

    if (status === 'resolved' && t.status !== 'resolved') {
      // Tell the user with a notification.
      await notify(client, {
        userId: t.user_id,
        kind: `ticket_resolved:${id}`,
        title: `${code(id, t.created_at)} resolved`,
        body: `"${t.subject}" was marked resolved. Rate the help you got, or reply to reopen it.`,
      });
    }

    // Everything worked: save it.
    await client.query('COMMIT');
    return { ticket: updated };
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}




export async function assign(admin, id, { assignee_id }) {
  const targetId = assignee_id ?? admin.id;

  if (assignee_id != null) {
    // Ask the database: find user role (repo.findUserRole, in repository.js).
    const target = await repo.findUserRole(targetId);
    if (!target) throw err('Assignee not found', 'NOT_FOUND', 404);
    if (target.role !== 'admin') {
      throw err('Tickets can only be assigned to admin users', 'INVALID_ASSIGNEE', 400);
    }
  }

  const row = await repo.assign(id, targetId);

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!row) throw err('Ticket not found', 'NOT_FOUND', 404);
  return { ticket: row };
}




// COPY ME: a 1 to 5 star rating by the user.
// COPY ME tickets 3/5 (service): no row came back = not the owner or wrong status, so send an error.
/** Satisfaction rating after resolve (H2-4). */
export async function rate(user, id, { rating, comment }) {
  const row = await repo.rate(id, user.id, rating, comment);

  // Checks. The function stops here with an error if one fails: NOT_RATEABLE.
  if (!row) {
    throw err('Only your own resolved tickets can be rated', 'NOT_RATEABLE', 409);
  }
  return { ticket: row };
}






// ============================================================================
// ADMIN INBOX
// ============================================================================
export async function inbox(admin, filters) {
  const rows = await repo.inbox({ ...filters, meId: admin.id });
  const total = rows.length ? Number(rows[0].total_count) : 0;

  return {
    items: rows.map(({ total_count, ...t }) => t),
    counts: await repo.inboxCounts(),
    page: filters.page, limit: filters.limit, total,
  };
}
