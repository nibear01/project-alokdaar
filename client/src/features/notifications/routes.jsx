/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: Multi-channel Notification Center (FR-M2-03)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Moved out of features/helpdesk/ into its own folder (handoff §3).
 */
import { lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';






// ============================================================================
// PAGE, TEXTS AND ROUTES
// ============================================================================
const NotificationCenter = lazy(() => import('./NotificationCenter.jsx'));

registerLocales('notifications', en, bn);




export default {
  student: [
    { path: 'notifications', element: <NotificationCenter /> },
  ],
  // Providers and admins get notifications too (new applications, withdrawals,
  // reschedule requests, donations, tickets, documents to verify…).
  provider: [
    { path: 'notifications', element: <NotificationCenter /> },
  ],
  admin: [
    { path: 'notifications', element: <NotificationCenter /> },
  ],
  donor: [
    { path: 'notifications', element: <NotificationCenter /> },
  ],
};
