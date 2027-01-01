/**
 * OWNER: Common (shared by all members)
 * PURPOSE: i18next setup (Bangla / English, RULES §2 Localization).
 *   - `common` namespace lives here (shell, landing, shared states).
 *   - Each feature registers its own namespace from its folder with
 *     `registerLocales('discovery', en, bn)` so translations stay with the feature.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import bn from './locales/bn.json';






// ============================================================================
// REMEMBER THE LANGUAGE
// ============================================================================
const STORAGE_KEY = 'alokdaar.lang';




function savedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) || 'en';
  } catch {
    return 'en';
  }
}






// ============================================================================
// START THE TRANSLATION LIBRARY
// ============================================================================
i18n.use(initReactI18next).init({
  resources: { en: { common: en }, bn: { common: bn } },
  lng: savedLanguage(),
  fallbackLng: 'en',
  ns: ['common'],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
});




document.documentElement.lang = i18n.language;




i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;

  try {
    localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    /* storage unavailable — language still switches for this visit */
  }
});






// ============================================================================
// ADD THE TEXTS OF ONE FEATURE
// CODE SEGMENT 171 - a new feature: registerLocales('myfeature', en, bn); then t('myfeature:title') in the page.
// ============================================================================
export function registerLocales(namespace, enStrings, bnStrings) {
  i18n.addResourceBundle('en', namespace, enStrings, true, true);
  i18n.addResourceBundle('bn', namespace, bnStrings, true, true);
}




export default i18n;
