/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: Dropout Risk Early Warning (FR-M3-05)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Same screens for providers and admins; registers namespace `dropout`.
 */
import { lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';






// ============================================================================
// LOAD EACH PAGE ONLY WHEN IT IS OPENED
// ============================================================================
const RiskCases = lazy(() => import('./RiskCases.jsx'));
const CaseDetail = lazy(() => import('./CaseDetail.jsx'));






// ============================================================================
// TEXTS AND ROUTES
// CODE SEGMENT 239 - the shortest routes file. Copy it for a new feature, change the names, and add the feature to
//          FEATURES in client/src/app/router.jsx.
// ============================================================================
registerLocales('dropout', en, bn);

const screens = [
  { path: 'dropout', element: <RiskCases /> },
  { path: 'dropout/:id', element: <CaseDetail /> },
];

export default { provider: screens, admin: screens };
