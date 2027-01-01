/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Locale-aware formatting — ৳ money (lakh/crore grouping), dates,
 *          days-left, Bangla digits. Every screen formats through here.
 */
import i18n from '../i18n/index.js';






// ============================================================================
// NUMBERS AND BANGLA DIGITS
// ============================================================================
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];




const isBn = () => i18n.language === 'bn';




/** Convert ASCII digits in a string to Bangla digits when locale is bn. */
export function localDigits(value) {
  const s = String(value ?? '');
  return isBn() ? s.replace(/\d/g, (d) => BN_DIGITS[d]) : s;
}




/** 1234567 → "12,34,567" (South-Asian grouping). */
function groupIndian(n, decimals = 0) {
  return Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}




// CODE SEGMENT 176 - show any number: formatNumber(1200).
export function formatNumber(n, decimals = 0) {
  return localDigits(groupIndian(n, decimals));
}






// ============================================================================
// MONEY
// CODE SEGMENT 177 - show any amount: formatTaka(5000).
// ============================================================================
/** ৳ amount, e.g. formatTaka(820000) → "৳8,20,000". */
export function formatTaka(n) {
  return `৳${formatNumber(Math.round(Number(n || 0)))}`;
}




/** Compact ৳ — 4.62 cr / 18.4 L style used in stat cards. */
export function formatTakaShort(n) {
  const v = Number(n || 0);
  if (v >= 1e7) return `৳${localDigits((v / 1e7).toFixed(2))} ${isBn() ? 'কোটি' : 'cr'}`;
  if (v >= 1e5) return `৳${localDigits((v / 1e5).toFixed(1))} ${isBn() ? 'লাখ' : 'L'}`;
  return formatTaka(v);
}






// ============================================================================
// DATES AND TIMES
// ============================================================================
/**
 * Date-times (interviews, deadlines with a clock time) are shown in Bangladesh time, the
 * zone providers enter slots in — the same moment reads the same for everyone, even on
 * a laptop set to another zone.
 */
export const APP_TIME_ZONE = 'Asia/Dhaka';

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;




/** Parse YYYY-MM-DD as a calendar date without UTC timezone shifting (UX-45). */
function parseDateValue(value) {
  if (typeof value === 'string') {
    const m = DATE_ONLY_RE.exec(value.trim());
    if (m) return { date: new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)), dateOnly: true };
  }

  return { date: new Date(value), dateOnly: false };
}




// CODE SEGMENT 178 - show a date: formatDate(row.created_at). With the time: formatDateTime(...).
export function formatDate(value, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '—';
  const { date, dateOnly } = parseDateValue(value);

  return date.toLocaleDateString(isBn() ? 'bn-BD' : 'en-GB', {
    ...opts,
    timeZone: dateOnly ? 'UTC' : (opts.timeZone || APP_TIME_ZONE),
  });
}




// Times use a 12-hour clock with AM/PM ("4:30 PM"), never "16:30".
// Browsers differ on the gap before am/pm (some use a narrow no-break space, U+202F).
const upperAmPm = (s) => s.replace(/[  ]/g, ' ').replace(/\b(am|pm)\b/g, (m) => m.toUpperCase());




export function formatDateTime(value) {
  if (!value) return '—';
  return upperAmPm(new Date(value).toLocaleString(isBn() ? 'bn-BD' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: APP_TIME_ZONE,
  }));
}




/** Clock time only, e.g. "4:30 PM", in Bangladesh time. */
export function formatTime(value) {
  if (!value) return '—';
  return upperAmPm(new Date(value).toLocaleTimeString(isBn() ? 'bn-BD' : 'en-GB', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: APP_TIME_ZONE,
  }));
}




/** A wall-clock 'HH:MM' (24 h, as stored for weekly slots) → "4:30 PM". */
export function formatClock(hhmm) {
  if (!hhmm) return '—';
  const [h, m] = String(hhmm).split(':').map(Number);
  const text = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  return localDigits(text);
}




/** Whole days until a date (negative when past). */
// Useful for "3 days left".
export function daysUntil(value) {
  if (!value) return null;
  return Math.ceil((new Date(value).getTime() - Date.now()) / 86400000);
}






// ============================================================================
// CODES SHOWN TO USERS
// ============================================================================
/** "APP-2026-004812" style id from a numeric application id + date. */
export function appCode(id, date) {
  const year = date ? new Date(date).getFullYear() : new Date().getFullYear();
  return `APP-${year}-${String(id).padStart(6, '0')}`;
}




/**
 * Demo accounts are named "Demo Provider (Shikkha Trust)" — show only the part in
 * brackets. Real names pass through unchanged.
 */
export function displayName(name) {
  if (!name) return '';
  const m = /\(([^)]+)\)/.exec(name);
  return m ? m[1] : name;
}




export function initials(name) {
  return displayName(name).split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}




export function pct(part, whole) {
  const w = Number(whole || 0);
  if (!w) return 0;
  return Math.min(100, Math.round((Number(part || 0) / w) * 100));
}
