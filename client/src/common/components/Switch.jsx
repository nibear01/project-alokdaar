/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Accessible toggle switch with subtle squash-and-spring micro-interaction (MI-01, UX-30).
 *          Uses transform only (never left) and honours prefers-reduced-motion.
 */
import { useRef, useState } from 'react';
import { cx } from './ui.jsx';






// ============================================================================
// ON/OFF SWITCH
// CODE SEGMENT 160 - a setting: <Switch checked={on} onChange={setOn} label="..." />.
// ============================================================================
export default function Switch({ checked, onChange, disabled, id, labelledBy, label, className }) {
  const [pressed, setPressed] = useState(false);
  const initial = useRef(checked);
  const moved = useRef(false); // no squash on first paint
  if (checked !== initial.current) moved.current = true;


  const toggle = () => {
    if (disabled) return;
    onChange?.(!checked);
  };


  // What is shown on the screen.
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-labelledby={labelledBy}
      aria-label={!labelledBy ? label : undefined}
      disabled={disabled}
      onClick={toggle}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      className={cx(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-[var(--motion-base)]',
        checked ? 'border-leaf bg-leaf' : 'border-control bg-line',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <span
        aria-hidden
        className="block h-4 w-4 transition-transform duration-[var(--motion-base)] ease-[var(--ease-spring)]"
        style={{
          transform: `translateX(${checked ? '24px' : '2px'}) scaleX(${pressed ? 1.25 : 1})`,
          transformOrigin: checked ? 'right center' : 'left center',
        }}
      >
        <span key={String(checked)} className={cx('block h-full w-full rounded-full bg-white shadow-sm', moved.current && 'knob-squash')} />
      </span>
    </button>
  );
}
