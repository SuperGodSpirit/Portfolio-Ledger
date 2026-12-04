import { useEffect, useId, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { updatePersonalIpo } from "../../services/personalIpoService";
import type { DematAllotmentStatus, DematApplicationDetail, PersonalIpoRecord, PersonalIpoSale } from "../../types/personal-ipo";
import { getDematAllottedShares, getDematApplications, getPersonalIpoSales, getPersonalIpoStatus, summarizePersonalIpoSales } from "../../utils/personalIpoCalculations";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  ipo: PersonalIpoRecord | null;
};

const inputClass = "w-full min-w-0 rounded border border-ledger-line bg-[#151a20] px-2.5 py-2 text-white focus:border-ledger-primary focus:outline-none";
const currency = (value: number) => value.toLocaleString("en-IN", { style: "currency", currency: "INR" });
const hasValidSaleNumbers = ({ shares, pricePerShare, charges }: PersonalIpoSale) =>
  Number.isInteger(shares) && shares > 0 && Number.isFinite(pricePerShare) && pricePerShare > 0 &&
  Number.isFinite(charges) && charges >= 0;

const PersonalIpoResultModal = ({ isOpen, onClose, onSuccess, ipo }: Props) => {
  const { ledgerUser } = useAuth();
  const sharesFieldId = useId();
  const [applications, setApplications] = useState<DematApplicationDetail[]>([]);
  const [sales, setSales] = useState<PersonalIpoSale[]>([]);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !ipo) return;
    setApplications(getDematApplications(ipo));
    setSales(getPersonalIpoSales(ipo));
    setError("");
  }, [isOpen, ipo]);

  if (!isOpen || !ipo) return null;

  const allottedAccounts = applications.filter((application) => application.isAllotted);
  const allottedShares = allottedAccounts.reduce((total, account) => total + getDematAllottedShares(account, ipo.lotSize), 0);
  const summary = summarizePersonalIpoSales(sales, ipo.pricePerShare);
  const sharesHeld = Math.max(0, allottedShares - summary.sharesSold);
  const remainingShares = (accountId: string, entries: PersonalIpoSale[], exceptSaleId?: string) => {
    const account = allottedAccounts.find((entry) => entry.id === accountId);
    if (!account) return 0;
    const otherShares = entries.reduce((total, entry) =>
      entry.dematId === accountId && entry.id !== exceptSaleId ? total + Math.max(0, entry.shares) : total, 0);
    return Math.max(0, getDematAllottedShares(account, ipo.lotSize) - otherShares);
  };
  const hasUnfinishedSale = (entries: PersonalIpoSale[]) => entries.some((entry) =>
    !hasValidSaleNumbers(entry) || (!entry.date && !entry.id.startsWith("legacy-")) ||
    entry.shares > remainingShares(entry.dematId, entries, entry.id));
  const nextAvailableAccount = (entries: PersonalIpoSale[]) =>
    allottedAccounts.find((account) => remainingShares(account.id, entries) > 0);
  const unfinished = hasUnfinishedSale(sales);

  const updateAccount = (id: string, changes: Partial<DematApplicationDetail>) => {
    setApplications((current) => current.map((account) => account.id === id ? { ...account, ...changes } : account));
  };

  const updateSale = (id: string, changes: Partial<PersonalIpoSale>) => {
    setSales((current) => current.map((sale) => sale.id === id ? { ...sale, ...changes } : sale));
  };

  const addSale = () => {
    const id = crypto.randomUUID();
    setSales((current) => {
      if (hasUnfinishedSale(current)) return current;
      const account = nextAvailableAccount(current);
      return account ? [...current, { id, dematId: account.id, date: "", shares: 0, pricePerShare: 0, charges: 0 }] : current;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ledgerUser || isSubmitting) return;

    if (allottedAccounts.some((account) => !Number.isInteger(account.allottedLots) || (account.allottedLots ?? 0) < 1 || (account.allottedLots ?? 0) > (account.appliedLots ?? 1))) {
      setError("Enter allotted lots between 1 and the lots applied for each allotted account.");
      return;
    }

    const soldByAccount = new Map<string, number>();
    for (const sale of sales) {
      if (!hasValidSaleNumbers(sale)) {
        setError("Enter a positive whole number of shares, a valid sale price, and fees of zero or more.");
        return;
      }
      const account = allottedAccounts.find((entry) => entry.id === sale.dematId);
      const sold = (soldByAccount.get(sale.dematId) ?? 0) + sale.shares;
      if (!account || sold > getDematAllottedShares(account, ipo.lotSize)) {
        setError("Each sale must belong to an allotted account, and total shares sold cannot exceed that account’s allotment.");
        return;
      }
      soldByAccount.set(sale.dematId, sold);
    }

    setIsSubmitting(true);
    setError("");
    try {
      await updatePersonalIpo(ipo.id, {
        ipoName: ipo.ipoName,
        applications,
        allottedCount: allottedAccounts.length,
        status: getPersonalIpoStatus(applications, ipo.lotSize, summary.sharesSold),
        sales,
        sellingPricePerShare: null,
        totalProceeds: sales.length ? summary.grossProceeds : null,
        netProfit: summary.netProfit,
      }, ledgerUser, ipo.updatedAt);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save IPO results.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal title={`Update Results: ${ipo.ipoName}`} isOpen={isOpen} onClose={onClose} maxWidth="max-w-2xl">
      <form className="space-y-5" onSubmit={handleSubmit}>
        <section aria-label="Allotment by demat account" className="space-y-3 rounded-xl border border-ledger-line bg-[#0e1318] p-4">
          <h3 className="text-sm font-semibold text-white">Allotment by demat account</h3>
          {applications.map((account) => (
            <div key={account.id} className="grid items-start gap-2 rounded border border-ledger-line p-3 sm:grid-cols-3">
              <div className="text-sm font-medium text-white">{account.label}<div className="text-xs text-ledger-gray">{account.appliedLots} lots applied</div></div>
              <label className="text-xs text-ledger-gray">
                Result
                <select className={inputClass} aria-label={`Result for ${account.label}`} value={account.result} onChange={(event) => {
                  const result = event.target.value as DematAllotmentStatus;
                  updateAccount(account.id, { result, isAllotted: result === "allotted", allottedLots: result === "allotted" ? account.allottedLots || 1 : 0 });
                }}>
                  <option value="pending">Pending</option>
                  <option value="allotted">Allotted</option>
                  <option value="not_allotted">Not allotted</option>
                </select>
              </label>
              {account.isAllotted && (
                <label className="text-xs text-ledger-gray">
                  Allotted lots
                  <input className={inputClass} aria-label={`Allotted lots for ${account.label}`} type="number" inputMode="numeric" min="1" max={account.appliedLots} step="1" required
                    value={account.allottedLots ?? 1} onChange={(event) => updateAccount(account.id, { allottedLots: Number(event.target.value) })} />
                </label>
              )}
            </div>
          ))}
        </section>

        {(allottedAccounts.length > 0 || sales.length > 0) && (
          <section className="space-y-3 rounded-xl border border-ledger-line bg-[#0e1318] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Sales and charges</h3>
              <Button type="button" variant="secondary" onClick={addSale}
                disabled={isSubmitting || unfinished || !nextAvailableAccount(sales)}>
                <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add Sale
              </Button>
            </div>
            {unfinished && <p className="text-xs text-ledger-gray">Finish the current sale before adding another.</p>}
            {sales.length === 0 && <p className="text-sm text-ledger-gray">Record a sale when you sell some or all of your shares.</p>}
            {sales.map((sale) => {
              const limit = remainingShares(sale.dematId, sales, sale.id);
              const inputId = `${sharesFieldId}-${sale.id}`;
              return (
                <div key={sale.id} className="grid gap-2 rounded border border-ledger-line p-3 min-[420px]:grid-cols-2 sm:grid-cols-3">
                  <label className="text-xs text-ledger-gray">
                    Demat account
                    <select className={inputClass} value={sale.dematId} onChange={(event) => updateSale(sale.id, { dematId: event.target.value })} required>
                      {!allottedAccounts.some((account) => account.id === sale.dematId) && <option value={sale.dematId}>Account no longer allotted</option>}
                      {allottedAccounts.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-ledger-gray">Sale date
                    <input className={inputClass} type="date" required={!sale.id.startsWith("legacy-")} value={sale.date} onChange={(event) => updateSale(sale.id, { date: event.target.value })} />
                  </label>
                  <div className="min-w-0 text-xs text-ledger-gray">
                    <label htmlFor={inputId}>Shares sold</label>
                    <div className="flex items-stretch gap-2">
                      <input id={inputId} className={inputClass} type="number" inputMode="numeric" min="1" max={limit} step="1" required
                        value={sale.shares || ""} onChange={(event) => updateSale(sale.id, { shares: Number(event.target.value) })} />
                      <Button type="button" variant="secondary" className="shrink-0 px-2.5"
                        disabled={limit === 0 || isSubmitting} onClick={() => updateSale(sale.id, { shares: limit })}>Max</Button>
                    </div>
                  </div>
                  <label className="text-xs text-ledger-gray">Sale price per share (₹)
                    <input className={inputClass} type="number" inputMode="decimal" min="0.01" step="0.01" required value={sale.pricePerShare || ""} onChange={(event) => updateSale(sale.id, { pricePerShare: Number(event.target.value) })} />
                  </label>
                  <label className="text-xs text-ledger-gray">Fees and Charges (₹)
                    <input className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" value={sale.charges || ""} onChange={(event) => updateSale(sale.id, { charges: Number(event.target.value) })} />
                  </label>
                  <button type="button" className="self-end justify-self-end p-2 text-ledger-gray hover:text-ledger-red"
                    onClick={() => setSales((current) => current.filter((entry) => entry.id !== sale.id))} aria-label="Remove sale"><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded bg-black/25 p-3 text-sm text-ledger-gray [&>dd]:whitespace-nowrap [&>dd]:text-right">
              <dt>Shares held</dt><dd className="font-mono text-white">{sharesHeld}</dd>
              <dt>Gross sale proceeds</dt><dd className="font-mono text-white">{currency(summary.grossProceeds)}</dd>
              <dt>Selling charges</dt><dd className="font-mono text-white">{currency(summary.charges)}</dd>
              <dt>Net sale proceeds</dt><dd className="font-mono text-white">{currency(summary.netProceeds)}</dd>
              <dt>Cost of shares sold</dt><dd className="font-mono text-white">{currency(summary.soldCost)}</dd>
              <dt className="font-semibold text-white">Realized profit / loss</dt>
              <dd className={`font-mono ${summary.netProfit < 0 ? "text-ledger-red" : "text-ledger-green"}`}>{currency(summary.netProfit)}</dd>
            </dl>
          </section>
        )}

        {error && <p role="alert" className="rounded border border-ledger-error-border bg-ledger-error-bg p-3 text-sm text-ledger-error-text">{error}</p>}
        <div className="phone-form-actions flex flex-wrap justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save Results"}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default PersonalIpoResultModal;
