/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification (FR-DV-01..06)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Also registers the feature's translations (namespace `vault`).
 */
import { lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';






// ============================================================================
// LOAD EACH PAGE ONLY WHEN IT IS OPENED
// ============================================================================
const MyVault = lazy(() => import('./MyVault.jsx'));
const DocumentDetail = lazy(() => import('./DocumentDetail.jsx'));
const VerificationQueue = lazy(() => import('./admin/VerificationQueue.jsx'));
const DocumentReview = lazy(() => import('./admin/DocumentReview.jsx'));






// ============================================================================
// TEXTS AND ROUTES
// ============================================================================
registerLocales('vault', en, bn);




export default {
  student: [
    { path: 'vault', element: <MyVault /> },                  // H1-1, H1-2/3/5 (dialog), H1-7
    { path: 'vault/:id', element: <DocumentDetail /> },       // H1-4, H1-6, H1-7
  ],
  admin: [
    { path: 'documents', element: <VerificationQueue /> },    // H1-8
    { path: 'documents/:id', element: <DocumentReview /> },   // H1-9
  ],
};
