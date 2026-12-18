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

export default function MoreMenu({ items, label, className }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const box = useRef(null);
  const menu = useRef(null);
  const visible = items.filter(Boolean);

  useEffect(() => {
    if (!open) return undefined;
    const inside = (e) => box.current?.contains(e.target) || menu.current?.contains(e.target);
    const onDoc = (e) => { if (!inside(e)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = (e) => {
      if (!(e.target instanceof Node) || !menu.current?.contains(e.target)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  // Place the menu under the button, right-aligned; flip above when there's no room below.
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    const width = 192; // w-48
    const height = menu.current?.offsetHeight || 0;
    const gap = 6;
    const below = b.bottom + gap;
    const top = height && below + height > window.innerHeight - 8 && b.top - gap - height > 8 ? b.top - gap - height : below;
    const left = Math.min(Math.max(8, b.right - width), window.innerWidth - width - 8);
    setPos({ top, left });
  }, [open, visible.length]);

  // Keep row layouts aligned when a row has nothing extra to offer.
  if (!visible.length) return <span className={cx('inline-block h-8 w-8', className)} aria-hidden />;
  const cls = (danger) => cx('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm',
    danger ? 'text-danger hover:bg-danger-soft' : 'text-forest hover:bg-cream');

  return (
    <div className={cx('relative', className)} ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={label || t('actions.more')} title={label || t('actions.more')}
        className={cx('flex h-8 w-8 items-center justify-center rounded-full border border-line text-forest hover:bg-cream', open && 'bg-cream')}>
        <Icon name="moreH" className="h-4 w-4" strokeWidth={3} />
      </button>
      {open && createPortal(
        <div role="menu" ref={menu} style={pos ?? { top: 0, left: 0, visibility: 'hidden' }}
          className="card fixed z-[60] w-48 origin-top-right animate-[pop-in_140ms_ease-out] p-1 shadow-lg">
          {visible.map((it, i) => (
            <div key={it.label} className={cx(it.danger && i > 0 && 'mt-1 border-t border-line pt-1')}>
              {it.to ? (
                <Link role="menuitem" to={it.to} className={cls(it.danger)} onClick={() => setOpen(false)}>
                  {it.icon && <Icon name={it.icon} className="h-4 w-4" />} {it.label}
                </Link>
              ) : (
                <button role="menuitem" type="button" className={cls(it.danger)} onClick={() => { setOpen(false); it.onClick(); }}>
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
