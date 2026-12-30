/**
 * OWNER: Common (shared by all members)
 * PURPOSE: State for <ProgressButton>: idle → working → done (1.5s) → idle, or back with an
 *          error (MI-06). A second click while working is ignored. The check only shows
 *          once the action has really finished.
 */
import { useCallback, useEffect, useRef, useState } from 'react';






// ============================================================================
// STATE FOR PROGRESSBUTTON
// ============================================================================
// busy stops a double click from sending the request two times.
export function useProgressAction() {
  const [state, setState] = useState('idle');
  const busy = useRef(false);
  const timer = useRef(null);


  // Runs once, when this appears on the screen.
  useEffect(() => () => clearTimeout(timer.current), []);

  const run = useCallback(async (action, onError) => {
    if (busy.current) return false;
    busy.current = true;
    clearTimeout(timer.current);
    setState('working');

    try {
      await action();
      setState('done');
      timer.current = setTimeout(() => setState('idle'), 1500);
      return true;
    } catch (err) {
      setState('error');
      onError?.(err);
      return false;
    } finally {
      busy.current = false;
    }
  }, []);

  return { state, run };
}
