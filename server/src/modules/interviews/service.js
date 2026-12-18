import * as repo from "./repository.js";
import { notify, notifyAfterCommit } from "../../lib/notify.js";
import * as calendar from "../../services/calendar.js";
import {
  addDays,
  addMinutesToTime,
  formatInAppZone,
  weekdayOf,
  zonedDate,
  zonedToDate,
} from "../../lib/time.js";

function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}

function assertProvider(context, actor) {
  if (!["provider", "admin"].includes(actor.role))
    throw err("Providers and admins only", "FORBIDDEN", 403);
  if (actor.role === "provider" && Number(context.provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
}

/**
 * Placeholder Meet link — used ONLY when Google Calendar is not configured (local demo).
 * With GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN set, interviews get a
 * real Calendar event + Meet link from services/calendar.js instead.
 */
function generateMeetLink() {
  const chars = "abcdefghijkmnpqrstuvwxyz";
  const part = (n) =>
    Array.from(
      { length: n },
      () => chars[Math.floor(Math.random() * chars.length)],
    ).join("");
  return `https://meet.google.com/${part(3)}-${part(4)}-${part(3)}`;
}

// --- weekly slot templates (FR-RS-06) ---

export async function addSlot(programId, actor, input) {
  const { query } = await import("../../config/db.js");
  const { rows } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );
  if (!rows[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  // A slot is one interview: it starts at start_time and lasts duration_minutes, so the
  // end is worked out here rather than typed in.
  const start = input.start_time.slice(0, 5);
  const end = addMinutesToTime(start, input.duration_minutes);
  if (!end) {
    throw err(
      "The interview would run past midnight — pick an earlier start or fewer minutes",
      "VALIDATION_ERROR",
      400,
      {
        duration_minutes: ["Runs past midnight"],
      },
    );
  }
  const existing = await repo.listSlots(programId);
  // Every slot in a programme has the same length, so a "30 min" programme can't
  // also offer a 4:00–4:50 slot. Remove the existing slots to change the length.
  const length = existing[0] ? Number(existing[0].duration_minutes) : null;
  if (length && Number(input.duration_minutes) !== length) {
    throw err(
      `Slots for this programme are ${length} minutes long. Remove them first to use a different length.`,
      "SLOT_LENGTH_MISMATCH",
      409,
      { duration_minutes: length },
    );
  }
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const clash = existing.find(
    (s) =>
      s.weekday === input.weekday &&
      toMin(start) < toMin(String(s.start_time)) + Number(s.duration_minutes) &&
      toMin(String(s.start_time)) < toMin(end),
  );
  if (clash) {
    throw err(
      `This overlaps another slot on the same day (${String(clash.start_time).slice(0, 5)}, ${clash.duration_minutes} min)`,
      "SLOT_OVERLAP",
      409,
    );
  }
  const slot = await repo.createSlot(programId, {
    ...input,
    start_time: start,
    end_time: end,
  });
  return { slot };
}

export async function getSlots(programId, actor) {
  const { query } = await import("../../config/db.js");
  const { rows } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );
  if (!rows[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  return { slots: await repo.listSlots(programId) };
}

export async function removeSlot(slotId, actor) {
  const { query } = await import("../../config/db.js");
  const { rows } = await query(
    `SELECT s.*, p.provider_id FROM interview_slots s JOIN programs p ON p.id = s.program_id WHERE s.id = $1`,
    [slotId],
  );
  if (!rows[0]) throw err("Slot not found", "SLOT_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  await repo.deleteSlot(slotId);
  return { deleted: true };
}

/** Expand weekly templates into concrete datetimes, filtering past + provider conflicts. */
export async function availableSlots(programId, actor, { from, to }) {
  const { query } = await import("../../config/db.js");
  const { rows: prog } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );
  if (!prog[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(prog[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }

  const fromMs = from ? Date.parse(from) : Date.now();
  const toMs = to ? Date.parse(to) : fromMs + 14 * 24 * 3600 * 1000;
  const templates = await repo.listSlots(programId);
  const providerId = Number(prog[0].provider_id);

  // Templates are wall-clock times in the app's zone (Dhaka): walk the local calendar days
  // and convert each "weekday + start_time" to the real instant. Reading them as UTC
  // shifted every interview by the zone offset (16:30 → 22:30 in Dhaka).
  const candidates = [];
  const lastDate = zonedDate(toMs);
  for (
    let date = zonedDate(fromMs);
    date <= lastDate;
    date = addDays(date, 1)
  ) {
    const weekday = weekdayOf(date);
    for (const t of templates) {
      if (t.weekday !== weekday) continue;
      const startMs = zonedToDate(date, t.start_time).getTime();
      if (startMs < fromMs || startMs >= toMs || startMs < Date.now()) continue;
      candidates.push({
        slot_start: new Date(startMs).toISOString(),
        duration_minutes: t.duration_minutes,
        template_id: t.id,
      });
    }
  }
  candidates.sort(
    (a, b) => Date.parse(a.slot_start) - Date.parse(b.slot_start),
  );

  const open = [];
  for (const c of candidates) {
    const conflicts = await repo.findConflicts({
      slotStart: c.slot_start,
      durationMinutes: c.duration_minutes,
      providerId,
      studentId: -1, // provider-side picker: only provider conflicts matter here
    });
    if (conflicts.length === 0) open.push(c);
  }
  return { slots: open };
}

/**
 * Length of the weekly slot that starts at `slotStart`, or null if no slot does.
 * The server decides the length from the slot — a client can't book 50 minutes in a 30-minute slot.
 */
async function slotLengthAt(programId, slotStart) {
  const ms = Date.parse(slotStart);
  const date = zonedDate(ms);
  const weekday = weekdayOf(date);
  const templates = await repo.listSlots(programId);
  const match = templates.find(
    (t) =>
      t.weekday === weekday &&
      zonedToDate(date, String(t.start_time)).getTime() === ms,
  );
  return match ? Number(match.duration_minutes) : null;
}

// --- schedule interview (FR-RS-06) ---

export async function schedule(applicationId, actor, input) {
  const context = await repo.findContext(applicationId);
  if (!context)
    throw err("Application not found", "APPLICATION_NOT_FOUND", 404);
  assertProvider(context, actor);

  if (context.status !== "shortlisted") {
    throw err(
      `Interviews can only be scheduled for shortlisted applications (current: ${context.status})`,
      "INVALID_APPLICATION_STATUS",
      409,
    );
  }

  const duration =
    (await slotLengthAt(context.program_id, input.slot_start)) ??
    input.duration_minutes ??
    30;
  if (Date.parse(input.slot_start) < Date.now()) {
    throw err("slot_start must be in the future", "PAST_SLOT");
  }

  // One live interview per application. A second booking used to be allowed, and the
  // student's screens then kept showing the first one — moving it is what Reschedule is for.
  const active = await repo.findActiveForApplication(applicationId);
  if (active) {
    throw err(
      `This applicant already has an interview on ${formatInAppZone(active.slot_start)}. Use Reschedule to move it.`,
      "INTERVIEW_EXISTS",
      409,
      { interview_id: Number(active.id), slot_start: active.slot_start },
    );
  }

  const conflicts = await repo.findConflicts({
    slotStart: input.slot_start,
    durationMinutes: duration,
    providerId: context.provider_id,
    studentId: context.student_id,
  });
  if (conflicts.length > 0) {
    throw err(
      "Time slot conflicts with an existing interview",
      "SLOT_CONFLICT",
      409,
      {
        conflicts,
      },
    );
  }

  // Google Calendar first: if it fails, nothing is saved and the provider sees why (502
  // CALENDAR_UNAVAILABLE) — a student never gets a made-up link while Calendar is configured.
  const online = input.mode === "online";
  let event = null;
  if (calendar.isConfigured()) {
    event = await calendar.createInterviewEvent({
      programTitle: context.program_title,
      student: { email: context.student_email, name: context.student_name },
      provider: { email: context.provider_email, name: context.provider_name },
      start: input.slot_start,
      durationMinutes: duration,
      online,
      notes: input.notes,
    });
  }

  const { getClient } = await import("../../config/db.js");
  const client = await getClient();
  try {
    await client.query("BEGIN");
    const meetLink = event
      ? event.meetLink
      : online
        ? generateMeetLink()
        : null;
    const interview = await repo.createInterview(client, {
      programId: context.program_id,
      applicationId,
      slotStart: input.slot_start,
      durationMinutes: duration,
      mode: input.mode,
      meetLink,
      notes: input.notes,
      createdBy: actor.id,
      calendarEventId: event?.eventId,
    });

    const when = formatInAppZone(input.slot_start);
    await notify(client, {
      userId: context.student_id,
      applicationId,
      interviewId: interview.id,
      kind: "interview_scheduled",
      title: `Interview scheduled — ${context.program_title}`,
      body:
        `Your interview for "${context.program_title}" is on ${when} (${input.mode}).` +
        (meetLink ? ` Join: ${meetLink}` : ""),
    });

    await client.query("COMMIT");
    return {
      interview,
      meet_link: meetLink,
      calendar: event ? "google" : "placeholder",
      calendar_link: event?.htmlLink ?? null,
    };
  } catch (e) {
    await client.query("ROLLBACK");
    // DB write failed after Google created the event — don't leave an orphan invite behind.
    if (event?.eventId)
      calendar.cancelInterviewEvent(event.eventId).catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// --- list (FR-RS-07) ---

export async function listForProgram(programId, actor, bucket) {
  const { query } = await import("../../config/db.js");
  const { rows } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );
  if (!rows[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  const interviews = await repo.listByProgram(programId, bucket);
  return { bucket, interviews };
}

export async function listMine(actor) {
  if (actor.role !== "student") throw err("Students only", "FORBIDDEN", 403);
  const interviews = await repo.listForStudent(actor.id);
  return { interviews };
}

// --- reschedule by provider (FR-RS-07) ---

export async function reschedule(interviewId, actor, input) {
  const iv = await repo.findById(interviewId);
  if (!iv) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);
  assertProvider(iv, actor);

  if (!["scheduled", "reschedule_requested"].includes(iv.status)) {
    throw err(
      `Cannot reschedule in status "${iv.status}"`,
      "INVALID_TRANSITION",
      409,
    );
  }
  if (Date.parse(input.slot_start) < Date.now()) {
    throw err("slot_start must be in the future", "PAST_SLOT");
  }

  const duration =
    (await slotLengthAt(iv.program_id, input.slot_start)) ??
    input.duration_minutes ??
    iv.duration_minutes;
  const conflicts = await repo.findConflicts({
    slotStart: input.slot_start,
    durationMinutes: duration,
    providerId: iv.provider_id,
    studentId: iv.student_id,
    excludeId: iv.id,
  });
  if (conflicts.length > 0) {
    throw err(
      "Time slot conflicts with an existing interview",
      "SLOT_CONFLICT",
      409,
      { conflicts },
    );
  }

  // Move (or, for interviews made before Calendar was connected, create) the Google event first.
  const online = (input.mode ?? iv.mode) === "online";
  let meetLink =
    online && !iv.meet_link ? generateMeetLink() : online ? iv.meet_link : null;
  let calendarEventId = iv.calendar_event_id;
  if (calendar.isConfigured()) {
    const ev = iv.calendar_event_id
      ? await calendar.updateInterviewEvent(iv.calendar_event_id, {
          start: input.slot_start,
          durationMinutes: duration,
          online,
          hasMeet: Boolean(iv.meet_link),
        })
      : await calendar.createInterviewEvent({
          programTitle: iv.program_title,
          student: { email: iv.student_email, name: iv.student_name },
          provider: { email: iv.provider_email, name: iv.provider_name },
          start: input.slot_start,
          durationMinutes: duration,
          online,
          notes: input.notes ?? iv.notes,
        });
    calendarEventId = ev.eventId;
    meetLink = online ? ev.meetLink || iv.meet_link : null;
  }

  const { getClient } = await import("../../config/db.js");
  const client = await getClient();
  try {
    await client.query("BEGIN");
    const updated = await repo.updateInterview(client, iv.id, {
      slot_start: input.slot_start,
      duration_minutes: duration,
      mode: input.mode,
      notes: input.notes,
      status: "scheduled",
      reschedule_note: null,
      proposed_slot_start: null,
      meet_link: meetLink,
      calendar_event_id: calendarEventId,
    });

    const when = formatInAppZone(input.slot_start);
    await notify(client, {
      userId: iv.student_id,
      applicationId: iv.application_id,
      interviewId: iv.id,
      kind: "interview_rescheduled",
      title: `Interview rescheduled — ${iv.program_title}`,
      body:
        `Your interview for "${iv.program_title}" moved to ${when}.` +
        (updated.meet_link ? ` Join: ${updated.meet_link}` : ""),
    });

    await client.query("COMMIT");
    return { interview: updated };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// --- student requests another slot (FR-RS-09) ---

export async function requestSlot(interviewId, actor, input) {
  const iv = await repo.findById(interviewId);
  if (!iv) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);
  if (actor.role !== "student" || Number(iv.student_id) !== actor.id) {
    throw err("Not your interview", "FORBIDDEN", 403);
  }
  if (iv.status !== "scheduled") {
    throw err(
      `Cannot request a slot in status "${iv.status}"`,
      "INVALID_TRANSITION",
      409,
    );
  }
  // Same rule as provider scheduling: a proposed time must be in the future.
  if (Date.parse(input.proposed_slot_start) <= Date.now()) {
    throw err("The proposed time must be in the future", "PAST_SLOT");
  }

  const updated = await repo.updateInterview(
    (await import("../../config/db.js")).pool,
    iv.id,
    {
      status: "reschedule_requested",
      proposed_slot_start: input.proposed_slot_start,
      reschedule_note: input.note ?? null,
    },
  );
  notifyAfterCommit({
    userId: iv.provider_id,
    applicationId: iv.application_id,
    interviewId: iv.id,
    kind: `interview_reschedule_requested:${iv.id}`,
    title: `Reschedule requested — ${iv.student_name || "an applicant"}`,
    body: `${iv.student_name || "The applicant"} asked to move their interview to ${formatInAppZone(input.proposed_slot_start)}.${input.note ? ` Note: ${input.note}` : ""}`,
  });
  return { interview: updated };
}

// --- provider marks outcome (FR-RS-07 no-show / past handling) ---

export async function setStatus(interviewId, actor, input) {
  const iv = await repo.findById(interviewId);
  if (!iv) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);
  assertProvider(iv, actor);

  if (!["scheduled", "reschedule_requested"].includes(iv.status)) {
    throw err(
      `Cannot change status from "${iv.status}"`,
      "INVALID_TRANSITION",
      409,
    );
  }

  const updated = await repo.updateInterview(
    (await import("../../config/db.js")).pool,
    iv.id,
    {
      status: input.status,
      notes: input.notes,
    },
  );
  // A cancelled interview also cancels the Google event (guests are emailed). Completed /
  // no-show keep the event as a record. Best effort — the status change already happened.
  if (input.status === "cancelled") {
    notifyAfterCommit({
      userId: iv.student_id,
      applicationId: iv.application_id,
      interviewId: iv.id,
      kind: `interview_cancelled:${iv.id}`,
      title: `Interview cancelled — ${iv.program_title || "your application"}`,
      body: `Your interview was cancelled by the provider.${input.notes ? ` Note: ${input.notes}` : ""} Your application is still active.`,
    });
  }
  if (
    input.status === "cancelled" &&
    iv.calendar_event_id &&
    calendar.isConfigured()
  ) {
    calendar
      .cancelInterviewEvent(iv.calendar_event_id)
      .catch((e) =>
        console.error("[calendar] cancel failed", iv.id, e.message),
      );
  }
  return { interview: updated };
}
