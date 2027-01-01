/**
 * OWNER: Common (shared by all members)
 * PURPOSE: One notification row, shared by the header bell panel and the
 *          Notification Center so both look and behave the same:
 *          coloured icon per type, bold + amber dot while unread, readable
 *          message (raw "2026-12-12 00:55 UTC" → local time, "Join: https://…"
 *          → a Join button), relative time ("5 min ago"), and a hover action to
 *          mark read / unread without opening it. Also: day grouping and
 *          collapsing of repeated notifications.
 */
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon.jsx';
import { cx } from '../components/ui.jsx';
import { formatDateTime, formatTime, localDigits } from '../lib/format.js';
import i18n from '../i18n/index.js';
import { notificationLook } from './targets.js';






// ============================================================================
// COLOURS AND FILTER NAMES
// ============================================================================
export const TONES = {
  good: 'bg-leaf/15 text-leaf',
  bad: 'bg-danger/10 text-danger',
  warn: 'bg-amber/25 text-amber-ink',
  info: 'bg-info-soft text-info',
};




/** Filter chips, in display order (server categories). */
export const CATEGORIES = [
  ['applications', 'clipboard'],
  ['interviews', 'calendar'],
  ['documents', 'file'],
  ['money', 'wallet'],
  ['support', 'lifebuoy'],
];




const locale = () => (i18n.language === 'bn' ? 'bn-BD' : 'en-GB');




const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };






// ============================================================================
// TIME TEXT ("5 MIN AGO")
// CODE SEGMENT 181 - show "2 hours ago" anywhere.
// ============================================================================
/** "just now" · "5 min ago" · "3 hours ago" · "Yesterday, 14:02" · "Mon, 09:15" · "3 Dec 2026". */
export function formatRelative(value) {
  if (!value) return '';
  const date = new Date(value);
  const diff = (Date.now() - date.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (diff < 60) return rtf.format(0, 'second');
  if (diff < 3600) return rtf.format(-Math.floor(diff / 60), 'minute');
  const days = Math.round((startOfDay(Date.now()) - startOfDay(date)) / 86400000);
  const time = formatTime(date); // 12-hour with AM/PM, Bangladesh time
  if (days === 0) return rtf.format(-Math.floor(diff / 3600), 'hour');
  if (days === 1) return `${rtf.format(-1, 'day')}, ${time}`;
  if (days < 7) return `${date.toLocaleDateString(locale(), { weekday: 'short' })}, ${time}`;
  return date.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
}




/** today | yesterday | week | earlier */
export function dayBucket(value) {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(value)) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return 'week';
  return 'earlier';
}






// ============================================================================
// CLEAN THE MESSAGE TEXT
// ============================================================================
const URL_RE = /(?:\s*(?:Join|Link|Meet)\s*:\s*|:\s+)?(https?:\/\/\S+?)([.,)]?)(?=\s|$)/i;
const ISO_RE = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::\d{2})?\s*UTC(?:\s*\(UTC\))?/g;
const MEETING_HOST_RE = /^https?:\/\/(?:meet\.google\.com|(?:[\w-]+\.)?zoom\.us|teams\.microsoft\.com|meet\.jit\.si)\b/i;




/** True only for actual video-meeting links or interview notifications (N15). */
export function isMeetingLink(url, kind) {
  if (!url) return false;
  if (MEETING_HOST_RE.test(url)) return true;
  const k = String(kind || '').split(':')[0];
  return k.startsWith('interview');
}




/** Server text → { text, link, isMeeting }: UTC stamps become local time, a URL becomes a button. */
export function cleanBody(body, kind) {
  if (!body) return { text: '', link: null, isMeeting: false };
  let link = null;
  let text = body.replace(URL_RE, (_, url, punct) => { link = url; return punct === '.' ? '.' : ''; });
  text = text.replace(ISO_RE, (_, d, t) => formatDateTime(`${d}T${t}:00Z`));
  text = text.replace(/\s+\./g, '.').replace(/\s{2,}/g, ' ').replace(/:\s*$/, '').trim();
  return { text, link, isMeeting: isMeetingLink(link, kind) };
}






// ============================================================================
// GROUP THE LIST
// ============================================================================
/**
 * Newest-first list → [{ ...latest, ids, count }]: the same title on the same
 * day collapses into one row ("×2"). Unread if any copy is unread.
 */
export function collapse(items) {
  const out = [];

  for (const n of items) {
    const prev = out[out.length - 1];

    if (prev && prev.title === n.title && startOfDay(prev.created_at) === startOfDay(n.created_at)) {
      prev.ids.push(n.id);
      prev.count += 1;
      if (!n.read_at) prev.read_at = null;
    } else {
      out.push({ ...n, ids: [n.id], count: 1 });
    }
  }

  return out;
}




