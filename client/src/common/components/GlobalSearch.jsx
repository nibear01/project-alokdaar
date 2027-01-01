/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Header search with live results as you type.
 *   - Pages: the role's own sidebar destinations (matched on their label).
 *   - Student: open scholarships (GET /discovery/programs?search=…).
 *   - Provider/admin: their programmes (GET /programs, filtered here) → review queue.
 *   Keyboard: ↑/↓ to move, Enter to open, Esc to close. Enter with nothing
 *   highlighted runs the full scholarship search (students).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';
import { displayName, formatTaka } from '../lib/format.js';






// ============================================================================
// SEARCH BOX IN THE HEADER
// ============================================================================
const MAX_PAGES = 4;
const MAX_ITEMS = 5;




export default function GlobalSearch({ role, nav, navIcons }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const listId = useId();
  const box = useRef(null);
  const inputRef = useRef(null);
  const triggerRef = useRef(null);
  // Remembered while the page is open (changing one redraws it): q, open, mobileOpen, revealX.
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [revealX, setRevealX] = useState(0);
  const restoreFocus = useRef(false);
  // Remembered while the page is open (changing one redraws it): active, items, loading.
  const [active, setActive] = useState(-1);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  // Loaded once and then filtered here, so typing does not send a request each time.
  const programmes = useRef(null); // provider/admin: fetched once, filtered locally
  const base = role === 'admin' ? '/admin' : '/provider';

  const term = q.trim().toLowerCase();

  const pages = term
    ? nav.filter((n) => t(`nav.${n.key}`).toLowerCase().includes(term)).slice(0, MAX_PAGES)
      .map((n) => ({ kind: 'page', id: n.to, label: t(`nav.${n.key}`), icon: navIcons[n.key] || 'grid', to: n.to }))
    : [];

  const results = [...pages, ...items];



  // ==========================================================================
  // SEARCH WHILE TYPING
  // CODE SEGMENT 149 - a live search: wait a moment after the last key (debounce) before asking the server.
  // ==========================================================================
  // Fetch matching scholarships / programmes, debounced.
  useEffect(() => {
    if (term.length < 2) { setItems([]); setLoading(false); return undefined; }
    let alive = true;
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        let found;

        if (role === 'student') {
          const res = await api('/discovery/programs', { query: { search: term, limit: MAX_ITEMS } });

          found = (res.items || []).slice(0, MAX_ITEMS).map((p) => ({
            kind: 'item', id: `p${p.id}`, label: p.title, icon: 'graduation',
            meta: `${displayName(p.provider_name)} · ${formatTaka(p.amount_per_student)}`, to: `/student/scholarships/${p.id}`,
          }));
        } else if (role === 'donor') {
          found = []; // donors search pages only; campaigns are on /donate
        } else {
          // Load the programmes once, then search in the browser.
          if (!programmes.current) {
            const res = await api('/programs', { query: role === 'admin' ? { limit: 100 } : { mine: true, limit: 100 } });
            programmes.current = res.programs || res.items || [];
          }

          found = programmes.current
            .filter((p) => `${p.title} ${p.location_district || ''}`.toLowerCase().includes(term))
            .slice(0, MAX_ITEMS)
            .map((p) => ({
              kind: 'item', id: `p${p.id}`, label: p.title, icon: 'layers',
              meta: `${t(`status.${p.status}`, { defaultValue: p.status })}${p.location_district ? ` · ${p.location_district}` : ''}`,
              to: `${base}/review/${p.id}`,
            }));
        }

        if (alive) setItems(found);
      } catch {
        if (alive) setItems([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, 250);

    return () => { alive = false; clearTimeout(timer); };
  }, [term, role, base, t]);


  // Runs when the page opens and when term changes.
  useEffect(() => { setActive(-1); }, [term]);


  // Close when clicking elsewhere.
  useEffect(() => {
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);



  // ==========================================================================
  // OPEN A RESULT, KEYBOARD, PHONE VIEW
  // ==========================================================================
  // Close the search and open the chosen page.
  const go = (to) => {
    setOpen(false);
    setMobileOpen(false);
    setQ('');
    navigate(to);
  };


  // Keyboard: arrows move, Enter opens, Escape closes.
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
    else if (e.key === 'Escape') {
      if (open) setOpen(false);
      else if (mobileOpen) closeMobile();
      else e.currentTarget.blur();
    }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && results[active]) go(results[active].to);
      else if (role === 'student' && term) go(`/student/scholarships?search=${encodeURIComponent(q.trim())}`);
      else if (results[0]) go(results[0].to);
    }
  };


  const showPanel = open && term.length > 0;
  const placeholder = t(role === 'student' ? 'shell.searchStudent' : role === 'donor' ? 'shell.searchDonor' : 'shell.searchProvider');


  const openMobile = () => {
    const r = triggerRef.current.getBoundingClientRect();
    setRevealX(r.left + r.width / 2); // the field opens outward from the icon
    setMobileOpen(true);
  };


  const closeMobile = () => {
    restoreFocus.current = true;
    setOpen(false);
    setMobileOpen(false);
  };


  // While the field covers the header, the controls underneath can't take focus.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const covered = [...box.current.parentElement.children].filter((el) => el !== box.current);
    covered.forEach((el) => el.setAttribute('inert', ''));
    inputRef.current?.focus();

    return () => {
      covered.forEach((el) => el.removeAttribute('inert'));
      if (restoreFocus.current) triggerRef.current?.focus();
      restoreFocus.current = false;
    };
  }, [mobileOpen]);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Button "Open search": runs openMobile(). Only on small screens (phones). */}
      <button
        ref={triggerRef}
        type="button"
        aria-label={t('nav.openSearch')}
        aria-expanded={mobileOpen}
        onClick={openMobile}
        className="flex h-10 w-10 items-center justify-center rounded-full border border-control/40 bg-cream/60 text-forest hover:bg-cream sm:hidden"
      >
        <Icon name="search" className="h-4 w-4" />
      </button>

      <div
        ref={box}
        style={mobileOpen ? { '--sx': `${revealX}px` } : undefined}
        className={cx(
          'flex-1 sm:relative sm:inset-auto sm:z-auto sm:block sm:h-auto sm:max-w-sm sm:transition-[max-width] sm:duration-[var(--motion-base)] sm:ease-[var(--ease-out)] sm:focus-within:max-w-lg sm:bg-transparent sm:p-0 sm:shadow-none',
          mobileOpen
            ? 'search-reveal fixed inset-x-0 top-0 z-50 flex h-16 items-center gap-2 bg-surface px-4 shadow-md'
            : 'hidden',
        )}
      >
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

          {/* Search box. */}
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            aria-label={t('actions.search')}
            placeholder={placeholder}
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className="w-full rounded-full border border-control/60 bg-cream/60 py-2 pl-10 pr-4 text-base placeholder:text-muted focus:border-leaf focus:outline-none sm:text-sm"
          />
        </div>

        {/* Button "Close search": runs closeMobile(). Only on small screens (phones). Only if `mobileOpen`. */}
        {mobileOpen && (
          <button
            type="button"
            onClick={closeMobile}
            aria-label={t('nav.closeSearch')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-control/40 text-forest hover:bg-cream sm:hidden"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        )}

      {showPanel && (
        <div className="card absolute left-0 right-0 top-full z-40 mt-2 max-h-[70vh] overflow-y-auto p-1.5 shadow-lg">



          {/* CODE SEGMENT 150 - (list) One list item for every item in `results`. */}
          {/* Also copy from this page: listId, results, active, role, setActive, go. */}
          <ul id={listId} role="listbox" aria-label={t('actions.search')}>
            {results.map((r, i) => (
              <li key={r.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                {(i === 0 || results[i - 1].kind !== r.kind) && (
                  <p className="px-2.5 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted">
                    {/* Two versions: the first if `r.kind === 'page'`, otherwise the second. */}
                    {r.kind === 'page' ? t('shell.searchPages') : t(role === 'student' ? 'shell.searchScholarships' : 'shell.searchProgrammes')}
                  </p>
                )}

                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(r.to)}
                  className={cx('flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left', i === active ? 'bg-sage-soft' : 'hover:bg-cream')}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cream text-leaf"><Icon name={r.icon} className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.label}</span>
                    {r.meta && <span className="block truncate text-xs text-muted">{r.meta}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {/* END OF COPY (list) */}



          {loading && <p className="px-2.5 py-2 text-xs text-muted">{t('shell.searching')}</p>}
          {!loading && results.length === 0 && term.length >= 2 && (
            <p className="px-2.5 py-3 text-sm text-muted">{t('shell.searchNone', { q: q.trim() })}</p>
          )}

          {/* Button "See all scholarships matching “…”": runs go(). Only if `role === 'student' && term.length >=
              2`. */}
          {role === 'student' && term.length >= 2 && (
            <button type="button" onClick={() => go(`/student/scholarships?search=${encodeURIComponent(q.trim())}`)}
              className="mt-1 flex w-full items-center justify-between rounded-lg border-t border-line px-2.5 py-2 text-left text-xs font-semibold text-forest hover:bg-cream">
              {t('shell.searchAll', { q: q.trim() })} <Icon name="chevronRight" className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
      </div>
    </>
  );
}
