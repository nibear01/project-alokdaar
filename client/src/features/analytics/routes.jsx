/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: Analytics Dashboard & Report Export (FR-M3-04)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Same screen for providers (their programmes) and admins (all).
 *          Also registers the feature's translations (namespace `analytics`).
 */
import { Suspense, lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import { FullPageSpinner } from '../../common/components/Feedback.jsx';
import en from './locales/en.json';
import bn from './locales/bn.json';






// ============================================================================
// LOAD THE PAGE ONLY WHEN IT IS OPENED
// ============================================================================
// Loaded on demand: the chart library is only downloaded by people who open Analytics.
const Analytics = lazy(() => import('./Analytics.jsx'));
const page = <Suspense fallback={<FullPageSpinner />}><Analytics /></Suspense>;






// ============================================================================
// TEXTS AND ROUTES
// ============================================================================
registerLocales('analytics', en, bn);

export default {
  provider: [{ path: 'analytics', element: page }],
  admin: [{ path: 'analytics', element: page }],
};
