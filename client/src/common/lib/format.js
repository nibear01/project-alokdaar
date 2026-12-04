/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Locale-aware formatting — ৳ money (lakh/crore grouping), dates,
 *          days-left, Bangla digits. Every screen formats through here.
 */
import i18n from '../i18n/index.js';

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

export function formatNumber(n, decimals = 0) {
  return localDigits(groupIndian(n, decimals));
}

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

export function formatDate(value, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(isBn() ? 'bn-BD' : 'en-GB', opts);
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString(isBn() ? 'bn-BD' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

/** Whole days until a date (negative when past). */
export function daysUntil(value) {
  if (!value) return null;
  return Math.ceil((new Date(value).getTime() - Date.now()) / 86400000);
}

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
