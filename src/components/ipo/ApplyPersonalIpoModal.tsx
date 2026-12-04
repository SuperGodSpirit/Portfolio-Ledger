import { useState, useEffect, useId, FormEvent } from "react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { useAuth } from "../../context/AuthContext";
import { createPersonalIpo } from "../../services/personalIpoService";
import type { PersonalIpoFormValues, DematApplicationDetail } from "../../types/personal-ipo";
import { Plus, Trash2, Wallet, Layers } from "lucide-react";

type ApplyPersonalIpoModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  prefill?: {
    ipoName?: string;
    lotSize?: number;
    pricePerShare?: number;
    allotmentDate?: string;
    marketIpoId?: string;
  };
};

const ApplyPersonalIpoModal = ({
  isOpen,
  onClose,
  onSuccess,
  prefill,
}: ApplyPersonalIpoModalProps) => {
  const { ledgerUser, firebaseUser } = useAuth();
  const fieldId = useId();
  const [ipoName, setIpoName] = useState("");
  const [category, setCategory] = useState<"retail" | "shni" | "bhni" | "other">("retail");
  const [lotSize, setLotSize] = useState<number>(1);
  const [pricePerShare, setPricePerShare] = useState<number>(0);
  const [allotmentDate, setAllotmentDate] = useState("");
  const [applications, setApplications] = useState<DematApplicationDetail[]>([
    { id: "demat-1", label: "Demat 1 (Self)", isAllotted: false },
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setIpoName(prefill?.ipoName || "");
      setLotSize(prefill?.lotSize || 1);
      setPricePerShare(prefill?.pricePerShare || 0);
      setAllotmentDate(prefill?.allotmentDate || "");
      setApplications([{ id: "demat-1", label: "Demat 1 (Self)", isAllotted: false }]);
      setCategory("retail");
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, prefill]);

  if (!isOpen) return null;

  const handleAddDemat = () => {
    const nextIdx = applications.length + 1;
    setApplications([
      ...applications,
      { id: `demat-${Date.now()}`, label: `Demat ${nextIdx}`, isAllotted: false },
    ]);
  };

  const handleRemoveDemat = (index: number) => {
    if (applications.length <= 1) return;
    setApplications(applications.filter((_, i) => i !== index));
  };

  const handleLabelChange = (index: number, newLabel: string) => {
    const next = [...applications];
    next[index].label = newLabel;
    setApplications(next);
  };

  const amountPerApplication = lotSize * pricePerShare;
  const totalBlockedAmount = amountPerApplication * applications.length;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ledgerUser) return;
    if (!ipoName.trim()) {
      setError("Please enter the IPO name.");
      return;
    }
    if (pricePerShare <= 0) {
      setError("Please enter a valid price per share.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const userEmail = ledgerUser.email || firebaseUser?.email;
      const values: PersonalIpoFormValues = {
        userId: ledgerUser.uid,
        userName: ledgerUser.name,
        ...(userEmail ? { userEmail } : {}),
        ipoName: ipoName.trim(),
        ...(prefill?.marketIpoId ? { marketIpoId: prefill.marketIpoId } : {}),
        category,
        applicationsCount: applications.length,
        applications,
        lotSize,
        pricePerShare,
        amountPerApplication,
        totalBlockedAmount,
        allotmentDate,
        status: "applied",
        allottedCount: 0,
        netProfit: 0,
      };

      await createPersonalIpo(values, ledgerUser);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to record personal application.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal title="Record Personal IPO Application" isOpen={isOpen} onClose={onClose} maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-5 text-white">
        <div>
          <label htmlFor={`${fieldId}-name`} className="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5">
            IPO Name
          </label>
          <input
            id={`${fieldId}-name`}
            type="text"
            className="w-full h-11 rounded border border-ledger-line bg-[#11171d] px-3.5 text-white outline-none focus:border-ledger-primary transition"
            placeholder="e.g. Tata Technologies"
            value={ipoName}
            onChange={(e) => setIpoName(e.target.value)}
            required
          />
        </div>

        <div className="phone-result-fields grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor={`${fieldId}-category`} className="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5">
              Category
            </label>
            <select
              id={`${fieldId}-category`}
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
              className="w-full h-11 rounded border border-ledger-line bg-[#11171d] px-3 text-white outline-none focus:border-ledger-primary"
            >
              <option value="retail">Retail (1 Lot)</option>
              <option value="shni">sHNI (Small HNI)</option>
              <option value="bhni">bHNI (Big HNI)</option>
              <option value="other">Other / Shareholder</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${fieldId}-price`} className="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5">
              Price / Share (₹)
            </label>
            <input
              id={`${fieldId}-price`}
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              className="w-full h-11 rounded border border-ledger-line bg-[#11171d] px-3 text-white outline-none focus:border-ledger-primary font-mono"
              placeholder="e.g. 500"
              value={pricePerShare || ""}
              onChange={(e) => setPricePerShare(parseFloat(e.target.value) || 0)}
              required
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-lot`} className="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5">
              Shares Per Lot
            </label>
            <input
              id={`${fieldId}-lot`}
              type="number"
              inputMode="numeric"
              min="1"
              className="w-full h-11 rounded border border-ledger-line bg-[#11171d] px-3 text-white outline-none focus:border-ledger-primary font-mono"
              placeholder="e.g. 30"
              value={lotSize || ""}
              onChange={(e) => setLotSize(parseInt(e.target.value, 10) || 1)}
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${fieldId}-date`} className="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5">
            Expected Allotment Date (Optional)
          </label>
          <input
            id={`${fieldId}-date`}
            type="date"
            className="w-full h-11 rounded border border-ledger-line bg-[#11171d] px-3 text-white outline-none focus:border-ledger-primary"
            value={allotmentDate}
            onChange={(e) => setAllotmentDate(e.target.value)}
          />
        </div>

        {/* Multi-Demat Accounts Section */}
        <div className="rounded-xl border border-ledger-line bg-[#0e1318] p-4">
          <div className="mb-3 flex items-center justify-between max-xl:flex-wrap max-xl:gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-ledger-blue" />
              <span className="text-sm font-semibold text-white">
                Demat Accounts Applied ({applications.length})
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              className="!py-1 !px-2.5 !text-xs !border-white/10"
              onClick={handleAddDemat}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Demat
            </Button>
          </div>

          <p className="text-xs text-ledger-gray mb-3">
            If you applied with multiple Demats/PANs (e.g. self, spouse, parents), label them below to track each allotment individually.
          </p>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {applications.map((app, idx) => (
              <div key={app.id} className="flex items-center gap-2">
                <span className="font-mono text-xs text-ledger-gray w-6 text-center">
                  #{idx + 1}
                </span>
                <input
                  type="text"
                  aria-label={`Demat account ${idx + 1} name`}
                  value={app.label}
                  onChange={(e) => handleLabelChange(idx, e.target.value)}
                  placeholder={`Demat #${idx + 1} Nickname`}
                  className="max-xl:min-w-0 flex-1 h-9 rounded border border-ledger-line bg-[#151a20] px-3 text-xs text-white outline-none focus:border-ledger-primary"
                />
                {applications.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveDemat(idx)}
                    aria-label={`Remove Demat account ${idx + 1}`}
                    className="p-1.5 text-ledger-gray hover:text-ledger-red transition"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Financial Summary Preview */}
        <div className="rounded-xl border border-white/5 bg-black/30 p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-ledger-gray max-xl:flex-wrap max-xl:gap-2">
            <span>Amount per Application:</span>
            <span className="font-mono text-white max-xl:ml-auto max-xl:whitespace-nowrap">
              ₹{amountPerApplication.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm font-semibold border-t border-white/5 pt-2 max-xl:flex-wrap max-xl:gap-2">
            <span className="flex items-center gap-1.5 text-ledger-primary">
              <Wallet className="h-4 w-4" />
              Total Blocked Amount:
            </span>
            <span className="font-mono text-ledger-primary text-base max-xl:ml-auto max-xl:whitespace-nowrap">
              ₹{totalBlockedAmount.toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {error && (
          <div className="rounded border border-ledger-error-border bg-ledger-error-bg px-4 py-2 text-xs text-ledger-error-text">
            {error}
          </div>
        )}

        <div className="phone-form-actions flex justify-end gap-3 max-xl:flex-wrap pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Recording..." : "Record Application"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default ApplyPersonalIpoModal;
