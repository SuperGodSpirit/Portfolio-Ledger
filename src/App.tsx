import React, { Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./routes/ProtectedRoute";
import RoleRedirect from "./routes/RoleRedirect";
import Spinner from "./components/ui/Spinner";
import { usePhoneLayout } from "./hooks/usePhoneLayout";

// Lazy load all pages
const AddIpoPage = React.lazy(() => import("./pages/AddIpoPage"));
const EditIpoPage = React.lazy(() => import("./pages/EditIpoPage"));
const IpoDetailViewPage = React.lazy(() => import("./pages/IpoDetailViewPage"));
const IpoHistoryPage = React.lazy(() => import("./pages/IpoHistoryPage"));
const LoginPage = React.lazy(() => import("./pages/LoginPage"));
const ManagerDashboard = React.lazy(() => import("./pages/ManagerDashboard"));
const NotFoundPage = React.lazy(() => import("./pages/NotFoundPage"));
const OwnerDashboard = React.lazy(() => import("./pages/OwnerDashboard"));
const SettlementCenterPage = React.lazy(() => import("./pages/SettlementCenterPage"));
const ViewerDashboard = React.lazy(() => import("./pages/ViewerDashboard"));
const AnalyticsPage = React.lazy(() => import("./pages/AnalyticsPage"));
const AuditLogPage = React.lazy(() => import("./pages/AuditLogPage"));
const PrivacyPolicyPage = React.lazy(() => import("./pages/PrivacyPolicyPage"));
const AdminCenter = React.lazy(() => import("./pages/AdminCenter"));
const TermsConditionsPage = React.lazy(() => import("./pages/TermsConditionsPage"));
const ReportsExportPage = React.lazy(() => import("./pages/ReportsExportPage"));
const MarketIposPage = React.lazy(() => import("./pages/MarketIposPage"));
const SettingsPage = React.lazy(() => import("./pages/SettingsPage"));
const EnquiryPage = React.lazy(() => import("./pages/EnquiryPage"));
const PendingAccess = React.lazy(() => import("./pages/PendingAccess"));
const DeactivatedAccess = React.lazy(() => import("./pages/DeactivatedAccess"));
const NotificationsPage = React.lazy(() => import("./pages/NotificationsPage"));
const DeepDiveReport = React.lazy(() => import("./pages/DeepDiveReport"));
const PhoneHome = React.lazy(() => import("./pages/PhoneHome"));
const PersonalLedgerPage = React.lazy(() => import("./pages/PersonalLedgerPage"));
const InvestorPage = React.lazy(() => import("./pages/InvestorPage"));

const RoleHome = ({ desktop: Desktop }: { desktop: React.ComponentType }) => {
  const isPhone = usePhoneLayout();
  return isPhone ? <PhoneHome /> : <Desktop />;
};

const App = () => {
  React.useEffect(() => {
    // Let the page or sheet scroll without stepping a focused number input.
    const releaseNumberOnWheel = (event: WheelEvent) => {
      const input = event.target;
      if (!event.ctrlKey && event.deltaY && input instanceof HTMLInputElement &&
        input.type === "number" && input === document.activeElement) {
        input.blur();
      }
    };

    document.addEventListener("wheel", releaseNumberOnWheel, { capture: true, passive: true });
    return () => document.removeEventListener("wheel", releaseNumberOnWheel, true);
  }, []);

  return (
    <Suspense fallback={
      <div className="flex h-screen w-full items-center justify-center bg-[#0a0d11]">
        <Spinner label="Loading Ledger..." />
      </div>
    }>
      <Routes>
        <Route path="/" element={<RoleRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/enquiry" element={<EnquiryPage />} />
        <Route path="/pending" element={<PendingAccess />} />
        <Route path="/deactivated" element={<DeactivatedAccess />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsConditionsPage />} />
        
        {/* Deep Dive Report is accessible by any authenticated user (Owner/Manager/Viewer) */}
        <Route element={<ProtectedRoute allowedRoles={["owner", "manager", "viewer"]} />}>
          <Route path="/ipo/:id/deep-dive" element={<DeepDiveReport />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={["owner"]} />}>
          <Route path="/owner" element={<RoleHome desktop={OwnerDashboard} />} />
          <Route path="/owner/personal" element={<PersonalLedgerPage />} />
          <Route path="/owner/investors" element={<InvestorPage />} />
          <Route path="/owner/groups" element={<OwnerDashboard />} />
          <Route path="/owner/market" element={<MarketIposPage basePath="/owner" canApply={true} />} />
          <Route path="/owner/ipos" element={<IpoHistoryPage basePath="/owner" />} />
          <Route path="/owner/ipos/add" element={<AddIpoPage basePath="/owner" />} />
          <Route path="/owner/ipos/:ipoId/edit" element={<EditIpoPage basePath="/owner" />} />
          <Route path="/owner/ipos/:ipoId" element={<IpoDetailViewPage basePath="/owner" />} />
          <Route path="/owner/settlements" element={<SettlementCenterPage basePath="/owner" />} />
          <Route path="/owner/analytics" element={<AnalyticsPage basePath="/owner" />} />
          <Route path="/owner/audit" element={<AuditLogPage basePath="/owner" />} />
          <Route path="/owner/admin" element={<AdminCenter />} />
          <Route path="/owner/reports" element={<ReportsExportPage basePath="/owner" />} />
          <Route path="/owner/settings" element={<SettingsPage />} />
          <Route path="/owner/notifications" element={<NotificationsPage basePath="/owner" />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={["manager"]} />}>
          <Route path="/manager" element={<RoleHome desktop={ManagerDashboard} />} />
          <Route path="/manager/personal" element={<PersonalLedgerPage />} />
          <Route path="/manager/investors" element={<InvestorPage />} />
          <Route path="/manager/groups" element={<ManagerDashboard />} />
          <Route path="/manager/market" element={<MarketIposPage basePath="/manager" canApply={true} />} />
          <Route path="/manager/ipos" element={<IpoHistoryPage basePath="/manager" />} />
          <Route path="/manager/ipos/add" element={<AddIpoPage basePath="/manager" />} />
          <Route path="/manager/ipos/:ipoId/edit" element={<EditIpoPage basePath="/manager" />} />
          <Route path="/manager/ipos/:ipoId" element={<IpoDetailViewPage basePath="/manager" />} />
          <Route path="/manager/settlements" element={<SettlementCenterPage basePath="/manager" />} />
          <Route path="/manager/analytics" element={<AnalyticsPage basePath="/manager" />} />
          <Route path="/manager/audit" element={<AuditLogPage basePath="/manager" />} />
          <Route path="/manager/admin" element={<AdminCenter />} />
          <Route path="/manager/reports" element={<ReportsExportPage basePath="/manager" />} />
          <Route path="/manager/settings" element={<SettingsPage />} />
          <Route path="/manager/notifications" element={<NotificationsPage basePath="/manager" />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={["viewer"]} />}>
          <Route path="/viewer" element={<RoleHome desktop={ViewerDashboard} />} />
          <Route path="/viewer/personal" element={<PersonalLedgerPage />} />
          <Route path="/viewer/investors" element={<InvestorPage />} />
          <Route path="/viewer/groups" element={<ViewerDashboard initialTab="groups" />} />
          <Route path="/viewer/market" element={<MarketIposPage basePath="/viewer" canApply={false} />} />
          <Route path="/viewer/ipos" element={<IpoHistoryPage basePath="/viewer" />} />
          <Route path="/viewer/ipos/:ipoId" element={<IpoDetailViewPage basePath="/viewer" />} />
          <Route path="/viewer/settlements" element={<SettlementCenterPage basePath="/viewer" />} />
          <Route path="/viewer/analytics" element={<AnalyticsPage basePath="/viewer" />} />
          <Route path="/viewer/settings" element={<SettingsPage />} />
          <Route path="/viewer/notifications" element={<NotificationsPage basePath="/viewer" />} />
        </Route>

        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
};

export default App;
