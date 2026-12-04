import PersonalLedgerSection from "../components/personal/PersonalLedgerSection";
import DashboardLayout from "../layouts/DashboardLayout";

const PersonalLedgerPage = () => (
  <DashboardLayout title="Portfolio Ledger" subtitle="Personal ledger">
    <PersonalLedgerSection />
  </DashboardLayout>
);

export default PersonalLedgerPage;
