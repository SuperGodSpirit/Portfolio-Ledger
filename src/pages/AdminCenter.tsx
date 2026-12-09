import { useState } from "react";
import { Users, Briefcase, Bell, CreditCard } from "lucide-react";
import DashboardLayout from "../layouts/DashboardLayout";
import UserManagement from "../components/admin/UserManagement";
import PortfolioManagement from "../components/admin/PortfolioManagement";
import NotificationsTab from "../components/admin/NotificationsTab";
import DatabaseMaintenance from "../components/admin/DatabaseMaintenance";
import PanDirectory from "../components/admin/PanDirectory";
import { Database } from "lucide-react";

const AdminCenter = () => {
    const [activeTab, setActiveTab] = useState<"users" | "portfolios" | "notifications" | "database" | "pan">("users");

    return (
        <DashboardLayout title="Dashboard" subtitle="Admin Center">

            <div className="mb-6 flex space-x-1 rounded-lg border border-ledger-line bg-[#151a20] p-1 max-sm:grid max-sm:grid-cols-2 max-sm:gap-1 max-sm:space-x-0 sm:w-fit xl:overflow-x-auto">
                <button
                    onClick={() => setActiveTab("users")}
                    className={`flex-1 sm:flex-none flex justify-center items-center space-x-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                        activeTab === "users"
                            ? "bg-[#2a2f36] text-white shadow-sm"
                            : "text-[#8793a3] hover:bg-[#1a2027] hover:text-white"
                    }`}
                >
                    <Users className="h-4 w-4" />
                    <span>Users</span>
                </button>
                <button
                    onClick={() => setActiveTab("portfolios")}
                    className={`flex-1 sm:flex-none flex justify-center items-center space-x-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                        activeTab === "portfolios"
                            ? "bg-[#2a2f36] text-white shadow-sm"
                            : "text-[#8793a3] hover:bg-[#1a2027] hover:text-white"
                    }`}
                >
                    <Briefcase className="h-4 w-4" />
                    <span>Portfolios</span>
                </button>
                <button
                    onClick={() => setActiveTab("notifications")}
                    className={`flex-1 sm:flex-none flex justify-center items-center space-x-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                        activeTab === "notifications"
                            ? "bg-[#2a2f36] text-white shadow-sm"
                            : "text-[#8793a3] hover:bg-[#1a2027] hover:text-white"
                    }`}
                >
                    <Bell className="h-4 w-4" />
                    <span>Notifications</span>
                </button>
                <button
                    onClick={() => setActiveTab("database")}
                    className={`flex-1 sm:flex-none flex justify-center items-center space-x-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                        activeTab === "database"
                            ? "bg-[#2a2f36] text-white shadow-sm"
                            : "text-[#8793a3] hover:bg-[#1a2027] hover:text-white"
                    }`}
                >
                    <Database className="h-4 w-4" />
                    <span>Database</span>
                </button>
                <button
                    onClick={() => setActiveTab("pan")}
                    className={`flex-1 sm:flex-none flex justify-center items-center space-x-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                        activeTab === "pan"
                            ? "bg-[#2a2f36] text-white shadow-sm"
                            : "text-[#8793a3] hover:bg-[#1a2027] hover:text-white"
                    }`}
                >
                    <CreditCard className="h-4 w-4" />
                    <span>PAN cards</span>
                </button>
            </div>

            <div className="rounded-lg border border-ledger-line bg-[#101418] p-3 sm:p-6">
                {activeTab === "users" && <UserManagement />}
                {activeTab === "portfolios" && <PortfolioManagement />}
                {activeTab === "notifications" && <NotificationsTab />}
                {activeTab === "database" && <DatabaseMaintenance />}
                {activeTab === "pan" && <PanDirectory />}
            </div>
        </DashboardLayout>
    );
};

export default AdminCenter;
