import { useState, useEffect, FormEvent } from "react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { useAuth } from "../../context/AuthContext";
import { updatePersonalIpo } from "../../services/personalIpoService";
import type { PersonalIpoRecord, DematApplicationDetail } from "../../types/personal-ipo";
import { getPersonalIpoAllottedShares } from "../../utils/personalIpoCalculations";
import { CheckCircle2, XCircle, TrendingUp } from "lucide-react";

type PersonalIpoResultModalProps = {
  isOpen: boolean;
  onClose: () => void;
  ipo: PersonalIpoRecord | null;
  onSuccess?: () => void;
};

const PersonalIpoResultModal = ({
  isOpen,
  onClose,
  ipo,
  onSuccess,
}: PersonalIpoResultModalProps) => {
  const { ledgerUser } = useAuth();
  const [applications, setApplications] = useState<DematApplicationDetail[]>([]);
  const [sellingPrice, setSellingPrice] = useState<number | "">("");
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && ipo) {
      setApplications(
        ipo.applications.length > 0
          ? ipo.applications.map((app) => ({ ...app }))
          : Array.from({ length: ipo.applicationsCount }).map((_, i) => ({
              id: `demat-${i + 1}`,
              label: `Demat #${i + 1}`,
              isAllotted: ipo.allottedCount > i,
            }))
      );
      setSellingPrice(ipo.sellingPricePerShare ?? "");
      setIsHolding(ipo.status === "allotted" && !ipo.sellingPricePerShare);
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, ipo]);

  if (!isOpen || !ipo) return null;

  const toggleAllotment = (index: number) => {
    const next = [...applications];
    next[index].isAllotted = !next[index].isAllotted;
    setApplications(next);
  };

  const allottedCount = applications.filter((a) => a.isAllotted).length;
  const allottedShares = getPersonalIpoAllottedShares({ ...ipo, applications, allottedCount });
  const costOfAllotted = allottedShares * (ipo.pricePerShare || 0);

  const parsedSellingPrice = typeof sellingPrice === "number" ? sellingPrice : 0;
  const totalProceeds = allottedShares * parsedSellingPrice;
  const netProfit = allottedCount > 0 ? (isHolding ? 0 : totalProceeds - costOfAllotted) : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ledgerUser) return;

    if (applications.some((app) => app.isAllotted && (!Number.isInteger(app.allottedLots ?? 1) || (app.allottedLots ?? 1) < 1))) {
      setError("Enter a positive whole number of lots for each allotted demat.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      let finalStatus: PersonalIpoRecord["status"] = "applied";
      if (allottedCount === 0) {
        finalStatus = "not_allotted";
      } else if (isHolding) {
        finalStatus = "allotted";
      } else {
        finalStatus = "closed";
      }

      await updatePersonalIpo(
        ipo.id,
        {
          applications,
          allottedCount,
          status: finalStatus,
          sellingPricePerShare: isHolding ? null : parsedSellingPrice,
          totalProceeds: isHolding ? null : totalProceeds,
          netProfit: isHolding ? 0 : netProfit,
        },
        ledgerUser
      );

      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to update IPO results.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Update Results: ${ipo.ipoName}`}
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5 text-white">
        {/* Allotment Checklist */}
        <div className="rounded-xl border border-ledger-line bg-[#0e1318] p-4">
          <div className="mb-2 flex items-center justify-between max-xl:flex-wrap max-xl:gap-2">
            <span className="text-sm font-semibold text-white">Allotment Status by Demat ID</span>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/5 text-ledger-gray">
              {allottedCount} / {applications.length} Allotted
            </span>
          </div>
          <p className="text-xs text-ledger-gray mb-3">
            Click each Demat account to toggle whether it received shares.
          </p>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {applications.map((app, idx) => {
              const isAllotted = app.isAllotted;
              return (
                <div key={app.id || idx} className="space-y-2">
                  <button
                    type="button"
                    aria-pressed={isAllotted}
                    onClick={() => toggleAllotment(idx)}
                    className={`flex w-full items-center justify-between max-xl:flex-wrap max-xl:gap-2 p-3 rounded-lg border cursor-pointer transition-all ${
                      isAllotted
                        ? "border-ledger-green/40 bg-ledger-green/10 text-white"
                        : "border-white/5 bg-[#141920] text-ledger-gray hover:border-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 max-xl:min-w-0 max-xl:text-left">
                      {isAllotted ? (
                        <CheckCircle2 className="h-4 w-4 text-ledger-green shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 text-ledger-muted shrink-0" />
                      )}
                      <span className="text-sm font-medium">{app.label}</span>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded uppercase tracking-wider ${
                        isAllotted
                          ? "bg-ledger-green/20 text-ledger-green"
                          : "bg-white/5 text-ledger-gray"
                      }`}
                    >
                      {isAllotted ? "Allotted" : "Not Allotted"}
                    </span>
                  </button>
                  {isAllotted && (
                    <label className="flex items-center gap-2 px-3 text-xs text-ledger-gray">
                      Allotted lots for {app.label}
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={app.allottedLots ?? 1}
                        onChange={(event) => {
                          const allottedLots = Number(event.target.value);
                          setApplications((current) => current.map((entry, index) =>
                            index === idx ? { ...entry, allottedLots } : entry
                          ));
                        }}
                        className="w-20 rounded border border-ledger-line bg-[#151a20] px-2 py-1 text-white"
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Listing Gain / Exit Price if Allotted */}
        {allottedCount > 0 ? (
          <div className="space-y-4 rounded-xl border border-ledger-line bg-[#0e1318] p-4">
            <div className="flex items-center justify-between max-xl:flex-wrap max-xl:gap-2">
              <span className="text-sm font-semibold text-white flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-ledger-green" />
                Listing / Selling Outcome
              </span>
              <label className="flex items-center gap-2 text-xs text-ledger-gray cursor-pointer">
                <input
                  type="checkbox"
                  checked={isHolding}
                  onChange={(e) => setIsHolding(e.target.checked)}
                  className="rounded border-ledger-line bg-[#151a20]"
                />
                <span>Still Holding Shares</span>
              </label>
            </div>

            {!isHolding && (
              <div>
                <label className="block text-xs font-medium text-ledger-gray uppercase tracking-wider mb-1.5">
                  Selling Price Per Share (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ledger-gray font-mono">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="w-full h-11 rounded border border-ledger-line bg-[#151a20] pl-8 pr-4 text-white outline-none focus:border-ledger-primary font-mono"
                    placeholder={`Issue price was ₹${ipo.pricePerShare}`}
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(parseFloat(e.target.value) || "")}
                    required={!isHolding}
                  />
                </div>
              </div>
            )}

            {/* Calculations Preview */}
            <div className="rounded-lg border border-white/5 bg-black/30 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-ledger-gray max-xl:flex-wrap max-xl:gap-2">
                <span>Total Allotted Shares:</span>
                <span className="font-mono text-white max-xl:ml-auto max-xl:whitespace-nowrap">{allottedShares} shares</span>
              </div>
              <div className="flex justify-between text-ledger-gray max-xl:flex-wrap max-xl:gap-2">
                <span>Total Cost of Allotment:</span>
                <span className="font-mono text-white max-xl:ml-auto max-xl:whitespace-nowrap">₹{costOfAllotted.toLocaleString("en-IN")}</span>
              </div>
              {!isHolding && parsedSellingPrice > 0 && (
                <>
                  <div className="flex justify-between text-ledger-gray max-xl:flex-wrap max-xl:gap-2">
                    <span>Total Sale Proceeds:</span>
                    <span className="font-mono text-white max-xl:ml-auto max-xl:whitespace-nowrap">
                      ₹{totalProceeds.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold border-t border-white/5 pt-1.5 text-sm max-xl:flex-wrap max-xl:gap-2">
                    <span>Net Personal Profit:</span>
                    <span
                      className={`font-mono max-xl:ml-auto max-xl:whitespace-nowrap ${
                        netProfit >= 0 ? "text-ledger-green" : "text-ledger-red"
                      }`}
                    >
                      {netProfit >= 0 ? "+" : ""}₹{netProfit.toLocaleString("en-IN")}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-white/5 bg-black/20 p-4 text-center text-xs text-ledger-gray">
            Marked as Not Allotted. All blocked funds (₹
            {ipo.totalBlockedAmount.toLocaleString("en-IN")}) will be released to your bank with ₹0
            profit.
          </div>
        )}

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
            {isSubmitting ? "Saving..." : "Save Results"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default PersonalIpoResultModal;
