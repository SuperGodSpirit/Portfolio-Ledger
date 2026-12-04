import StealthModeButton from "../components/dashboard/StealthModeButton";
import { useAuth } from "../context/AuthContext";
import PersonalLedgerPanel from "../components/personal/PersonalLedgerPanel";
import DashboardLayout from "../layouts/DashboardLayout";

const PersonalLedgerPage = () => {
  const { ledgerUser } = useAuth();

  return (
    <DashboardLayout
      title="PaisaFolio"
      subtitle="Personal ledger"
      headerRight={ledgerUser?.role === "manager" ? <StealthModeButton /> : undefined}
    >
      <PersonalLedgerPanel />
    </DashboardLayout>
  );
};

export default PersonalLedgerPage;
