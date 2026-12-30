/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Clear two-button বাংলা / English toggle (UX-32): active state is
 *          filled, both buttons carry aria-pressed and lang attributes.
 */
import { useTranslation } from 'react-i18next';
import { cx } from './ui.jsx';






// ============================================================================
// BANGLA / ENGLISH BUTTONS
// ============================================================================
export default function LangToggle({ className, dark = false }) {
  const { i18n, t } = useTranslation();
  const isBn = i18n.language === 'bn';


  const btnCls = (active) => cx(
    'min-h-[32px] rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
    active
      ? (dark ? 'bg-amber text-forest font-semibold' : 'bg-forest text-white font-semibold')
      : (dark ? 'text-white/80 hover:text-white' : 'text-muted hover:text-forest'),
  );


  // What is shown on the screen.
  return (
    <div
      role="group"
      aria-label={t('lang.switchTo')}
      className={cx(
        'inline-flex items-center rounded-full border p-0.5',
        dark ? 'border-white/20 bg-white/5' : 'border-control bg-surface',
        className,
      )}
    >
      <button type="button" lang="bn" aria-pressed={isBn} onClick={() => i18n.changeLanguage('bn')} className={btnCls(isBn)}>
        বাংলা
      </button>
      <button type="button" lang="en" aria-pressed={!isBn} onClick={() => i18n.changeLanguage('en')} className={btnCls(!isBn)}>
        English
      </button>
    </div>
  );
}
