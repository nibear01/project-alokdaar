/**
 * OWNER: Common (shared by all members)
 * PURPOSE: 404 page and the placeholder used for routes whose screens belong to
 *          a member who hasn't built them yet (Hemel's vault / assistant / help desk).
 */
import { useTranslation } from 'react-i18next';
import { Button, Card, PageHeader } from '../components/ui.jsx';






// ============================================================================
// PAGE NOT FOUND (404)
// ============================================================================
export function NotFound() {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-display text-6xl font-bold text-sage">404</p>
      <h1 className="mt-2 text-2xl font-semibold">{t('states.notFoundTitle')}</h1>
      <p className="mt-1 text-sm text-muted">{t('states.notFoundBody')}</p>
      <Button className="mt-6" to="/">{t('states.goHome')}</Button>
    </div>
  );
}






// ============================================================================
// PAGE THAT IS NOT BUILT YET
// CODE SEGMENT 197 - show something for a new menu item before its real page is ready.
// ============================================================================
/** <Placeholder title="Document vault" owner="Hemel Uddin Chowdhury (22299367)" /> */
export function Placeholder({ titleKey, owner }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <>
      {/* Page title. */}
      <PageHeader title={t(titleKey)} />
      <Card className="p-8 text-sm text-muted">
        <p>{t('states.comingSoon')}</p>
        <p className="mt-2 font-mono text-xs">OWNER: {owner}</p>
      </Card>
    </>
  );
}
