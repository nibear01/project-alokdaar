/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application (FR-DA-01..07) + Academic & Household Records (FR-M1-03)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Also registers the feature's translations (namespace `discovery`).
 */
import { lazy } from 'react';
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';










// ============================================================================
// LOAD EACH PAGE ONLY WHEN IT IS OPENED
// ============================================================================
const FindScholarships = lazy(() => import('./FindScholarships.jsx'));
const Bookmarks = lazy(() => import('./Bookmarks.jsx'));
const ProgrammeDetail = lazy(() => import('./ProgrammeDetail.jsx'));
const ApplyWizard = lazy(() => import('./ApplyWizard.jsx'));
const MyApplications = lazy(() => import('./MyApplications.jsx'));
const ApplicationDetail = lazy(() => import('./ApplicationDetail.jsx'));
const MyRecords = lazy(() => import('./records/MyRecords.jsx'));










// ============================================================================
// TEXTS AND ROUTES
// CODE SEGMENT 35 - a new page in this feature: one lazy() line above and one { path, element } line below.
// ============================================================================
registerLocales('discovery', en, bn);










export default {
  student: [
    { path: 'scholarships', element: <FindScholarships /> },        // R1-1
    { path: 'scholarships/:id', element: <ProgrammeDetail /> },     // R1-3
    { path: 'bookmarks', element: <Bookmarks /> },                  // R1-2
    { path: 'applications', element: <MyApplications /> },          // R1-9
    { path: 'applications/:id', element: <ApplicationDetail /> },   // R1-10/11
    { path: 'records', element: <MyRecords /> },                    // FR-M1-03
  ],
  studentBare: [
    { path: '/student/apply/:programId', element: <ApplyWizard /> }, // R1-4..R1-8 (full screen)
  ],
};
