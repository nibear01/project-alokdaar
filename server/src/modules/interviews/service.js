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






// ============================================================================
// HELPERS
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}




// Only the provider who owns the programme, or an admin, may continue.
function assertProvider(context, actor) {
  if (!["provider", "admin"].includes(actor.role))
    throw err("Providers and admins only", "FORBIDDEN", 403);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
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






// ============================================================================
// WEEKLY FREE SLOTS
// ============================================================================
// Weekly times are optional: without any, availableSlots() offers office hours by itself.
// Checks in order: owner → doesn't pass midnight → no overlap on that day → save. Each slot has its own length.
// LIVE-EDIT new rule (e.g. no slots on Friday: weekday 5, 0 = Sunday): throw err(message, CODE, 409) before repo.createSlot.
// Two times overlap when startA < endB and startB < endA; that is the clash test below.
export async function addSlot(programId, actor, input) {
  const { query } = await import("../../config/db.js");

  const { rows } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN, VALIDATION_ERROR,
  // SLOT_OVERLAP.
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

  // Ask the database: list slots (repo.listSlots, in repository.js).
  const existing = await repo.listSlots(programId);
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

  // Ask the database: create slot (repo.createSlot, in repository.js).
  const slot = await repo.createSlot(programId, {
    ...input,
    start_time: start,
    end_time: end,
  });

  return { slot };
}




// Database: reads programs.
export async function getSlots(programId, actor) {
  const { query } = await import("../../config/db.js");

  const { rows } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN.
  if (!rows[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  return { slots: await repo.listSlots(programId) };
}




// Database: reads interview_slots, programs.
export async function removeSlot(slotId, actor) {
  const { query } = await import("../../config/db.js");

  const { rows } = await query(
    `SELECT s.*, p.provider_id FROM interview_slots s JOIN programs p ON p.id = s.program_id WHERE s.id = $1`,
    [slotId],
  );

  // Checks. The function stops here with an error if one fails: SLOT_NOT_FOUND, FORBIDDEN.
  if (!rows[0]) throw err("Slot not found", "SLOT_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  await repo.deleteSlot(slotId);
  return { deleted: true };
}






// ============================================================================
// WHICH TIMES ARE STILL FREE?
// ============================================================================
// LIVE-EDIT offer slots further ahead: the dialog asks for 21 days (ScheduleInterviewDialog.jsx); this is the server's maximum.
const MAX_SLOT_RANGE_DAYS = 31;
const MAX_SLOT_RANGE_MS = MAX_SLOT_RANGE_DAYS * 24 * 3600 * 1000;
const BLOCKED_APP_STATUSES = ["rejected", "withdrawn", "approved", "waitlisted", "draft"];






// ============================================================================
// AUTOMATIC OFFICE HOURS (USED WHEN THERE ARE NO WEEKLY TIMES)
// ============================================================================
// LIVE-EDIT automatic interview hours (Dhaka time): used when a programme has no weekly times of its own.
const AUTO_WEEKDAYS = [0, 1, 2, 3, 4]; // Sunday–Thursday (0 = Sunday)
const AUTO_HOURS = [["10:00", "13:00"], ["14:00", "17:00"]]; // lunch break 1–2 PM
const AUTO_NOTICE_MS = 24 * 3600 * 1000; // give the student at least a day's notice
const DEFAULT_MINUTES = 30;




// CODE SEGMENT 395 - a list of start times between an opening and a closing hour.
/**
 * Office-hour start times on one day, back to back: 10:00, 10:30, … for 30-minute interviews.
 * Any length works: starts are rounded up to 5 minutes (37 min → 10:00, 10:40, …), and one
 * too long for a half day may run through lunch.
 */
function autoTimesFor(date, minutes) {
  if (!AUTO_WEEKDAYS.includes(weekdayOf(date))) return [];
  const step = Math.ceil(minutes / 5) * 5;


  const startsIn = ([open, close]) => {
    const starts = [];
    let start = open;
    let end = addMinutesToTime(start, minutes);

    while (end && end <= close) {
      starts.push({ start_time: start, duration_minutes: minutes, id: null });
      start = addMinutesToTime(start, step);
      end = start && addMinutesToTime(start, minutes);
    }

    return starts;
  };


  const starts = AUTO_HOURS.flatMap(startsIn);
  if (starts.length > 0) return starts;
  return startsIn([AUTO_HOURS[0][0], AUTO_HOURS.at(-1)[1]]);
}




// CODE SEGMENT 396 - the "do these two times clash?" check for any booking.
/** Two time ranges overlap when each one starts before the other ends. */
function overlaps(startMs, minutes, busy) {
  const busyStart = new Date(busy.slot_start).getTime();

  return (
    startMs < busyStart + Number(busy.duration_minutes) * 60_000 &&
    busyStart < startMs + minutes * 60_000
  );
}






// ============================================================================
// LIST THE FREE TIMES
// ============================================================================
/**
 * Free interview times. The provider doesn't have to set anything up:
 *   source "weekly" — the programme's own weekly times, if it has any that are still free
 *   source "auto"   — otherwise office hours (AUTO_WEEKDAYS / AUTO_HOURS)
 * Past times and times that clash with the provider's or student's interviews are left out.
 */
// A weekly time is only "Sunday 16:30", so it is turned into real dates here. Times that are
// in the past or already taken are left out.
export async function availableSlots(
  programId,
  actor,
  { from, to, duration_minutes, excludeId, exclude_id, studentId, student_id, application_id } = {},
) {
  const { query } = await import("../../config/db.js");

  const { rows: prog } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN.
  if (!prog[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(prog[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }

  const fromMs = from ? Date.parse(from) : Date.now();
  const rawToMs = to ? Date.parse(to) : fromMs + 14 * 24 * 3600 * 1000;

  // Cap date range to MAX_SLOT_RANGE_DAYS (31 days) to prevent unbounded expansion.
  const toMs = Math.min(rawToMs, fromMs + MAX_SLOT_RANGE_MS);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) {
    return { source: "auto", slots: [] };
  }

  let resolvedStudentId = studentId ?? student_id ?? null;

  if (resolvedStudentId == null && application_id != null) {
    const { rows: appRows } = await query(
      `SELECT student_id FROM applications WHERE id = $1 AND program_id = $2`,
      [application_id, programId],
    );

    if (appRows[0]) resolvedStudentId = Number(appRows[0].student_id);
  }

  // Ask the database: list slots (repo.listSlots, in repository.js).
  const templates = await repo.listSlots(programId);

  // One query for the whole range, then compare in memory.
  const busy = await repo.findBusy({
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs + 24 * 3600 * 1000).toISOString(),
    providerId: Number(prog[0].provider_id),
    studentId: resolvedStudentId ?? -1,
    excludeId: excludeId ?? exclude_id ?? null,
  });


  // Times are wall-clock times in the app's zone (Dhaka): walk the local calendar days and
  // convert each one to the real instant. Reading them as UTC shifted every interview by
  // the zone offset (16:30 → 22:30 in Dhaka).
  const expand = (timesFor, earliestMs) => {
    const found = [];
    const lastDate = zonedDate(toMs);

    for (let date = zonedDate(fromMs); date <= lastDate; date = addDays(date, 1)) {
      // Do this for every slot in `timesFor(date`.
      for (const slot of timesFor(date)) {
        const startMs = zonedToDate(date, String(slot.start_time)).getTime();
        const minutes = Number(duration_minutes ?? slot.duration_minutes);
        if (startMs < fromMs || startMs >= toMs || startMs < earliestMs) continue;
        if (busy.some((b) => overlaps(startMs, minutes, b))) continue;

        found.push({
          slot_start: new Date(startMs).toISOString(),
          duration_minutes: minutes,
          template_id: slot.id,
        });
      }
    }

    return found.sort((a, b) => Date.parse(a.slot_start) - Date.parse(b.slot_start));
  };


  const weekly = expand(
    (date) => templates.filter((t) => t.weekday === weekdayOf(date)),
    Date.now(),
  );

  if (weekly.length > 0) return { source: "weekly", slots: weekly };

  // The answer that is sent back.
  return {
    source: "auto",
    slots: expand(
      (date) => autoTimesFor(date, duration_minutes ?? DEFAULT_MINUTES),
      Date.now() + AUTO_NOTICE_MS,
    ),
  };
}




/** Length of the weekly slot that starts at `slotStart`, or null if no slot does. */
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






// ============================================================================
// SCHEDULE AN INTERVIEW
// CODE SEGMENT 397 - a booking: lock the people involved, check for conflicts inside the transaction, then insert.
//          Without the lock two people could book the same time.
// ============================================================================
// Checks in order: owner → shortlisted → in the future → no live interview yet (INTERVIEW_EXISTS) → no clash (SLOT_CONFLICT).
// LIVE-EDIT allow interviews for another status: change the context.status check below. (BLOCKED_APP_STATUSES above is the matching list for rescheduling.)
export async function schedule(applicationId, actor, input) {
  const context = await repo.findContext(applicationId);

  // Checks. The function stops here with an error if one fails: APPLICATION_NOT_FOUND, INVALID_APPLICATION_STATUS,
  // PAST_SLOT, INTERVIEW_EXISTS, SLOT_CONFLICT.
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

  // The length the provider chose wins; without one, use the weekly slot's own length.
  const duration =
    input.duration_minutes ??
    (await slotLengthAt(context.program_id, input.slot_start)) ??
    DEFAULT_MINUTES;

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

  // Ask the database: find conflicts (repo.findConflicts, in repository.js).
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
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query("BEGIN");

    // Lock the application row + serialize provider/student bookings to close TOCTOU double-booking races.
    const locked = await repo.findContextForUpdate(client, applicationId);
    if (!locked) throw err("Application not found", "APPLICATION_NOT_FOUND", 404);

    // Checks. The function stops here with an error if one fails: INVALID_APPLICATION_STATUS, INTERVIEW_EXISTS,
    // SLOT_CONFLICT.
    if (locked.status !== "shortlisted") {
      throw err(
        `Interviews can only be scheduled for shortlisted applications (current: ${locked.status})`,
        "INVALID_APPLICATION_STATUS",
        409,
      );
    }

    await repo.lockParticipants(client, locked.provider_id, locked.student_id);

    // Ask the database: find active for application (repo.findActiveForApplication, in repository.js).
    const lockedActive = await repo.findActiveForApplication(applicationId, client);

    if (lockedActive) {
      throw err(
        `This applicant already has an interview on ${formatInAppZone(lockedActive.slot_start)}. Use Reschedule to move it.`,
        "INTERVIEW_EXISTS",
        409,
        { interview_id: Number(lockedActive.id), slot_start: lockedActive.slot_start },
      );
    }

    // Ask the database: find conflicts (repo.findConflicts, in repository.js).
    const lockedConflicts = await repo.findConflicts({
      slotStart: input.slot_start,
      durationMinutes: duration,
      providerId: locked.provider_id,
      studentId: locked.student_id,
      client,
    });

    if (lockedConflicts.length > 0) {
      throw err(
        "Time slot conflicts with an existing interview",
        "SLOT_CONFLICT",
        409,
        { conflicts: lockedConflicts },
      );
    }

    const meetLink = event
      ? event.meetLink
      : online
        ? generateMeetLink()
        : null;

    const normalizedNotes = input.notes === "" ? null : input.notes;

    // Ask the database: create interview (repo.createInterview, in repository.js).
    const interview = await repo.createInterview(client, {
      programId: locked.program_id,
      applicationId,
      slotStart: input.slot_start,
      durationMinutes: duration,
      mode: input.mode,
      meetLink,
      notes: normalizedNotes,
      createdBy: actor.id,
      calendarEventId: event?.eventId,
    });

    const when = formatInAppZone(input.slot_start);

    // Tell the user with a notification.
    await notify(client, {
      userId: locked.student_id,
      applicationId,
      interviewId: interview.id,
      kind: "interview_scheduled",
      title: `Interview scheduled — ${locked.program_title}`,
      body:
        `Your interview for "${locked.program_title}" is on ${when} (${input.mode}).` +
        (meetLink ? ` Join: ${meetLink}` : ""),
    });

    // Everything worked: save it.
    await client.query("COMMIT");

    return {
      interview,
      meet_link: meetLink,
      calendar: event ? "google" : "placeholder",
      calendar_link: event?.htmlLink ?? null,
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});

    // DB write or locked re-check failed after Google created the event — don't leave an orphan invite behind.
    if (event?.eventId)
      calendar.cancelInterviewEvent(event.eventId).catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// --- list (FR-RS-07) ---






// ============================================================================
// INTERVIEW LISTS
// ============================================================================
export async function listForProgram(programId, actor, bucket) {
  const { query } = await import("../../config/db.js");

  const { rows } = await query(
    `SELECT provider_id FROM programs WHERE id = $1`,
    [programId],
  );

  // Checks. The function stops here with an error if one fails: PROGRAM_NOT_FOUND, FORBIDDEN.
  if (!rows[0]) throw err("Program not found", "PROGRAM_NOT_FOUND", 404);
  if (actor.role === "provider" && Number(rows[0].provider_id) !== actor.id) {
    throw err("Not your program", "FORBIDDEN", 403);
  }
  const interviews = await repo.listByProgram(programId, bucket);
  return { bucket, interviews };
}




export async function listMine(actor) {
  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (actor.role !== "student") throw err("Students only", "FORBIDDEN", 403);
  const interviews = await repo.listForStudent(actor.id);
  return { interviews };
}

// --- reschedule by provider (FR-RS-07) ---






// ============================================================================
// PROVIDER MOVES AN INTERVIEW
// ============================================================================
export async function reschedule(interviewId, actor, input) {
  const iv = await repo.findById(interviewId);

  // Checks. The function stops here with an error if one fails: INTERVIEW_NOT_FOUND, INVALID_APPLICATION_STATUS,
  // INVALID_TRANSITION, PAST_SLOT, SLOT_CONFLICT.
  if (!iv) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);
  assertProvider(iv, actor);

  if (BLOCKED_APP_STATUSES.includes(iv.application_status)) {
    throw err(
      `Cannot reschedule interview for an application in status "${iv.application_status}"`,
      "INVALID_APPLICATION_STATUS",
      409,
    );
  }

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
    input.duration_minutes ??
    (await slotLengthAt(iv.program_id, input.slot_start)) ??
    iv.duration_minutes;

  // Ask the database: find conflicts (repo.findConflicts, in repository.js).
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
  const normalizedNotes =
    input.notes === undefined ? undefined : input.notes === "" ? null : input.notes;
  let meetLink =
    online && !iv.meet_link ? generateMeetLink() : online ? iv.meet_link : null;
  let calendarEventId = iv.calendar_event_id;
  let createdNewEventId = null;
  let movedEventId = null;

  if (calendar.isConfigured()) {
    let ev = null;

    if (iv.calendar_event_id) {
      try {
        ev = await calendar.updateInterviewEvent(iv.calendar_event_id, {
          start: input.slot_start,
          durationMinutes: duration,
          online,
          hasMeet: Boolean(iv.meet_link),
        });

        movedEventId = iv.calendar_event_id;
      } catch (e) {
        // Someone deleted the event in Google Calendar: make a new one instead of blocking the move.
        if (![404, 410].includes(e.details?.status)) throw e;
      }
    }

    if (!ev) {
      ev = await calendar.createInterviewEvent({
        programTitle: iv.program_title,
        student: { email: iv.student_email, name: iv.student_name },
        provider: { email: iv.provider_email, name: iv.provider_name },
        start: input.slot_start,
        durationMinutes: duration,
        online,
        notes: normalizedNotes !== undefined ? normalizedNotes : iv.notes,
      });

      createdNewEventId = ev.eventId;
    }

    calendarEventId = ev.eventId;

    // Keep the old link only if its event still exists; an old placeholder link opens no meeting.
    meetLink = online ? ev.meetLink || (movedEventId ? iv.meet_link : null) : null;
  }

  const { getClient } = await import("../../config/db.js");
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query("BEGIN");
    const locked = await repo.findByIdForUpdate(client, interviewId);
    if (!locked) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);

    // Checks. The function stops here with an error if one fails: INVALID_APPLICATION_STATUS, INVALID_TRANSITION,
    // SLOT_CONFLICT.
    if (BLOCKED_APP_STATUSES.includes(locked.application_status)) {
      throw err(
        `Cannot reschedule interview for an application in status "${locked.application_status}"`,
        "INVALID_APPLICATION_STATUS",
        409,
      );
    }

    if (!["scheduled", "reschedule_requested"].includes(locked.status)) {
      throw err(
        `Cannot reschedule in status "${locked.status}"`,
        "INVALID_TRANSITION",
        409,
      );
    }

    // Ask the database: lock participants (repo.lockParticipants, in repository.js).
    await repo.lockParticipants(client, locked.provider_id, locked.student_id);

    const lockedConflicts = await repo.findConflicts({
      slotStart: input.slot_start,
      durationMinutes: duration,
      providerId: locked.provider_id,
      studentId: locked.student_id,
      excludeId: locked.id,
      client,
    });

    if (lockedConflicts.length > 0) {
      throw err(
        "Time slot conflicts with an existing interview",
        "SLOT_CONFLICT",
        409,
        { conflicts: lockedConflicts },
      );
    }

    // Ask the database: update interview (repo.updateInterview, in repository.js).
    const updated = await repo.updateInterview(client, locked.id, {
      slot_start: input.slot_start,
      duration_minutes: duration,
      mode: input.mode,
      notes: normalizedNotes,
      status: "scheduled",
      reschedule_note: null,
      proposed_slot_start: null,
      meet_link: meetLink,
      calendar_event_id: calendarEventId,
    });

    const when = formatInAppZone(input.slot_start);

    // Tell the user with a notification.
    await notify(client, {
      userId: locked.student_id,
      applicationId: locked.application_id,
      interviewId: locked.id,
      kind: "interview_rescheduled",
      title: `Interview rescheduled — ${locked.program_title}`,
      body:
        `Your interview for "${locked.program_title}" moved to ${when}.` +
        (updated.meet_link ? ` Join: ${updated.meet_link}` : ""),
    });

    // Everything worked: save it.
    await client.query("COMMIT");

    return {
      interview: updated,
      calendar: calendar.isConfigured() ? "google" : "placeholder",
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});

    // The move wasn't saved, so put the Google event back to the time we still show.
    if (movedEventId) {
      calendar
        .updateInterviewEvent(movedEventId, {
          start: iv.slot_start,
          durationMinutes: iv.duration_minutes,
          online: iv.mode === "online",
          hasMeet: Boolean(meetLink),
        })
        .catch((e2) => console.error("[calendar] move back failed", iv.id, e2.message));
    }

    // If reschedule created a brand-new Google Calendar event and the DB rolled back, clean it up.
    if (createdNewEventId) {
      calendar.cancelInterviewEvent(createdNewEventId).catch(() => {});
    }
    throw e;
  } finally {
    client.release();
  }
}

// --- student requests another slot (FR-RS-09) ---






// ============================================================================
// STUDENT ASKS FOR ANOTHER TIME
// ============================================================================
export async function requestSlot(interviewId, actor, input) {
  const { getClient } = await import("../../config/db.js");
  const client = await getClient();
  let iv;
  let updated;

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query("BEGIN");

    const locked = await client.query(
      `SELECT iv.id, iv.status, iv.application_id, p.provider_id, a.student_id, a.status AS application_status,
              u.name AS student_name
       FROM interviews iv
       JOIN applications a ON a.id = iv.application_id
       JOIN programs p ON p.id = iv.program_id
       JOIN users u ON u.id = a.student_id
       WHERE iv.id = $1
       FOR UPDATE OF iv`,
      [interviewId],
    );

    iv = locked.rows[0];

    // Checks. The function stops here with an error if one fails: INTERVIEW_NOT_FOUND, FORBIDDEN,
    // INVALID_APPLICATION_STATUS, INVALID_TRANSITION, PAST_SLOT.
    if (!iv) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);
    if (actor.role !== "student" || Number(iv.student_id) !== actor.id) {
      throw err("Not your interview", "FORBIDDEN", 403);
    }

    if (BLOCKED_APP_STATUSES.includes(iv.application_status)) {
      throw err(
        `Cannot request another slot for an application in status "${iv.application_status}"`,
        "INVALID_APPLICATION_STATUS",
        409,
      );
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

    updated = await repo.updateInterview(client, iv.id, {
      status: "reschedule_requested",
      proposed_slot_start: input.proposed_slot_start,
      reschedule_note: input.note ?? null,
    });

    // Everything worked: save it.
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  // Tell the user, but only after the data is really saved.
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






// ============================================================================
// INTERVIEW RESULT
// CODE SEGMENT 398 - mark something as completed / no-show / cancelled.
// ============================================================================
export async function setStatus(interviewId, actor, input) {
  const iv = await repo.findById(interviewId);

  // Checks. The function stops here with an error if one fails: INTERVIEW_NOT_FOUND, INVALID_TRANSITION.
  if (!iv) throw err("Interview not found", "INTERVIEW_NOT_FOUND", 404);
  assertProvider(iv, actor);

  if (!["scheduled", "reschedule_requested"].includes(iv.status)) {
    throw err(
      `Cannot change status from "${iv.status}"`,
      "INVALID_TRANSITION",
      409,
    );
  }

  // Ask the database: update interview (repo.updateInterview, in repository.js).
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
    // Tell the user, but only after the data is really saved.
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
