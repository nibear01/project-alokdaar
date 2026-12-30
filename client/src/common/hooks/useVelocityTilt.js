/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Velocity-based subtle card tilt (MI-09, max 5deg) returning to flat within 250ms.
 *          Runs only for fine-pointer devices without prefers-reduced-motion,
 *          and never tilts when an interactive descendant has keyboard focus.
 */
import { useEffect, useRef } from 'react';



// ============================================================================
// CARD THAT TILTS WITH THE MOUSE (ONLY DECORATION)
// ============================================================================
const MAX_DEG = 5;

export function useVelocityTilt() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return undefined;

    const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduced) return undefined;

    let raf = null;
    let lastX = null;
    let lastY = null;
    let lastT = 0;
    let vx = 0;
    let vy = 0;
    let decayTimer = null;

    const render = () => {
      raf = null;
      const rx = Math.max(-MAX_DEG, Math.min(MAX_DEG, -vy * 4));
      const ry = Math.max(-MAX_DEG, Math.min(MAX_DEG, vx * 4));
      el.style.transform = `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    };

    const reset = () => {
      vx = 0;
      vy = 0;
      lastX = null;
      lastY = null;
      el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'perspective(700px) rotateX(0deg) rotateY(0deg)';
    };

    const onMove = (e) => {
      if (el.contains(document.activeElement) && document.activeElement !== el) return;
      const now = performance.now();
      if (lastX !== null && now > lastT) {
        const dt = Math.max(16, now - lastT);
        const instX = (e.clientX - lastX) / dt;
        const instY = (e.clientY - lastY) / dt;
        vx = vx * 0.65 + instX * 0.35;
        vy = vy * 0.65 + instY * 0.35;
        el.style.transition = 'none';
        if (!raf) raf = requestAnimationFrame(render);
      }
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = now;
      clearTimeout(decayTimer);
      decayTimer = setTimeout(reset, 120);
    };

    const onLeave = () => {
      clearTimeout(decayTimer);
      reset();
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      clearTimeout(decayTimer);
      if (raf) cancelAnimationFrame(raf);
      el.style.transform = '';
      el.style.transition = '';
    };
  }, []);

  return ref;
}
