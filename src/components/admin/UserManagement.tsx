import { useEffect, useState } from "react";
import { collection, getDocs, doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../../config/firebase";
import { normalizeUserRole, type LedgerUser } from "../../types/user";
import type { Portfolio } from "../../types/portfolio";
import { notificationSender } from "../../services/notificationSender";
import { getPortfolios } from "../../services/portfolioService";
import { getAssignedPortfolioIds } from "../../services/userService";
import DisplayNameForm from "../auth/DisplayNameForm";
import Modal from "../ui/Modal";
import Spinner from "../ui/Spinner";
import { ShieldAlert, UserX, CheckCircle, Clock, XCircle } from "lucide-react";

const UserManagement = () => {
    const [users, setUsers] = useState<LedgerUser[]>([]);
    const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
    const [loading, setLoading] = useState(true);
    const [showDeactivated, setShowDeactivated] = useState(false);
    const [nameTarget, setNameTarget] = useState<LedgerUser | null>(null);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [usersSnap, ports] = await Promise.all([
                getDocs(collection(db, "users")),
                getPortfolios()
            ]);

            const usersData = usersSnap.docs.map(d => {
                const data = d.data();
                return {
                    uid: d.id,
                    name: data.name,
                    role: data.role,
                    status: data.status || (data.active !== false ? "active" : "deactivated"),
                    portfolios: getAssignedPortfolioIds(data),
                } as LedgerUser;
            });

            // Sort users: Owner -> Manager -> Viewer, then alphabetically by name
            usersData.sort((a, b) => {
                const roleOrder: Record<string, number> = { owner: 1, manager: 2, viewer: 3 };
                const orderA = roleOrder[a.role] || 4;
                const orderB = roleOrder[b.role] || 4;
                if (orderA !== orderB) return orderA - orderB;
                return a.name.localeCompare(b.name);
            });
            
            setUsers(usersData);
            setPortfolios(ports.filter(p => p.status !== "archived"));
        } catch (error) {
            console.error("Error fetching data:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleUpdateUser = async (uid: string, updates: Partial<LedgerUser>) => {
        try {
            const previousUser = users.find(u => u.uid === uid);
            
            await updateDoc(doc(db, "users", uid), {
                ...updates,
                updatedAt: serverTimestamp()
            });
            setUsers(prev => prev.map(u => u.uid === uid ? { ...u, ...updates } : u));

            // Automated Notification for account approval
            if (updates.status === "active" && previousUser?.status === "pending") {
                notificationSender.sendToUsers(
                    [uid], 
                    "Account Approved", 
                    "Your account has been approved. You can now access the platform.",
                    "adminAlerts"
                ).catch(e => console.error("Failed to notify user of approval", e));
            }
        } catch (error) {
            console.error("Failed to update user:", error);
            alert("Failed to update user. Please try again.");
            if (updates.status) await fetchData();
        }
    };

    const togglePortfolio = (user: LedgerUser, portfolioId: string) => {
        const hasIt = user.portfolios.includes(portfolioId);
        const newPortfolios = hasIt 
            ? user.portfolios.filter(id => id !== portfolioId)
            : [...user.portfolios, portfolioId];
        
        handleUpdateUser(user.uid, { portfolios: newPortfolios });
    };

    const StatusBadge = ({ status }: { status: string }) => {
        if (status === "active") return <span className="flex items-center text-xs text-ledger-green bg-ledger-green/10 px-2 py-1 rounded"><CheckCircle className="w-3 h-3 mr-1"/> Active</span>;
        if (status === "pending") return <span className="flex items-center text-xs text-orange-400 bg-orange-500/10 px-2 py-1 rounded"><Clock className="w-3 h-3 mr-1"/> Pending</span>;
        return <span className="flex items-center text-xs text-red-400 bg-red-500/10 px-2 py-1 rounded"><UserX className="w-3 h-3 mr-1"/> Deactivated</span>;
    };

    const editNameButton = (user: LedgerUser) => {
        const role = normalizeUserRole(user.role);
        if (role !== "viewer" && role !== "guest") return null;
        return (
            <button
                type="button"
                onClick={() => setNameTarget(user)}
                className="mt-1 block min-h-9 text-left text-xs text-ledger-blue hover:underline"
                aria-label={`Edit name for ${user.name}`}
            >
                Edit name
            </button>
        );
    };

    const pendingActions = (user: LedgerUser) => (
        <div className="flex flex-wrap justify-end gap-2">
            <button
                type="button"
                onClick={() => handleUpdateUser(user.uid, { status: "rejected" })}
                className="flex items-center gap-1.5 rounded px-3 py-2 text-sm font-medium text-red-400 hover:bg-red-400/10 md:text-xs"
                aria-label={`Reject access request for ${user.name}`}
            >
                <XCircle className="h-4 w-4" /> Reject
            </button>
            <button
                type="button"
                onClick={() => handleUpdateUser(user.uid, { status: "active" })}
                className="flex items-center gap-1.5 rounded bg-ledger-green/10 px-3 py-2 text-sm font-medium text-ledger-green hover:bg-ledger-green/20 md:text-xs"
            >
                <CheckCircle className="h-4 w-4" /> Approve
            </button>
        </div>
    );

    if (loading) return <Spinner label="Loading users..." />;

    const filteredUsers = users.filter(user =>
        user.status !== "rejected" && (showDeactivated || user.status !== "deactivated"));

    return (
        <div className="space-y-4">
            <div className="flex justify-end mb-2">
                <label className="flex items-center gap-2 cursor-pointer text-sm text-[#8793a3] hover:text-white transition-colors">
                    <input 
                        type="checkbox" 
                        checked={showDeactivated} 
                        onChange={(e) => setShowDeactivated(e.target.checked)}
                        className="rounded bg-[#101418] border-ledger-line text-ledger-green focus:ring-ledger-green focus:ring-offset-0"
                    />
                    Show deactivated users
                </label>
            </div>

            {/* Desktop View */}
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                    <thead className="text-xs text-[#8793a3] uppercase bg-[#151a20] border-b border-ledger-line">
                        <tr>
                            <th className="px-4 py-3 font-semibold">User</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                            <th className="px-4 py-3 font-semibold">Role</th>
                            <th className="px-4 py-3 font-semibold">Assigned Portfolios</th>
                            <th className="px-4 py-3 font-semibold text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredUsers.map(user => (
                            <tr key={user.uid} className="border-b border-ledger-line last:border-0 hover:bg-[#151a20]/50 transition-colors">
                                <td className="px-4 py-3 font-medium text-white">
                                    <span className="break-words">{user.name}</span>
                                    {editNameButton(user)}
                                </td>
                                <td className="px-4 py-3"><StatusBadge status={user.status} /></td>
                                <td className="px-4 py-3 text-[#9aa6b5] capitalize">{user.role}</td>
                                <td className="px-4 py-3">
                                    {(user.role === 'owner' || user.role === 'manager') ? (
                                        <span className="text-xs text-[#8793a3] italic">All Portfolios (Full Access)</span>
                                    ) : (
                                        <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pr-2 custom-scrollbar">
                                            {portfolios.map(p => {
                                                const isAssigned = user.portfolios.includes(p.id);
                                                return (
                                                    <button
                                                        key={p.id}
                                                        onClick={() => togglePortfolio(user, p.id)}
                                                        className={`px-2 py-1 text-xs rounded border transition-colors ${
                                                            isAssigned 
                                                                ? "bg-ledger-green/20 border-ledger-green text-ledger-green" 
                                                                : "bg-transparent border-ledger-line text-[#8793a3] hover:text-white"
                                                        }`}
                                                    >
                                                        {p.name}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                    {(user.role === 'owner' || user.role === 'manager') ? (
                                        <span className="text-xs text-[#8793a3] italic flex items-center justify-end w-full">Admin</span>
                                    ) : user.status === "pending" ? pendingActions(user) : user.status === "active" ? (
                                        <button 
                                            onClick={() => handleUpdateUser(user.uid, { status: "deactivated" })}
                                            className="text-red-400 hover:text-red-300 text-xs flex items-center justify-end w-full"
                                        >
                                            <ShieldAlert className="w-3 h-3 mr-1" /> Deactivate
                                        </button>
                                    ) : (
                                        <button 
                                            onClick={() => handleUpdateUser(user.uid, { status: "active" })}
                                            className="text-ledger-green hover:text-ledger-green/80 text-xs flex items-center justify-end w-full"
                                        >
                                            <CheckCircle className="w-3 h-3 mr-1" /> Reactivate
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Mobile View */}
            <div className="md:hidden space-y-4">
                {filteredUsers.map(user => (
                    <div key={user.uid} className="bg-[#151a20] border border-ledger-line rounded-lg p-4 space-y-4">
                        <div className="flex justify-between items-start">
                            <div className="min-w-0">
                                <h4 className="break-words text-white font-medium">{user.name}</h4>
                                {editNameButton(user)}
                                <p className="text-[#9aa6b5] text-xs capitalize mt-0.5">{user.role}</p>
                            </div>
                            <StatusBadge status={user.status} />
                        </div>
                        
                        <div>
                            <p className="text-xs text-[#8793a3] uppercase mb-2 font-semibold">Assigned Portfolios</p>
                            {(user.role === 'owner' || user.role === 'manager') ? (
                                <span className="text-xs text-[#8793a3] italic">All Portfolios (Full Access)</span>
                            ) : (
                                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                                    {portfolios.map(p => {
                                        const isAssigned = user.portfolios.includes(p.id);
                                        return (
                                            <button
                                                key={p.id}
                                                onClick={() => togglePortfolio(user, p.id)}
                                                className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                                                    isAssigned 
                                                        ? "bg-ledger-green/20 border-ledger-green text-ledger-green" 
                                                        : "bg-transparent border-ledger-line text-[#8793a3] hover:text-white"
                                                }`}
                                            >
                                                {p.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="pt-3 border-t border-ledger-line/50 flex justify-end">
                            {(user.role === 'owner' || user.role === 'manager') ? (
                                <span className="text-xs text-[#8793a3] italic">Admin Access</span>
                            ) : user.status === "pending" ? pendingActions(user) : user.status === "active" ? (
                                <button 
                                    onClick={() => handleUpdateUser(user.uid, { status: "deactivated" })}
                                    className="text-red-400 hover:text-red-300 text-sm font-medium flex items-center bg-red-400/10 px-3 py-2 rounded"
                                >
                                    <ShieldAlert className="w-4 h-4 mr-1.5" /> Deactivate
                                </button>
                            ) : (
                                <button 
                                    onClick={() => handleUpdateUser(user.uid, { status: "active" })}
                                    className="text-ledger-green hover:text-ledger-green/80 text-sm font-medium flex items-center bg-ledger-green/10 px-3 py-2 rounded"
                                >
                                    <CheckCircle className="w-4 h-4 mr-1.5" /> Reactivate
                                </button>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            {nameTarget && (
                <Modal title="Edit member name" isOpen onClose={() => setNameTarget(null)}>
                    <DisplayNameForm
                        key={nameTarget.uid}
                        uid={nameTarget.uid}
                        currentName={nameTarget.name}
                        onSaved={name => {
                            setUsers(current => current.map(user => user.uid === nameTarget.uid ? { ...user, name } : user));
                            setNameTarget(current => current?.uid === nameTarget.uid ? null : current);
                        }}
                    />
                </Modal>
            )}
        </div>
    );
};

export default UserManagement;
