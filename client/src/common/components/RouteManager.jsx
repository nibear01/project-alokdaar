/**
 * OWNER: Common (shared by all members)
 * PURPOSE: On route pathname changes (UX-12, UX-27):
 *          - Leave Back/Forward (POP), #hash links, and filter-only query changes alone.
 *          - Scroll to top and focus the main page heading for keyboard/screen-reader users.
 *          - Update document.title from the active route path.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useTranslation } from 'react-i18next';






// ============================================================================
// BROWSER TAB TITLES
// CODE SEGMENT 158 - a new page: add its URL and title key here.
// ============================================================================
// Address → title of the browser tab. The first match wins, so put special addresses above general ones.
const TITLE_MAP = [
  [/^\/$/, null],
  [/^\/login$/, 'nav.signIn'],
  [/^\/register$/, 'register.title'],
  [/^\/verify-email$/, 'verify.title'],
  [/^\/forgot-password$/, 'forgot.title'],
  [/^\/scholarships/, 'nav.findScholarships'],
  [/^\/donate/, 'nav.donate'],
  [/^\/impact/, 'nav.impactMap'],
  [/^\/help/, 'nav.help'],
  [/\/dashboard$|^\/(student|provider|admin)$/, 'nav.dashboard'],
  [/\/scholarships/, 'nav.findScholarships'],
  [/\/bookmarks/, 'nav.bookmarked'],
  [/\/applications|\/apply/, 'nav.myApplications'],
  [/\/records/, 'nav.myRecords'],
  [/\/interviews/, 'nav.interviews'],
  [/^\/admin\/documents/, 'nav.documentVerification'],
  [/\/vault|\/documents/, 'nav.documentVault'],
  [/^\/student\/payments/, 'nav.myScholarships'],
  [/\/dropout/, 'nav.dropoutRisk'],
  [/\/knowledge/, 'nav.helpArticles'],
  [/\/impact/, 'nav.impactMap'],
  [/^\/(provider|admin)\/donations/, 'nav.donations'],
  [/\/notifications/, 'nav.notifications'],
  [/\/assistant/, 'nav.aiAssistant'],
  [/\/donations/, 'nav.myDonations'],
  [/\/programmes/, 'nav.programmes'],
  [/\/review|\/applicants/, 'nav.reviewQueue'],
  [/\/renewals/, 'nav.renewals'],
  [/\/disbursements/, 'nav.disbursements'],
  [/\/analytics/, 'nav.analytics'],
  [/\/helpdesk/, 'nav.helpDesk'],
  [/\/profile-requests/, 'nav.profileRequests'],
  [/\/profile/, 'nav.myProfile'],
  [/\/ledger/, 'nav.ledger'],
];






// ============================================================================
// ON EVERY PAGE CHANGE: SET THE TITLE, SCROLL TO THE TOP
// ============================================================================
export default function RouteManager() {
  const { pathname, hash } = useLocation();
  const navType = useNavigationType();
  const { t, i18n } = useTranslation();
  const prevPath = useRef(pathname);


  // Runs when the page opens and when pathname, t, i18n.language changes.
  useEffect(() => {
    const match = TITLE_MAP.find(([re]) => re.test(pathname));
    const brand = t('brand');
    document.title = match && match[1] ? `${t(match[1])} · ${brand}` : brand;
  }, [pathname, t, i18n.language]);


  // Runs when the page opens and when pathname, hash, navType changes. The returned function cleans up.
  useEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;
    if (navType === 'POP' || hash) return;
    window.scrollTo({ top: 0, behavior: 'auto' });

    // The page's code may still be downloading, so wait (up to 5s) for its heading.
    const until = performance.now() + 5000;
    let id;


    const focusHeading = () => {
      if (document.activeElement?.matches('input, textarea, select')) return; // already typing
      const heading = document.querySelector('main h1, h1');

      if (heading?.getClientRects().length) { // the old page stays in the DOM, hidden, while loading
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      } else if (performance.now() < until) id = requestAnimationFrame(focusHeading);
    };


    id = requestAnimationFrame(focusHeading);
    return () => cancelAnimationFrame(id);
  }, [pathname, hash, navType]);

  return null;
}
