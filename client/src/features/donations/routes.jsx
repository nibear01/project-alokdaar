/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs (FR-DN-01..09)
 * PURPOSE: Route module for this feature — mounted by src/app/router.jsx.
 *          Donating is public (guests allowed); receipts, history and impact
 *          need sign-in; "Donations received" is the provider/admin view.
 *          Also registers the feature's translations (namespace `donations`).
 */
import { lazy } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { registerLocales } from "../../common/i18n/index.js";
import { useAuth } from "../../common/auth/AuthContext.jsx";
import { SessionUnavailable } from "../../common/auth/RequireRole.jsx";
import { FullPageSpinner } from "../../common/components/Feedback.jsx";
import en from "./locales/en.json";
import bn from "./locales/bn.json";










// ============================================================================
// LOAD EACH PAGE ONLY WHEN IT IS OPENED
// ============================================================================
const Campaigns = lazy(() => import("./Campaigns.jsx"));
const CampaignDetail = lazy(() => import("./CampaignDetail.jsx"));
const Checkout = lazy(() => import("./Checkout.jsx"));
const PaymentStatus = lazy(() => import("./PaymentStatus.jsx"));
const Receipt = lazy(() => import("./Receipt.jsx"));
const MyDonations = lazy(() => import("./MyDonations.jsx"));
const MyImpact = lazy(() => import("./MyImpact.jsx"));
const DonationsReceived = lazy(() => import("./DonationsReceived.jsx"));
const RenewDonation = lazy(() => import("./RenewDonation.jsx"));










// ============================================================================
// TEXTS AND LOGIN CHECK
// ============================================================================
registerLocales("donations", en, bn);










/** Any signed-in role may open a receipt (the API checks it is theirs). */
function SignedIn({ children }) {
  const { user, booting, sessionUnavailable } = useAuth();
  const location = useLocation();



  // Still loading: show grey placeholders.
  if (booting) return <FullPageSpinner />;
  if (!user && sessionUnavailable) return <SessionUnavailable />;
  if (!user)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}










// ============================================================================
// ROUTES FOR EACH AREA
// CODE SEGMENT 133 - a new page in this feature: one lazy() line above and one { path, element } line below.
// ============================================================================
export default {
  public: [
    { path: "donate", element: <Campaigns /> }, // R2-1
    { path: "donate/:id", element: <CampaignDetail /> }, // R2-2
    { path: "donate/:id/checkout", element: <Checkout /> }, // R2-3 (:id = programme or "general")
    { path: "donate/status/:id", element: <PaymentStatus /> }, // R2-4 / R2-5
    {
      path: "donate/receipt/:id",
      element: (
        <SignedIn>
          <Receipt />
        </SignedIn>
      ),
    }, // R2-6
    { path: "donate/renew/:id", element: <RenewDonation /> }, // monthly gift: pay this month
  ],
  student: [
    { path: "donations", element: <MyDonations /> }, // R2-7
    { path: "my-impact", element: <MyImpact /> }, // R2-8
  ],
  donor: [
    // donor accounts (/donor)
    { path: "donations", element: <MyDonations /> },
    { path: "my-impact", element: <MyImpact /> },
  ],
  provider: [
    { path: "donations", element: <DonationsReceived /> }, // R2-9 (received by my programmes)
    { path: "my-giving", element: <MyDonations /> }, // donations I gave myself
    { path: "my-impact", element: <MyImpact /> },
  ],
  admin: [
    { path: "donations", element: <DonationsReceived /> },
    { path: "my-giving", element: <MyDonations /> },
    { path: "my-impact", element: <MyImpact /> },
  ],
};
