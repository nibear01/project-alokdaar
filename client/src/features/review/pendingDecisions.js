/**
 * FEATURE: ③ Application Review & Smart Selection
 * PURPOSE: Decisions waiting out their Undo window. Every decision (single or bulk) is
 *          registered here, so the browser warns before the tab closes with one unsent
 *          and the same applicant can't be decided twice.
 */
const pending = new Set();
const pendingAppIds = new Set();
const guardUnload = (e) => { if (pending.size) { e.preventDefault(); e.returnValue = ''; } };
if (typeof window !== 'undefined') window.addEventListener('beforeunload', guardUnload);

export function isDecisionPending(appId) {
  return appId != null && pendingAppIds.has(String(appId));
}

/**
 * Run `send` after `ms` unless cancelled. The applicants stay marked as pending until
 * `send` settles or `cancel()` is called; `onClear` runs at that point.
 */
export function holdDecision(appIds, ms, send, onClear) {
  const keys = [].concat(appIds).map(String);
  keys.forEach((k) => pendingAppIds.add(k));
  const clear = () => { keys.forEach((k) => pendingAppIds.delete(k)); onClear?.(); };
  const timer = setTimeout(async () => {
    pending.delete(timer);
    try { await send(); } finally { clear(); }
  }, ms);
  pending.add(timer);
  return function cancel() {
    if (!pending.delete(timer)) return false; // already sent
    clearTimeout(timer);
    clear();
    return true;
  };
}