/** [[bucket, rows], …] in order, empty buckets dropped. */
export function groupByDay(rows) {
  const order = ['today', 'yesterday', 'week', 'earlier'];
  const map = Object.fromEntries(order.map((k) => [k, []]));
  rows.forEach((r) => map[dayBucket(r.created_at)].push(r));
  return order.filter((k) => map[k].length).map((k) => [k, map[k]]);
}






// ============================================================================
// ONE ROW
// ============================================================================
/**
 * @param n           a (possibly collapsed) notification
 * @param compact     bell panel: one-line message, smaller icon
 * @param onOpen      (n) => void — open the related screen (marks read)
 * @param onToggleRead (n) => void — mark read / unread without opening
 */
export default function NotificationItem({ n, compact = false, onOpen, onToggleRead }) {
  const { t } = useTranslation();
  const look = notificationLook(n.kind);
  const unread = !n.read_at;
  const { text, link, isMeeting } = cleanBody(n.body, n.kind);


  // What is shown on the screen.
  return (
    <li className={cx('group relative flex items-start gap-3 transition-colors',
      compact ? 'px-4 py-3' : 'px-5 py-4',
      unread ? 'bg-sage-soft/45 hover:bg-sage-soft/70' : 'hover:bg-cream/70')}>

      {/* Whole row opens the notification; inner controls sit above this button. */}
      <button type="button" onClick={() => onOpen(n)} className="absolute inset-0 z-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-leaf"
        aria-label={`${n.title}${unread ? ` — ${t('notifications:unread')}` : ''}`} />
      {unread && <span className="absolute inset-y-0 left-0 w-1 bg-amber" aria-hidden />}

      <span className={cx('pointer-events-none relative flex shrink-0 items-center justify-center rounded-full',
        compact ? 'mt-0.5 h-8 w-8' : 'h-10 w-10', TONES[look.tone])}>
        <Icon name={look.icon} className={compact ? 'h-4 w-4' : 'h-[18px] w-[18px]'} />
      </span>

      <div className="pointer-events-none relative min-w-0 flex-1">
        <p className={cx('text-sm leading-snug', unread ? 'font-semibold text-forest' : 'font-medium text-forest/85', compact && 'line-clamp-2')}>
          {n.title}
          {n.count > 1 && <span className="ml-1.5 rounded-full bg-forest/10 px-1.5 py-px align-middle text-[10px] font-bold text-forest/70">×{localDigits(n.count)}</span>}
        </p>
        {text && <p className={cx('mt-0.5 text-xs leading-relaxed text-muted', compact ? 'line-clamp-1' : 'line-clamp-2')}>{text}</p>}

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <time dateTime={n.created_at} title={formatDateTime(n.created_at)} className={cx('text-[11px]', unread ? 'font-medium text-leaf' : 'text-muted')}>
            {formatRelative(n.created_at)}
          </time>

          {/* The part that shows "Join meeting" / "Open". Only if `link`. */}
          {link && (
            <a href={link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
              className={cx(
                'pointer-events-auto relative z-10 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                isMeeting ? 'bg-forest text-white hover:bg-forest/90' : 'border border-line bg-surface text-forest hover:bg-cream',
              )}>
              <Icon name={isMeeting ? 'video' : 'link'} className="h-3 w-3" /> {isMeeting ? t('notifications:join') : t('actions.open')}
            </a>
          )}
        </div>
      </div>

      <div className="relative z-10 flex shrink-0 flex-col items-end gap-2">
        {/* Two versions: the first if `unread`, otherwise the second. */}
        {unread
          ? <span className="mt-1.5 h-2.5 w-2.5 rounded-full bg-amber ring-4 ring-amber/20 group-hover:hidden" aria-hidden />
          : <span className="h-2.5 w-2.5 group-hover:hidden" aria-hidden />}

        {/* Button "Mark as read" / "Mark as unread": runs onToggleRead(). Only if `onToggleRead`. */}
        {onToggleRead && (
          <button type="button" onClick={(e) => { e.stopPropagation(); onToggleRead(n); }}
            title={unread ? t('notifications:markRead') : t('notifications:markUnread')}
            aria-label={unread ? t('notifications:markRead') : t('notifications:markUnread')}
            className="hidden rounded-full p-1.5 text-muted hover:bg-surface hover:text-forest focus:flex group-hover:flex">
            <Icon name={unread ? 'check' : 'mail'} className="h-4 w-4" />
          </button>
        )}
      </div>
    </li>
  );
}
