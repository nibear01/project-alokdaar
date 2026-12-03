/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Accessible modal dialog (DESIGN §3 Dialogs): title, body, optional
 *          warning icon, secondary + primary actions. Esc / backdrop closes,
 *          focus moves into the dialog and returns on close.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';

export default function Dialog({ open, onClose, title, icon, tone = 'neutral', children, footer, size = 'md' }) {
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-xl' };
  const iconTones = { neutral: 'bg-sage-soft text-leaf', warn: 'bg-amber-soft text-amber-ink', bad: 'bg-danger-soft text-danger' };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-forest/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-6 shadow-xl outline-none sm:rounded-2xl', widths[size])}
      >
        <div className="flex items-start gap-3">
          {icon && (
            <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', iconTones[tone])}>
              <Icon name={icon} className="h-5 w-5" />
            </div>
          )}
          <h2 className="flex-1 pt-1 text-xl font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-muted hover:bg-forest/5" aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="mt-4 text-sm">{children}</div>
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
