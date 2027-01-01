/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection (FR-RS-01..09) + Program Management (FR-M1-02)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Provider and admin share the same screens (paths relative to /provider or /admin);
 *          the student interview view (FR-RS-09) is mounted in the student shell.
 *          Also registers the feature's translations (namespace `review`).
 */
import { lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';






// ============================================================================
// LOAD EACH PAGE ONLY WHEN IT IS OPENED
// ============================================================================
const ProgrammeList = lazy(() => import('./Programmes.jsx').then((m) => ({ default: m.ProgrammeList })));
const ProgrammeForm = lazy(() => import('./Programmes.jsx').then((m) => ({ default: m.ProgrammeForm })));
const ReviewQueue = lazy(() => import('./ReviewQueue.jsx'));
const ReviewQueueIndex = lazy(() => import('./ReviewQueue.jsx').then((m) => ({ default: m.ReviewQueueIndex })));
const RankingWeights = lazy(() => import('./RankingWeights.jsx'));
const ApplicantDetail = lazy(() => import('./ApplicantDetail.jsx'));
const Interviews = lazy(() => import('./Interviews.jsx'));
const InterviewsIndex = lazy(() => import('./Interviews.jsx').then((m) => ({ default: m.InterviewsIndex })));
const Waitlist = lazy(() => import('./Waitlist.jsx'));
const StudentInterviews = lazy(() => import('./StudentInterviews.jsx'));






// ============================================================================
// TEXTS AND ROUTES
// CODE SEGMENT 304 - a new page in this feature: one lazy() line above and one { path, element } line below.
// ============================================================================
registerLocales('review', en, bn);




// LIVE-EDIT new page: create the component, add a lazy() import above and a path here. For a sidebar link,
// add it to NAV in common/layouts/AppShell.jsx and its nav.* label to the locales.
const managerRoutes = [
  { path: 'programmes', element: <ProgrammeList /> },                     // FR-M1-02
  { path: 'programmes/new', element: <ProgrammeForm /> },
  { path: 'programmes/:id/edit', element: <ProgrammeForm /> },
  { path: 'review', element: <ReviewQueueIndex /> },
  { path: 'review/:programId', element: <ReviewQueue /> },                // N1-1
  { path: 'review/:programId/weights', element: <RankingWeights /> },     // N1-2
  { path: 'review/:programId/waitlist', element: <Waitlist /> },          // N1-8
  { path: 'applicants/:id', element: <ApplicantDetail /> },               // N1-3..N1-5
  { path: 'interviews', element: <InterviewsIndex /> },
  { path: 'interviews/:programId', element: <Interviews /> },             // N1-6 / N1-7
];




export default {
  provider: managerRoutes,
  admin: managerRoutes,
  student: [
    { path: 'interviews', element: <StudentInterviews /> },               // N1-9
  ],
};
