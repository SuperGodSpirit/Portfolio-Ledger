import { useState } from "react";
import { User, Users } from "lucide-react";
import DashboardShell from "../components/dashboard/DashboardShell";
import DashboardLayout from "../layouts/DashboardLayout";
import NotificationPromptCard from "../components/dashboard/NotificationPromptCard";
import StealthModeButton from "../components/dashboard/StealthModeButton";
import PersonalLedgerPanel from "../components/personal/PersonalLedgerPanel";

const ManagerDashboard = () => {
  const [activeTab, setActiveTab] = useState<"groups" | "personal">("groups");

  const tabSelector = (
    <div className="flex items-center rounded-lg border border-ledger-line bg-[#11171d] p-1">
      <button
        type="button"
        onClick={() => setActiveTab("groups")}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition ${
          activeTab === "groups"
            ? "bg-ledger-primary text-white"
            : "text-ledger-gray hover:text-white"
        }`}
      >
        <Users className="h-3.5 w-3.5" />
        Group Operations
      </button>
      <button
        type="button"
        onClick={() => setActiveTab("personal")}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition ${
          activeTab === "personal"
            ? "bg-ledger-primary text-white"
            : "text-ledger-gray hover:text-white"
        }`}
      >
        <User className="h-3.5 w-3.5" />
        Personal Ledgers
      </button>
    </div>
  );

  return (
    <DashboardLayout
      title="Portfolio Director"
      subtitle={activeTab === "groups" ? "Portfolio operations" : "Personal IPOs & Listing Profits"}
      headerRight={(
        <div className="flex flex-wrap items-center gap-2">
          {tabSelector}
          <StealthModeButton />
        </div>
      )}
    >
      <NotificationPromptCard />
      {activeTab === "groups" ? (
        <DashboardShell mode="manager" basePath="/manager" />
      ) : (
        <PersonalLedgerPanel />
      )}
    </DashboardLayout>
  );
};

export default ManagerDashboard;
