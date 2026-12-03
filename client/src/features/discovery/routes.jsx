/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application (FR-DA-01..07) + Academic & Household Records (FR-M1-03)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Also registers the feature's translations (namespace `discovery`).
 */
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';
import FindScholarships from './FindScholarships.jsx';
import Bookmarks from './Bookmarks.jsx';
import ProgrammeDetail from './ProgrammeDetail.jsx';
import ApplyWizard from './ApplyWizard.jsx';
import MyApplications from './MyApplications.jsx';
import ApplicationDetail from './ApplicationDetail.jsx';
import MyRecords from './records/MyRecords.jsx';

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
