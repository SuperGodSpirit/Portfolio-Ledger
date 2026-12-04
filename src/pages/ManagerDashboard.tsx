import { useState } from "react";
import { User, Users } from "lucide-react";
import DashboardShell from "../components/dashboard/DashboardShell";
import DashboardLayout from "../layouts/DashboardLayout";
import NotificationPromptCard from "../components/dashboard/NotificationPromptCard";
import PersonalLedgerSection from "../components/personal/PersonalLedgerSection";

const ManagerDashboard = () => {
  const [activeTab, setActiveTab] = useState<"groups" | "personal">("groups");

  const headerRight = (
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
        My Personal Ledger
      </button>
    </div>
  );

  return (
    <DashboardLayout
      title="Portfolio Director"
      subtitle={activeTab === "groups" ? "Portfolio operations" : "My Personal IPOs & Listing Profits"}
      headerRight={headerRight}
    >
      <NotificationPromptCard />
      {activeTab === "groups" ? (
        <DashboardShell mode="manager" basePath="/manager" />
      ) : (
        <PersonalLedgerSection />
      )}
    </DashboardLayout>
  );
};

export default ManagerDashboard;
