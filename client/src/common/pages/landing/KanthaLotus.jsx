/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Background lotus drawn in running stitch, after the centre medallion
 *          of a nakshi kantha quilt. Decorative; colour and place it with className.
 */
import { cx } from '../../components/ui.jsx';






// ============================================================================
// CALCULATE THE PETALS (ONLY DECORATION)
// ============================================================================
// [petals, inner radius, outer radius, half-width of a petal in degrees]
const RINGS = [[8, 34, 118, 22], [16, 104, 206, 12], [24, 196, 312, 8.5], [32, 300, 430, 6.6]];




// Turns "how far from the centre" and "which angle" into an x y position.
const at = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
};




// Draws one petal as an SVG path.
const petal = (inner, outer, half, deg) => {
  const mid = inner + (outer - inner) * 0.55;
  return `M${at(inner, deg)}Q${at(mid, deg - half * 1.7)} ${at(outer, deg)}Q${at(mid, deg + half * 1.7)} ${at(inner, deg)}`;
};




const ring = ([n, inner, outer, half], k) => Array.from({ length: n }, (_, i) => petal(inner, outer, half, ((i + (k % 2) / 2) * 360) / n)).join('');




const OUTER = RINGS.map(ring);
const INNER = RINGS.map(([n, a, b, h], k) => ring([n, a + (b - a) * 0.2, b - (b - a) * 0.24, h * 0.55], k));






// ============================================================================
// THE DRAWING
// ============================================================================
export default function KanthaLotus({ className }) {


  // What is shown on the screen: one block for every item in `OUTER`.
  return (
    <svg className={cx('pointer-events-none absolute', className)} viewBox="-500 -500 1000 1000" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
      <circle r="24" strokeWidth="2.4" strokeDasharray="6 6" />
      {OUTER.map((d, i) => <path key={RINGS[i][0]} d={d} strokeWidth="2.4" strokeDasharray="9 7" />)}
      {INNER.map((d, i) => <path key={RINGS[i][0]} d={d} strokeWidth="1.8" strokeDasharray="5 7" opacity="0.7" />)}
      <circle r="452" strokeWidth="2.4" strokeDasharray="12 9" />
      <circle r="470" strokeWidth="2.4" strokeDasharray="12 9" />
    </svg>
  );
}
