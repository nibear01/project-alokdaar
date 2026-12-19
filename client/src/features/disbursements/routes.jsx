/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking
 * PURPOSE: Route module — mounted by src/app/router.jsx. Providers and admins get the
 *          Disbursements page (scholars + ledger) and one page per scholar; students get
 *          "My scholarships"; anyone can open the award verification page (the QR target).
 */
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';
import Disbursements from './Disbursements.jsx';
import MyScholarships from './MyScholarships.jsx';
import ScholarPayments from './ScholarPayments.jsx';
import VerifyAward from './VerifyAward.jsx';

registerLocales('disbursements', en, bn);

const manage = [
  { path: 'disbursements', element: <Disbursements /> },
  { path: 'disbursements/:applicationId', element: <ScholarPayments /> },
];

export default {
  public: [{ path: 'verify/award/:code', element: <VerifyAward /> }],
  student: [{ path: 'payments', element: <MyScholarships /> }],
  provider: manage,
  admin: manage,
};
