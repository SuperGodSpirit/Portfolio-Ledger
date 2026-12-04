import { useState, useEffect, useId, useRef, type FormEvent } from "react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import IpoNamePicker from "./IpoNamePicker";
import { useAuth } from "../../context/AuthContext";
import { getPersonalIpoVersion, savePersonalIpo } from "../../services/personalIpoService";
import type { PersonalIpoApplicationInput, PersonalIpoRecord, DematApplicationDetail } from "../../types/personal-ipo";
import { getDematAllottedShares, getDematApplications, getPersonalIpoSales } from "../../utils/personalIpoCalculations";
import { Plus, Trash2, Wallet, Layers } from "lucide-react";

type ApplyPersonalIpoModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  existingIpo?: PersonalIpoRecord | null;
  recordFor?: { uid: string; name: string };
  prefill?: {
    ipoName?: string;
    lotSize?: number;
    pricePerShare?: number;
    allotmentDate?: string;
    listingDate?: string;
    marketIpoId?: string;
  };
};

const ApplyPersonalIpoModal = ({
  isOpen,
  onClose,
  onSuccess,
  existingIpo,
  recordFor,
  prefill,
}: ApplyPersonalIpoModalProps) => {
  const { ledgerUser } = useAuth();
  const saving = useRef(false);
  const createId = useRef<string | null>(null);
  const fieldId = useId();
  const [ipoName, setIpoName] = useState("");
  const [listing, setListing] = useState<{ marketIpoId?: string; listingDate?: string | null } | null>(null);
  const [category, setCategory] = useState<"retail" | "shni" | "bhni" | "other">("retail");
  const [lotSize, setLotSize] = useState("");
  const [pricePerShare, setPricePerShare] = useState<number>(0);
  const [allotmentDate, setAllotmentDate] = useState("");
  const [applications, setApplications] = useState<DematApplicationDetail[]>([
    { id: "demat-1", label: "Demat 1 (Self)", isAllotted: false, result: "pending", appliedLots: 1 },
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const knownLotSize = existingIpo?.lotSize ?? prefill?.lotSize;
      setIpoName(existingIpo?.ipoName ?? prefill?.ipoName ?? "");
      setListing(prefill ?? null);
      setLotSize(knownLotSize ? String(knownLotSize) : "");
      setPricePerShare(existingIpo?.pricePerShare ?? prefill?.pricePerShare ?? 0);
      setAllotmentDate(existingIpo?.allotmentDate ?? prefill?.allotmentDate ?? "");
      setApplications(existingIpo ? getDematApplications(existingIpo) : [
        { id: "demat-1", label: "Demat 1 (Self)", isAllotted: false, result: "pending", appliedLots: 1 },
      ]);
      setCategory(existingIpo?.category ?? "retail");
      setError(null);
    } else {
      createId.current = null;
    }
  }, [isOpen, prefill, existingIpo]);

  if (!isOpen) return null;

  const handleAddDemat = () => {
    const nextIdx = applications.length + 1;
    setApplications([
      ...applications,
      { id: crypto.randomUUID(), label: `Demat ${nextIdx}`, isAllotted: false, result: "pending", appliedLots: 1 },
    ]);
  };

  const handleRemoveDemat = (index: number) => {
    if (applications.length <= 1) return;
    setApplications(applications.filter((_, i) => i !== index));
  };

  const updateApplication = (index: number, changes: Partial<DematApplicationDetail>) => {
    setApplications((current) => current.map((application, i) => i === index ? { ...application, ...changes } : application));
  };

  const sharesPerLot = Number(lotSize);
  const amountPerApplication = sharesPerLot * pricePerShare;
  const totalBlockedAmount = amountPerApplication * applications.reduce((total, app) => total + (app.appliedLots ?? 1), 0);
  const recordedSales = existingIpo ? getPersonalIpoSales(existingIpo) : [];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ledgerUser || saving.current) return;
    if (!ipoName.trim()) {
      setError("Please enter the IPO name.");
      return;
    }
    if (pricePerShare <= 0) {
      setError("Please enter a valid price per share.");
      return;
    }
    if (!Number.isInteger(sharesPerLot) || sharesPerLot < 1 ||
      applications.some((app) => !Number.isInteger(app.appliedLots) || (app.appliedLots ?? 0) < Math.max(1, app.allottedLots ?? 0))) {
      setError("Enter whole numbers for shares per lot and lots applied. Applied lots must cover each recorded allotment.");
      return;
    }
    const wouldExceedAllotment = applications.some((app) => {
      const soldShares = recordedSales.filter((sale) => sale.dematId === app.id).reduce((total, sale) => total + sale.shares, 0);
      return soldShares > getDematAllottedShares(app, sharesPerLot);
    });
    if (wouldExceedAllotment) {
      setError("This change would leave fewer allotted shares than already sold. Correct the sale in Results first.");
      return;
    }

    saving.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      const application: PersonalIpoApplicationInput = {
        ipoName: ipoName.trim(),
        category,
        applications: applications.map(({ id, label, appliedLots }) => ({ id, label, appliedLots: appliedLots ?? 1 })),
        lotSize: sharesPerLot,
        pricePerShare,
        allotmentDate,
      };

      if (existingIpo) {
        await savePersonalIpo({
          operation: "application",
          id: existingIpo.id,
          version: getPersonalIpoVersion(existingIpo.updatedAt),
          application,
        });
      } else {
        createId.current ??= crypto.randomUUID();
        await savePersonalIpo({
          operation: "create",
          id: createId.current,
          ...(recordFor && { viewerId: recordFor.uid }),
          ...(recordFor && { viewerId: recordFor.uid }),
          application: {
            ...application,
            ...(listing?.marketIpoId ? { marketIpoId: listing.marketIpoId } : {}),
            ...(listing?.listingDate ? { listingDate: listing.listingDate } : {}),
          },
        });
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record personal application.");
    } finally {
      saving.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Modal title={existingIpo ? "Edit Personal IPO Application" : "Record Personal IPO Application"}
      isOpen={isOpen} onClose={() => { if (!saving.current) onClose(); }} closeDisabled={isSubmitting} maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-5 text-white">
        {recordFor && <p className="text-sm text-ledger-gray">Viewer’s ledger <strong className="text-white">{recordFor.name}</strong></p>}
        <IpoNamePicker value={ipoName}
          onChange={(name) => { setIpoName(name); setListing(null); }}
          onSelect={existingIpo ? undefined : (ipo) => {
            setIpoName(ipo.name);
            setListing(ipo);
            setPricePerShare(ipo.priceMax ?? 0);
            setLotSize(ipo.lotSize === null ? "" : String(ipo.lotSize));
            setAllotmentDate(ipo.allotmentDate ?? "");
          }}
          inputClass="w-full h-11 rounded border border-ledger-line bg-[#11171d] px-3.5 text-white outline-none focus:border-ledger-primary transition"
          labelClass="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5" />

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
              <option value="retail">Retail</option>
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
              min="0.01"
              step={pricePerShare === existingIpo?.pricePerShare ? "any" : "0.01"}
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
              placeholder="1"
              value={lotSize}
              onChange={(e) => setLotSize(e.target.value)}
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
                  value={app.label}
                  onChange={(e) => updateApplication(idx, { label: e.target.value })}
                  aria-label={`Demat account ${idx + 1} name`}
                  placeholder={`Demat #${idx + 1} Nickname`}
                  className="max-xl:min-w-0 flex-1 h-9 rounded border border-ledger-line bg-[#151a20] px-3 text-xs text-white outline-none focus:border-ledger-primary"
                />
                <label className="w-20 shrink-0 text-xs text-ledger-gray">
                  Lots applied
                  <input type="number" inputMode="numeric" min={Math.max(1, app.allottedLots ?? 0)} step="1" required
                    value={app.appliedLots || ""}
                    onChange={(e) => updateApplication(idx, { appliedLots: Number(e.target.value) })}
                    aria-label={`Lots applied for ${app.label}`}
                    className="mt-1 w-full rounded border border-ledger-line bg-[#151a20] px-2 py-1.5 font-mono text-white" />
                </label>
                {applications.length > 1 && app.result === "pending" && (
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
            <span>Amount per lot</span>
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
            {isSubmitting ? "Saving…" : existingIpo ? "Save Application" : "Record Application"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default ApplyPersonalIpoModal;
