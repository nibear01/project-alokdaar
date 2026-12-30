/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Keep a menu mounted for a moment after it closes so it can animate out (MI-07).
 *          Uses a timer, not animationend, so reduced motion behaves the same.
 */
import { useEffect, useState } from 'react';






// ============================================================================
// KEEP A MENU FOR A MOMENT SO IT CAN FADE OUT
// ============================================================================
export function usePresence(open, ms = 100) {
  const [shown, setShown] = useState(open);


  // Runs when the page opens and when open, ms changes. The returned function cleans up.
  useEffect(() => {
    if (open) { setShown(true); return undefined; }
    const timer = setTimeout(() => setShown(false), ms);
    return () => clearTimeout(timer);
  }, [open, ms]);

  return { mounted: open || shown, closing: shown && !open };
}
