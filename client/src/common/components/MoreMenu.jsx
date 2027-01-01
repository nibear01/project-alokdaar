/**
 * OWNER: Common (shared by all members)
 * PURPOSE: "⋯" overflow menu so rows show one main action and tuck the rest
 *          away. items: [{ label, icon?, to? | onClick?, danger? }].
 *          Closes on outside click, Esc, scroll/resize, or after choosing an item.
 *          The menu is portalled to <body> with fixed positioning so it always
 *          floats above neighbouring cards (which form their own stacking
 *          contexts) and is never clipped by an overflow container.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';
import { useMenuKeys } from '../hooks/useMenuKeys.js';
import { usePresence } from '../hooks/usePresence.js';






// ============================================================================
// THE THREE-DOTS MENU OF A ROW
// CODE SEGMENT 153 - extra actions in a table row: <MoreMenu items={[{ label: 'Edit', onClick }]} />.
// ============================================================================
export default function MoreMenu({ items, label, className }) {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): open, pos.
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const box = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const visible = items.filter(Boolean);
  const { mounted, closing } = usePresence(open);


  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };


  useMenuKeys(open, menu, closeMenu);


  // Runs when the page opens and when open changes. The returned function cleans up.
  useEffect(() => {
    if (!open) return undefined;
    const inside = (e) => box.current?.contains(e.target) || menu.current?.contains(e.target);
    const onDoc = (e) => { if (!inside(e)) closeMenu(false); };


    const onScroll = (e) => {
      if (!(e.target instanceof Node) || !menu.current?.contains(e.target)) closeMenu(false);
    };


    const onResize = () => closeMenu(false);
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);

    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);


  // Place the menu under the button, right-aligned; flip above when there's no room below (MI-07 origin-aware).
  useLayoutEffect(() => {
    if (!open) return; // keep the last position while the menu animates out
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    const width = 192; // w-48
    const height = menu.current?.offsetHeight || 0;
    const gap = 6;
    const below = b.bottom + gap;
    const above = Boolean(height && below + height > window.innerHeight - 8 && b.top - gap - height > 8);
    const top = above ? b.top - gap - height : below;
    const left = Math.min(Math.max(8, b.right - width), window.innerWidth - width - 8);
    setPos({ top, left, above });
  }, [open, visible.length]);

  // Keep row layouts aligned when a row has nothing extra to offer.
  if (!visible.length) return <span className={cx('inline-block h-9 w-9', className)} aria-hidden />;
  const cls = (danger) => cx('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors focus:bg-cream focus:outline-none',
    danger ? 'text-danger hover:bg-danger-soft focus:bg-danger-soft' : 'text-forest hover:bg-cream');



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className={cx('relative', className)} ref={box}>
      <button ref={trigger} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={label || t('actions.more')} title={label || t('actions.more')}
        className={cx('flex h-9 w-9 items-center justify-center rounded-full border border-control text-forest hover:bg-cream', open && 'bg-cream')}>
        <Icon name="moreH" className="h-4 w-4" strokeWidth={3} />
      </button>

      {mounted && createPortal(
        <div role="menu" ref={menu}
          style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
          className={cx(
            'card fixed z-[60] w-48 p-1 shadow-lg', closing ? 'menu-out' : 'menu-in',
            pos?.above ? 'origin-bottom-right' : 'origin-top-right',
          )}>
          {/* One block for every item in `visible`. */}
          {visible.map((it, i) => (
            <div key={it.label} className={cx(it.danger && i > 0 && 'mt-1 border-t border-line pt-1')}>
              {/* Two versions: the first if `it.to`, otherwise the second. */}
              {it.to ? (
                <Link role="menuitem" to={it.to} className={cls(it.danger)} onClick={() => closeMenu(false)}>
                  {it.icon && <Icon name={it.icon} className="h-4 w-4" />} {it.label}
                </Link>
              ) : (
                <button role="menuitem" type="button" className={cls(it.danger)} onClick={() => { closeMenu(true); it.onClick(); }}>
                  {it.icon && <Icon name={it.icon} className="h-4 w-4" />} {it.label}
                </button>
              )}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
