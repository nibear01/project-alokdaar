// ============================================================================
// TIME ZONE HELPERS USED IN THIS FILE
// ============================================================================
/**
 * Wall-clock time in the app's time zone (APP_TIMEZONE, default Asia/Dhaka).
 *
 * Providers enter interview slots as local times ("Sunday 16:30"). The server runs in UTC
 * (Render), so those times must be converted with the app zone, never read as UTC —
 * reading "16:30" as 16:30Z shows up as 22:30 in Dhaka.
 */
export const APP_TIME_ZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';




const partsFormatter = (tz) => new Intl.DateTimeFormat('en-US', {
  timeZone: tz, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});




function zoneParts(ms, tz) {
  const p = Object.fromEntries(partsFormatter(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` };
}




/** Offset of `tz` from UTC at instant `ms`, in milliseconds (Dhaka: +6h). */
function offsetMs(ms, tz) {
  const { date, time } = zoneParts(ms, tz);
  return Date.parse(`${date}T${time}Z`) - Math.floor(ms / 1000) * 1000;
}






// ============================================================================
// CONVERT BETWEEN DHAKA TIME AND REAL TIME
// ============================================================================
// Rule: times are stored in UTC and converted only here, using Asia/Dhaka (+6 h). 16:30 in Dhaka is saved as 10:30Z.
/** 'YYYY-MM-DD' + 'HH:MM[:SS]' in `tz` → Date (the real instant). DST-safe. */
export function zonedToDate(date, time, tz = APP_TIME_ZONE) {
  const asUtc = Date.parse(`${date}T${time.length === 5 ? `${time}:00` : time}Z`);
  let guess = asUtc - offsetMs(asUtc, tz);
  const corrected = asUtc - offsetMs(guess, tz); // second pass when an offset change sits in between
  if (corrected !== guess) guess = corrected;
  return new Date(guess);
}




/** Calendar date ('YYYY-MM-DD') of instant `ms` in `tz`. */
export function zonedDate(ms, tz = APP_TIME_ZONE) {
  return zoneParts(ms, tz).date;
}






// ============================================================================
// DATE MATHS
// ============================================================================
/** Weekday (0 = Sunday) of a 'YYYY-MM-DD' calendar date. */
export function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}




// CODE SEGMENT 354 - "7 days later" or a due date.
/** 'YYYY-MM-DD' plus n days. */
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}




/** 'HH:MM' + minutes → 'HH:MM' (null if it runs past midnight). */
export function addMinutesToTime(time, minutes) {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + Number(minutes);
  if (total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}






// ============================================================================
// DATE TEXT FOR MESSAGES
// CODE SEGMENT 355 - show a date in an email or notification.
// ============================================================================
/** Human time for messages, e.g. "Sun, 14 Dec 2026, 4:30 PM (Dhaka time)" — 12-hour, AM/PM. */
export function formatInAppZone(value, tz = APP_TIME_ZONE) {
  const text = new Date(value).toLocaleString('en-GB', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h12',
  })
    // Node/ICU versions differ: some put a narrow no-break space (U+202F) before am/pm.
    .replace(/[  ]/g, ' ')
    .replace(/\b(am|pm)\b/g, (m) => m.toUpperCase());

  const city = tz.split('/').pop().replace(/_/g, ' ');
  return `${text} (${city} time)`;
}
