/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection (FR-RS-01..09) + Program Management (FR-M1-02)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Provider and admin share the same screens (paths relative to /provider or /admin);
 *          the student interview view (FR-RS-09) is mounted in the student shell.
 *          Also registers the feature's translations (namespace `review`).
 */
import { registerLocales } from '../../common/i18n/index.js';
import en from './locales/en.json';
import bn from './locales/bn.json';
import { ProgrammeForm, ProgrammeList } from './Programmes.jsx';
import ReviewQueue, { ReviewQueueIndex } from './ReviewQueue.jsx';
import RankingWeights from './RankingWeights.jsx';
import ApplicantDetail from './ApplicantDetail.jsx';
import Interviews, { InterviewsIndex } from './Interviews.jsx';
import Waitlist from './Waitlist.jsx';
import StudentInterviews from './StudentInterviews.jsx';

registerLocales('review', en, bn);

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
