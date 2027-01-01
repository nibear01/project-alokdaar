/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Chronological ordering of academic terms ("2026-spring", "2026-fall"…).
 *          Plain text sorting puts "2026-fall" before "2026-spring"; this mirrors the
 *          server's academic_term_key() (migration 017) so lists and charts agree.
 */
import i18n from '../i18n/index.js';
import { localDigits } from './format.js';






// ============================================================================
// SORT TERMS BY TIME
// ============================================================================
export const SEASONS = ['spring', 'summer', 'fall'];




// "2026-fall" becomes a number (year * 10 + season), so terms can be compared like numbers.
export function termKey(term) {
  const t = String(term || '');
  const year = Number((t.match(/(\d{4})/) || [])[1] || 0);

  const season = /(spring|jan)/i.test(t) ? 1
    : /(summer|may|jun)/i.test(t) ? 2
      : /(fall|autumn|sep)/i.test(t) ? 3
        : /(winter|dec)/i.test(t) ? 4 : 0;

  return year * 10 + season;
}




// CODE SEGMENT 179 - sort any list of results: rows.sort(compareTerms).
/** Oldest first (use `-compareTerms` / reverse for newest first). Ties fall back to created_at. */
export function compareTerms(a, b) {
  return termKey(a.term) - termKey(b.term)
    || String(a.created_at || '').localeCompare(String(b.created_at || ''));
}






// ============================================================================
// READ AND SHOW A TERM
// ============================================================================
/** Split "2026-fall" → { year: '2026', season: 'fall' } for the term picker. */
export function splitTerm(term) {
  const t = String(term || '');
  const year = (t.match(/(\d{4})/) || [])[1] || '';
  const season = SEASONS.find((s) => t.toLowerCase().includes(s)) || '';
  return { year, season };
}




const SEASON_NAMES = {
  en: { spring: 'Spring', summer: 'Summer', fall: 'Fall' },
  bn: { spring: 'স্প্রিং', summer: 'সামার', fall: 'ফল' },
};




/** "2026-spring" → "Spring 2026" / "স্প্রিং ২০২৬". Anything not in that form is shown as typed. */
export function formatTerm(term) {
  const { year, season } = splitTerm(term);
  if (!year || !season) return localDigits(term ?? '');
  const names = SEASON_NAMES[i18n.language === 'bn' ? 'bn' : 'en'];
  return `${names[season]} ${localDigits(year)}`;
}
