import { useState } from "react";
import DashboardShell from "../components/dashboard/DashboardShell";
import DashboardLayout from "../layouts/DashboardLayout";
import { useAuth } from "../context/AuthContext";
import NotificationPromptCard from "../components/dashboard/NotificationPromptCard";
import PersonalLedgerSection from "../components/personal/PersonalLedgerSection";
import { User, Users } from "lucide-react";

const ViewerDashboard = () => {
  const { ledgerUser } = useAuth();
  const [selectedPortfolio, setSelectedPortfolio] = useState<string>("all");
  const portfolios = ledgerUser?.portfolios || [];
  const hasGroupPortfolios = portfolios.length > 0;

  // If user has group portfolios, allow toggling between personal and group
  const [activeTab, setActiveTab] = useState<"personal" | "groups">(
    hasGroupPortfolios ? "personal" : "personal"
  );

  const formatPortfolioName = (id: string) => {
    return id.replace(/portfolio/i, "Portfolio ");
  };

  const showDropdown = hasGroupPortfolios && portfolios.length > 1 && activeTab === "groups";

  const headerRight = (
    <div className="flex items-center gap-3 max-xl:flex-wrap">
      {hasGroupPortfolios && (
        <div className="flex items-center rounded-lg border border-ledger-line bg-[#11171d] p-1">
          <button
            onClick={() => setActiveTab("personal")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition ${
              activeTab === "personal"
                ? "bg-ledger-primary text-white"
                : "text-ledger-gray hover:text-white"
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Personal Ledger
          </button>
          <button
            onClick={() => setActiveTab("groups")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition ${
              activeTab === "groups"
                ? "bg-ledger-primary text-white"
                : "text-ledger-gray hover:text-white"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Group Portfolios
          </button>
        </div>
      )}

      {showDropdown && (
        <select
          value={selectedPortfolio}
          onChange={(e) => setSelectedPortfolio(e.target.value)}
          className="bg-[#151a20] border border-ledger-line text-white rounded px-3 py-1.5 text-xs outline-none focus:border-ledger-primary"
        >
          <option value="all">All Portfolios</option>
          {portfolios.map((p) => (
            <option key={p} value={p}>
              {formatPortfolioName(p)}
            </option>
          ))}
        </select>
      )}
    </div>
  );

  const subtitle =
    activeTab === "personal"
      ? "My Personal IPOs & Listing Profits"
      : portfolios.length > 1
      ? selectedPortfolio === "all"
        ? "All Group Portfolios"
        : formatPortfolioName(selectedPortfolio)
      : portfolios.length > 0
      ? formatPortfolioName(portfolios[0])
      : "Group Portfolios";

  return (
    <DashboardLayout
      title="Investor Dashboard"
      subtitle={subtitle}
      headerRight={headerRight}
      readOnly
    >
      <NotificationPromptCard />

      {activeTab === "personal" ? (
        <PersonalLedgerSection />
      ) : (
        <DashboardShell
          mode="viewer"
          basePath="/viewer"
          portfolioIdFilter={selectedPortfolio}
          readOnly
        />
      )}
    </DashboardLayout>
  );
};

export default ViewerDashboard;
