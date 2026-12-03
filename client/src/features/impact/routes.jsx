/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map (FR-IM-01..08)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          The map is shared by provider and admin; the public landing section
 *          (FR-IM-06) is contributed through `landingSections`.
 *          Also registers the feature's translations (namespace `impact`).
 */
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';
import ImpactMap from './ImpactMap.jsx';
import LandingImpact from './LandingImpact.jsx';

registerLocales('impact', en, bn);

export default {
  provider: [{ path: 'impact', element: <ImpactMap /> }],   // N2-1..N2-5
  admin: [{ path: 'impact', element: <ImpactMap /> }],
  landingSections: [LandingImpact],                        // 4.6
};
