/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Subtle magnetic pull toward pointer (MI-03).
 *          Moves an inner wrapper via CSS vars in requestAnimationFrame — never React state.
 *          Runs only for fine-pointer devices without prefers-reduced-motion.
 */
import { useEffect, useRef } from 'react';






// ============================================================================
// BUTTON THAT MOVES A LITTLE TOWARDS THE MOUSE (ONLY DECORATION)
// ============================================================================
const MAX_SHIFT = 10;
const RADIUS = 60;




export function useMagnetic() {
  const outerRef = useRef(null);
  const innerRef = useRef(null);


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || typeof window === 'undefined') return undefined;

    const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduced) return undefined;

    let raf = null;
    let tx = 0;
    let ty = 0;


    const apply = () => {
      raf = null;
      inner.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
    };


    const schedule = (x, y) => {
      if (x === tx && y === ty) return;

      // Follow the pointer closely; spring back when it leaves.
      inner.style.transition = x || y ? 'transform 90ms linear' : 'transform 450ms var(--ease-spring)';
      tx = x;
      ty = y;
      if (!raf) raf = requestAnimationFrame(apply);
    };


    // How far is the mouse from the middle of the button? Close enough: pull the button a little towards it.
    const onMove = (e) => {
      const r = outer.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (dist > Math.max(r.width, r.height) / 2 + RADIUS) {
        schedule(0, 0);
        return;
      }

      const nx = Math.max(-1, Math.min(1, dx / (r.width / 2 + RADIUS)));
      const ny = Math.max(-1, Math.min(1, dy / (r.height / 2 + RADIUS)));
      schedule(nx * MAX_SHIFT, ny * MAX_SHIFT);
    };


    // The mouse left the window: back to the normal place.
    const onLeave = () => schedule(0, 0);

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (raf) cancelAnimationFrame(raf);
      inner.style.transform = '';
    };
  }, []);

  return { outerRef, innerRef };
}
