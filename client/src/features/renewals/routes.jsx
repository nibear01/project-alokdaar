/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M1-03 Scholarship renewal (NGO review)
 * PURPOSE: Route module — mounted by src/app/router.jsx. Providers only: renewing a
 *          scholarship is the NGO's decision, so there is no admin route. The student
 *          side lives in features/discovery/records/MyRecords.jsx.
 */
import { lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';










// ============================================================================
// PAGE, TEXTS AND ROUTES
// ============================================================================
const RenewalsQueue = lazy(() => import('./RenewalsQueue.jsx'));



registerLocales('renewals', en, bn);



export default {
  provider: [
    { path: 'renewals', element: <RenewalsQueue /> },
  ],
};
