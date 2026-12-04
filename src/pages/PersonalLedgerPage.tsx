import PersonalLedgerPanel from "../components/personal/PersonalLedgerPanel";
import DashboardLayout from "../layouts/DashboardLayout";

const PersonalLedgerPage = () => (
  <DashboardLayout title="PaisaFolio" subtitle="Personal ledger">
    <PersonalLedgerPanel />
  </DashboardLayout>
);

export default PersonalLedgerPage;
