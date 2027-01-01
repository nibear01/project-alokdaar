/**
 * OWNER: Common (shared by all members)
 * PURPOSE: The single place where routes are mounted. Each feature exports a
 *          route module from features/<feature>/routes.jsx with this shape:
 *
 *   {
 *     public:      [{ path, element }]  // inside PublicLayout (top nav + footer)
 *     student:     [{ path, element }]  // inside the student AppShell, relative to /student
 *     studentBare: [{ path, element }]  // signed-in student, full screen (e.g. wizard)
 *     provider:    [{ path, element }]  // relative to /provider
 *     admin:       [{ path, element }]  // relative to /admin
 *     donor:       [{ path, element }]  // relative to /donor (individual donor accounts)
 *     landingSections: [Component]      // extra blocks injected into the landing page
 *   }
 *
 * This file only composes them, so every screen stays in its feature folder
 * (with the owner named in each file's header comment).
 */
import Profile from '../common/pages/Profile.jsx';
import Onboarding from '../common/pages/Onboarding.jsx';
import ProfileRequests from '../common/pages/ProfileRequests.jsx';
import { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { FullPageSpinner } from '../common/components/Feedback.jsx';
import RequireRole from '../common/auth/RequireRole.jsx';
import AppShell from '../common/layouts/AppShell.jsx';
import PublicLayout from '../common/layouts/PublicLayout.jsx';
import Dashboard from '../common/pages/Dashboard.jsx';
import Landing from '../common/pages/Landing.jsx';
import Login from '../common/pages/Login.jsx';
import Register from '../common/pages/Register.jsx';
import VerifyEmail from '../common/pages/VerifyEmail.jsx';
import ForgotPassword from '../common/pages/ForgotPassword.jsx';
import { NotFound } from '../common/pages/Misc.jsx';

// Feature modules (owner of each is in that folder's file headers):
import discovery from '../features/discovery/routes.jsx'; // ① Rafi Uddin Auntik (22201075)
import donations from '../features/donations/routes.jsx'; // ② Rafi Uddin Auntik (22201075)
import renewals from '../features/renewals/routes.jsx';   // FR-M1-03 Rafi Uddin Auntik (22201075)
import review from '../features/review/routes.jsx';       // ③ Naved Abrar Nibir (22201025)
import impact from '../features/impact/routes.jsx';       // ④ Naved Abrar Nibir (22201025)
import vault from '../features/vault/routes.jsx';         // ⑤ Hemel Uddin Chowdhury (22299367)
import helpdesk from '../features/helpdesk/routes.jsx';   // ⑥ Hemel Uddin Chowdhury (22299367)
import notifications from '../features/notifications/routes.jsx'; // FR-M2-03 Hemel Uddin Chowdhury (22299367)
import dropout from '../features/dropout/routes.jsx';     // FR-M3-05 Hemel Uddin Chowdhury (22299367)
import analytics from '../features/analytics/routes.jsx'; // FR-M3-04 Naved Abrar Nibir (22201025)
import disbursements from '../features/disbursements/routes.jsx'; // FR-M3-01 Rafi Uddin Auntik (22201075)






// ============================================================================
// FEATURE LIST
// CODE SEGMENT 134 - a new feature folder: import its routes.jsx at the top and add the name to this list.
// ============================================================================
const FEATURES = [discovery, donations, renewals, review, impact, vault, helpdesk, notifications, dropout, analytics, disbursements];




// Takes one area (for example 'student') out of every feature and joins them into one list.
const collect = (area) => FEATURES.flatMap((m) => m[area] || []);




// Turns that list into <Route> elements.
const mount = (routes) => routes.map((r) => <Route key={r.path} path={r.path} element={r.element} />);






// ============================================================================
// ALL ROUTES
// ============================================================================
// <Suspense> shows a spinner while the code of a page is still downloading.
export default function AppRoutes() {


  // What is shown on the screen.
  return (
    <Suspense fallback={<FullPageSpinner />}>
    {/* Routes (its own component). */}
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Landing extraSections={collect('landingSections')} />} />
        {mount(collect('public'))}
      </Route>

      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

      {/* Pages for students only. mount(collect('student')) adds the student pages of every feature. */}
      <Route element={<RequireRole roles={['student']} />}>
        <Route path="/student" element={<AppShell role="student" />}>
          <Route index element={<Dashboard />} />
          {mount(collect('student'))}
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="/student/welcome" element={<Onboarding />} />
        {mount(collect('studentBare'))}
      </Route>

      {/* Pages for providers only. */}
      <Route element={<RequireRole roles={['provider']} />}>
        <Route path="/provider" element={<AppShell role="provider" />}>
          <Route index element={<Dashboard />} />
          {mount(collect('provider'))}
          <Route path="profile" element={<Profile />} />
        </Route>
      </Route>

      {/* Pages for donors only. */}
      <Route element={<RequireRole roles={['donor']} />}>
        <Route path="/donor" element={<AppShell role="donor" />}>
          <Route index element={<Navigate to="donations" replace />} />
          {mount(collect('donor'))}
          <Route path="profile" element={<Profile />} />
        </Route>
      </Route>

      {/* Pages for admins only. */}
      <Route element={<RequireRole roles={['admin']} />}>
        <Route path="/admin" element={<AppShell role="admin" />}>
          <Route index element={<Dashboard />} />
          {mount(collect('admin'))}
          <Route path="profile" element={<Profile />} />
          <Route path="profile-requests" element={<ProfileRequests />} />
        </Route>
      </Route>

      {/* Any other address: "page not found". */}
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
  );
}
