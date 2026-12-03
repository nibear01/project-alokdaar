/**
 * OWNER: Common (shared by all members)
 * PURPOSE: বাংলা / EN switch shown in every top bar (FR-DA-07, FR-IM-02).
 */
import { useTranslation } from 'react-i18next';
import { cx } from './ui.jsx';

export default function LangToggle({ className, dark = false }) {
  const { i18n, t } = useTranslation();
  const next = i18n.language === 'bn' ? 'en' : 'bn';
  return (
    <button
      type="button"
      onClick={() => i18n.changeLanguage(next)}
      aria-label={t('lang.switchTo')}
      className={cx(
        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        dark ? 'border-white/20 text-white hover:bg-white/10' : 'border-line bg-surface text-forest hover:border-forest/30',
        className,
      )}
    >
      <span className={i18n.language === 'bn' ? 'font-semibold' : 'opacity-60'}>বাংলা</span>
      <span className="mx-1 opacity-40">/</span>
      <span className={i18n.language === 'en' ? 'font-semibold' : 'opacity-60'}>EN</span>
    </button>
  );
}
