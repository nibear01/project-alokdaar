// ============================================================================
// TRY TO RESTORE THE LOGIN, WITH A FEW RETRIES
// ============================================================================
/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Restore the session when the app loads. Only a real auth failure means
 *          "signed out"; network errors, 429 and 5xx are retried, then reported as
 *          'unavailable' so the user isn't sent to the login page.
 */
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });




/** @returns {Promise<{ status: 'signedIn', user } | { status: 'signedOut' | 'unavailable' }>} */
export async function restoreSession(refresh, isAuthFailure, { delays = [1000, 3000], sleep = wait } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const data = await refresh();
      return { status: 'signedIn', user: data.user };
    } catch (err) {
      if (isAuthFailure(err)) return { status: 'signedOut' };
      if (attempt >= delays.length) return { status: 'unavailable' };

      // eslint-disable-next-line no-await-in-loop
      await sleep(delays[attempt]);
    }
  }
}
