/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Accessible modal dialog (DESIGN §3 Dialogs, UX-13/14/31): title linked
 *          via aria-labelledby, real focus trap + inert background while open,
 *          return focus on close, optional `dismissible` & discard guard.
 */
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';






// ============================================================================
// POP-UP WINDOW
// ============================================================================
const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';




// CODE SEGMENT 143 - a pop-up form: <Dialog open={open} onClose={() => setOpen(false)} title="...">...</Dialog>.
export default function Dialog({
  open,
  onClose,
  title,
  icon,
  tone = 'neutral',
  children,
  footer,
  size = 'md',
  dismissible = true,
  dirty = false,
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const dismissRef = useRef(dismissible);
  const dirtyRef = useRef(dirty);
  onCloseRef.current = onClose;
  dismissRef.current = dismissible;
  dirtyRef.current = dirty;


  // Asks before closing when the user has typed something that is not saved (dirty).
  const requestClose = (source) => {
    if (source === 'backdrop' && (!dismissRef.current || dirtyRef.current)) return;
    if (source === 'escape' && !dismissRef.current) return;
    if (dirtyRef.current && !window.confirm(t('dialog.discardConfirm'))) return;
    onCloseRef.current?.();
  };


  // Runs when the page opens and when open changes. The returned function cleans up.
  useEffect(() => {
    if (!open) return undefined;

    // Remember where the user was, and make the page behind the pop-up unusable.
    const previouslyFocused = document.activeElement;
    const appRoot = document.getElementById('root');
    const prevInert = appRoot?.hasAttribute('inert') ?? false;
    if (appRoot && !prevInert) appRoot.setAttribute('inert', '');


    // Escape closes the pop-up. Tab goes round inside it and never reaches the page behind.
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose('escape');
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const nodes = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);

        if (!nodes.length) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }

        const first = nodes[0];
        const last = nodes[nodes.length - 1];

        if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };


    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';

    // Put cursor in the first field if there is one, else focus the panel.
    const firstField = panelRef.current?.querySelector('input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])');
    (firstField || panelRef.current)?.focus();

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      if (appRoot && !prevInert) appRoot.removeAttribute('inert');
      previouslyFocused?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-xl', xl: 'max-w-4xl' };
  const iconTones = { neutral: 'bg-sage-soft text-leaf', good: 'bg-sage-soft text-leaf', warn: 'bg-amber-soft text-amber-ink', bad: 'bg-danger-soft text-danger' };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-forest/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && requestClose('backdrop')}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx('panel-in max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-6 shadow-xl outline-none sm:rounded-2xl', widths[size])}
      >
        <div className="flex items-start gap-3">
          {icon && (
            <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', iconTones[tone])}>
              <Icon name={icon} className="h-5 w-5" />
            </div>
          )}
          <h2 id={titleId} className="flex-1 pt-1 text-xl font-semibold">{title}</h2>

          {/* Button "Close": runs requestClose(). */}
          <button
            type="button"
            onClick={() => requestClose('button')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-forest/5 hover:text-forest"
            aria-label={t('actions.close')}
          >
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
