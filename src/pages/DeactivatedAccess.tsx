import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Navigate } from "react-router-dom";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";
import { resubmitAccessRequest } from "../services/userService";

const DeactivatedAccess = () => {
    const { firebaseUser, ledgerUser, isLoading, logout } = useAuth();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState("");

    if (isLoading) {
        return <Spinner label="Checking access" />;
    }

    if (!firebaseUser) {
        return <Navigate to="/login" replace />;
    }

    if (ledgerUser?.status === "pending") {
        return <Navigate to="/pending" replace />;
    }

    const rejected = ledgerUser?.status === "rejected";

    const applyAgain = async () => {
        setIsSubmitting(true);
        setError("");
        try {
            await resubmitAccessRequest(firebaseUser.uid);
        } catch {
            setError("Couldn’t resubmit your request. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#0a0d11] text-white flex flex-col items-center justify-center p-6">
            <div className="max-w-md w-full bg-[#101418] border border-ledger-line rounded p-8 text-center space-y-6">
                <div className="flex justify-center">
                    <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center">
                        <ShieldAlert className="w-8 h-8 text-red-400" />
                    </div>
                </div>
                
                <div>
                    <h2 className="text-xl font-bold text-white mb-2">
                        {rejected ? "Access request declined" : "Account Deactivated"}
                    </h2>
                    <p className="text-[#8793a3] text-sm">
                        {rejected
                            ? "An administrator declined your request. You can apply again with this account."
                            : "Your account has been deactivated by an administrator. You no longer have access to PaisaFolio."}
                    </p>
                </div>

                <div className="pt-4 border-t border-ledger-line/50 space-y-3">
                    {rejected && (
                        <Button type="button" className="w-full" isLoading={isSubmitting} onClick={applyAgain}>
                            {isSubmitting ? "Submitting…" : "Apply again"}
                        </Button>
                    )}
                    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                    <a
                        href="https://t.me/Hi403tou4"
                        target="_blank"
                        rel="noreferrer"
                        className="w-full flex items-center justify-center px-4 py-3 bg-[#151a20] border border-ledger-line text-white font-semibold rounded hover:bg-[#1a2027] transition-colors"
                    >
                        Contact Administrator
                    </a>
                </div>

                <button
                    onClick={logout}
                    className="mt-4 text-sm text-[#8793a3] hover:text-white transition-colors"
                >
                    Sign Out
                </button>
            </div>
        </div>
    );
};

export default DeactivatedAccess;
