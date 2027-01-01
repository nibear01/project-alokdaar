/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Set document.title consistently as "<Page> · <Brand>" (UX-27).
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';






// ============================================================================
// SET THE BROWSER TAB TITLE
// CODE SEGMENT 170 - inside any page: usePageTitle('My page');
// ============================================================================
export function usePageTitle(title) {
  const { t } = useTranslation();
  const brand = t('brand');


  // Runs when the page opens and when title, brand changes.
  useEffect(() => {
    document.title = title ? `${title} · ${brand}` : brand;
  }, [title, brand]);
}
