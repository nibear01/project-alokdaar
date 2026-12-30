/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Delayed smooth skeleton-to-content fade handoff (MI-05).
 *          Waits 150ms before showing skeleton so fast loads never flash.
 *          Pass a function as children when the content needs the loaded data.
 */
import { useEffect, useRef, useState } from 'react';
import { cx } from './ui.jsx';






// ============================================================================
// FADE FROM LOADING TO CONTENT
// ============================================================================
export default function SkeletonHandoff({ loading, skeleton, children, className }) {
  // Remembered while the page is open (changing one redraws it): visible, leaving.
  const [visible, setVisible] = useState(false); // the skeleton has been shown
  const [leaving, setLeaving] = useState(false); // ...and is now fading out over the content
  const visibleRef = useRef(false);
  visibleRef.current = visible;


  // Runs when the page opens and when loading changes. The returned function cleans up.
  useEffect(() => {
    if (loading) {
      setLeaving(false);
      const timer = setTimeout(() => setVisible(true), 150);
      return () => clearTimeout(timer);
    }

    if (!visibleRef.current) return undefined;
    setVisible(false);
    setLeaving(true);
    const timer = setTimeout(() => setLeaving(false), 220);
    return () => clearTimeout(timer);
  }, [loading]);

  // Invisible at first, so a fast load never flashes but the space is already reserved.
  if (loading) return <div aria-busy="true" className={cx(!visible && 'invisible', className)}>{skeleton}</div>;


  // What is shown on the screen.
  return (
    <div className={cx('relative', className)}>
      <div className={cx((visible || leaving) && 'handoff-in')}>{typeof children === 'function' ? children() : children}</div>
      {leaving && <div aria-hidden className="handoff-out pointer-events-none absolute inset-0 overflow-hidden">{skeleton}</div>}
    </div>
  );
}
