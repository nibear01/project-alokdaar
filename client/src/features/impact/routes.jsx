/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map (FR-IM-01..08)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          The map is shared by provider and admin; the public landing section
 *          (FR-IM-06) is contributed through `landingSections`.
 *          Also registers the feature's translations (namespace `impact`).
 */
import { Suspense, lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import { FullPageSpinner } from '../../common/components/Feedback.jsx';
import en from './locales/en.json';
import bn from './locales/bn.json';
import LandingImpact from './LandingImpact.jsx';






// ============================================================================
// TEXTS, PAGE AND ROUTES
// ============================================================================
registerLocales('impact', en, bn);

// Loaded on demand: Leaflet + the heatmap are only downloaded by people who open the map.
const ImpactMap = lazy(() => import('./ImpactMap.jsx'));
const mapPage = <Suspense fallback={<FullPageSpinner />}><ImpactMap /></Suspense>;

export default {
  provider: [{ path: 'impact', element: mapPage }],   // N2-1..N2-5
  admin: [{ path: 'impact', element: mapPage }],
  landingSections: [LandingImpact],                        // 4.6
};
