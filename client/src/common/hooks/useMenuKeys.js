/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Keyboard behaviour for role="menu": focus the first item on open, arrows /
 *          Home / End move, Esc and Tab close and return focus (MI-07).
 *          `close(restoreFocus)` is the menu's own close function.
 */
import { useEffect, useRef } from 'react';






// ============================================================================
// ARROW KEYS AND ESCAPE FOR MENUS
// ============================================================================
export function useMenuKeys(open, menuRef, close) {
  const closeRef = useRef(close);
  closeRef.current = close;


  // Runs when the page opens and when open, menuRef changes. The returned function cleans up.
  useEffect(() => {
    if (!open) return undefined;


    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(true); return; }
      if (e.key === 'Tab') { closeRef.current(true); return; }
      const nodes = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])];
      if (!nodes.length) return;
      const cur = nodes.indexOf(document.activeElement);
      const next = { ArrowDown: (cur + 1) % nodes.length, ArrowUp: (cur <= 0 ? nodes.length : cur) - 1, Home: 0, End: nodes.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      nodes[next].focus();
    };


    document.addEventListener('keydown', onKey);

    // Focus the first item once laid out.
    const raf = requestAnimationFrame(() => menuRef.current?.querySelector('[role="menuitem"]')?.focus());
    return () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); };
  }, [open, menuRef]);
}
