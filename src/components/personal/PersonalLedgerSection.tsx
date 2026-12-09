import { useState, useEffect, useMemo } from "react";
import { Plus, CheckCircle2, XCircle, Clock, Trash2, Edit3, Layers, Wallet, TrendingUp, FileSpreadsheet } from "lucide-react";
import CountUp from "react-countup";
import { useAuth } from "../../context/AuthContext";
import { useStealth } from "../../context/StealthContext";
import {
  getPersonalIposForUser,
  exportPersonalRealizedGains,
  getPersonalIpoVersion,
  savePersonalIpo,
} from "../../services/personalIpoService";
import type { PersonalIpoRecord } from "../../types/personal-ipo";
import type { InvestorShare } from "../../types/investor";
import { getInvestorShares } from "../../services/investorService";
import { getDematApplications, getPersonalIpoAllottedShares, getPersonalIpoPendingAmount, getPersonalIpoSales, isRealizedPersonalIpo, summarizePersonalIpoSales } from "../../utils/personalIpoCalculations";
import Button from "../ui/Button";
import Spinner from "../ui/Spinner";
import ApplyPersonalIpoModal from "../ipo/ApplyPersonalIpoModal";
import PersonalIpoResultModal from "../ipo/PersonalIpoResultModal";

type PersonalLedgerSectionProps = {
  targetUserId?: string;
  targetUserName?: string;
  readOnly?: boolean;
  onDataChange?: () => void;
};

const PersonalLedgerSection = ({
  targetUserId,
  targetUserName,
  readOnly = false,
  onDataChange,
}: PersonalLedgerSectionProps) => {
  const { ledgerUser } = useAuth();
  const { isStealthMode, formatStealthMoney, formatStealthName } = useStealth();
  const activeUserId = targetUserId || ledgerUser?.uid;
  const isSelf = activeUserId === ledgerUser?.uid;

  const [ipos, setIpos] = useState<PersonalIpoRecord[]>([]);
  const [investorShares, setInvestorShares] = useState<InvestorShare[]>([]);
  const [investorSharesFailed, setInvestorSharesFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [selectedIpoForResult, setSelectedIpoForResult] = useState<PersonalIpoRecord | null>(null);
  const [selectedIpoForEdit, setSelectedIpoForEdit] = useState<PersonalIpoRecord | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const canModify = Boolean(ledgerUser?.status === "active" && !readOnly && !loadFailed &&
    (isSelf || (targetUserId && (ledgerUser.role === "owner" || ledgerUser.role === "manager"))));
  const recordFor = !isSelf && targetUserId
    ? { uid: targetUserId, name: formatStealthName(targetUserName || "Account holder") }
    : undefined;

  const fetchPersonalIpos = async () => {
    if (!activeUserId) return;
    try {
      setIsLoading(true);
      setLoadFailed(false);
      const data = await getPersonalIposForUser(activeUserId);
      setIpos(data);
    } catch (err) {
      console.error("Failed to fetch personal IPOs", err);
      setIpos([]);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchPersonalIpos();
  }, [activeUserId]);

  useEffect(() => {
    setInvestorShares([]);
    setInvestorSharesFailed(false);
    if (!activeUserId) return;
    let current = true;
    void getInvestorShares(activeUserId).then(
      shares => { if (current) setInvestorShares(shares); },
      () => { if (current) setInvestorSharesFailed(true); },
    );
    return () => { current = false; };
  }, [activeUserId]);

  const metrics = useMemo(() => {
    let totalProfit = investorShares.reduce((total, share) => total + share.amount, 0) / 100;
    let totalBlocked = 0;
    let totalApplications = 0;
    let totalAllottedDemats = 0;
    let totalResolvedDemats = 0;
    let activeCount = 0;
    let closedCount = 0;

    ipos.forEach((ipo) => {
      totalProfit += ipo.netProfit || 0;
      totalApplications += 1;
      totalAllottedDemats += ipo.allottedCount || 0;
      totalResolvedDemats += getDematApplications(ipo).filter((app) => app.result !== "pending").length;
      totalBlocked += getPersonalIpoPendingAmount(ipo);

      if (ipo.status === "applied" || ipo.status === "allotted") {
        activeCount++;
      } else {
        closedCount++;
      }
    });

    const winRate =
      totalResolvedDemats > 0
        ? Math.round((totalAllottedDemats / totalResolvedDemats) * 100)
        : 0;

    return {
      totalProfit,
      totalBlocked,
      totalApplications,
      totalResolvedDemats,
      totalAllottedDemats,
      winRate,
      activeCount,
      closedCount,
    };
  }, [ipos, investorShares]);

  const filteredIpos = useMemo(() => {
    if (filterStatus === "all") return ipos;
    return ipos.filter((i) => i.status === filterStatus);
  }, [ipos, filterStatus]);

  const formatPL = (amount: number) => {
    const isPositive = amount > 0;
    const isNegative = amount < 0;
    const formatted = Math.abs(amount).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });
    const str = isPositive ? `+${formatted}` : isNegative ? `-${formatted}` : formatted;
    return formatStealthMoney(str);
  };

  const getPLColorClass = (pl: number) => {
    if (pl > 0) return "text-ledger-green";
    if (pl < 0) return "text-ledger-red";
    return "text-white";
  };

  const handleExportTax = async () => {
    if (!ledgerUser || !activeUserId || isExporting || (!isSelf && !canModify)) return;
    setExportError("");
    try {
      setIsExporting(true);
      const [currentIpos, currentShares] = await Promise.all([
        getPersonalIposForUser(activeUserId),
        getInvestorShares(activeUserId),
      ]);
      await exportPersonalRealizedGains(
        { name: isSelf ? ledgerUser.name : targetUserName || "Account holder" }, currentIpos, currentShares,
      );
    } catch (e) {
      console.error("Failed to export realized gains", e);
      setExportError("Couldn’t load all entries for the report. Try exporting again.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleDelete = async (ipo: PersonalIpoRecord) => {
    if (!canModify || deletingId || ipo.userId !== activeUserId) return;
    if (!window.confirm(`Are you sure you want to delete "${ipo.ipoName}"?`)) return;
    setDeletingId(ipo.id);
    setDeleteError(null);
    try {
      await savePersonalIpo({ operation: "delete", id: ipo.id, version: getPersonalIpoVersion(ipo.updatedAt) });
      setIpos((prev) => prev.filter((i) => i.id !== ipo.id));
      onDataChange?.();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Couldn’t delete this IPO. Try again.");
      void fetchPersonalIpos();
    } finally {
      setDeletingId(null);
    }
  };

  const solidCardClass =
    "rounded-xl border border-ledger-line bg-[#12171c] p-5 transition-colors hover:border-[#374151]";

  return (
    <div className="space-y-6">
      {/* Metric Cards */}
      <div className="phone-personal-metrics grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Personal Profit */}
        <div className="rounded-2xl border border-ledger-line bg-[#0a0d11] p-6 relative overflow-hidden flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-ledger-gray">
              {isSelf ? "My Personal Profit" : `${formatStealthName(targetUserName || "User")}'s Personal Profit`}
            </span>
            <div className={`mt-2 font-mono text-3xl sm:text-4xl font-bold tracking-tight ${getPLColorClass(metrics.totalProfit)}`}>
              {isStealthMode || metrics.totalProfit === 0 ? formatStealthMoney("₹0") : (
                <CountUp
                  start={0}
                  end={metrics.totalProfit}
                  decimals={2}
                  duration={0.6}
                  formattingFn={(val) => formatPL(val)}
                />
              )}
            </div>
          </div>
          <span className="mt-4 text-[11px] text-ledger-gray">
            Realized IPO gains and investor shares
          </span>
        </div>

        {/* Allotment Success Rate */}
        <div className={solidCardClass}>
          <div className="flex items-center justify-between text-xs text-ledger-gray uppercase tracking-wider">
            <span>Allotment Win Rate</span>
            <TrendingUp className="h-4 w-4 text-ledger-blue" />
          </div>
          <div className="mt-3 font-mono text-3xl font-bold text-white">
            {metrics.winRate}%
          </div>
          <span className="mt-2 block text-xs text-ledger-gray">
            {metrics.totalAllottedDemats} allotted of {metrics.totalResolvedDemats} decided applications
          </span>
        </div>

        {/* Blocked / Active Capital */}
        <div className={solidCardClass}>
          <div className="flex items-center justify-between text-xs text-ledger-gray uppercase tracking-wider">
            <span>Currently Blocked</span>
            <Wallet className="h-4 w-4 text-ledger-amber" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-white">
            {formatStealthMoney(`₹${metrics.totalBlocked.toLocaleString("en-IN")}`)}
          </div>
          <span className="mt-2 block text-xs text-ledger-gray">
            Across {metrics.activeCount} active IPO applications
          </span>
        </div>

        {/* Demat Applications Count */}
        <div className={solidCardClass}>
          <div className="flex items-center justify-between text-xs text-ledger-gray uppercase tracking-wider">
            <span>Total Logged IPOs</span>
            <Layers className="h-4 w-4 text-ledger-primary" />
          </div>
          <div className="mt-3 font-mono text-3xl font-bold text-white">
            {metrics.totalApplications}
          </div>
          <span className="mt-2 block text-xs text-ledger-gray">
            {metrics.closedCount} listed / closed, {metrics.activeCount} pending
          </span>
        </div>
      </div>

      {(investorShares.length > 0 || investorSharesFailed) && (
        <section className="space-y-2 rounded-xl border border-ledger-line bg-ledger-panel p-4">
          <h3 className="font-semibold text-white">Investor profit and loss shares</h3>
          {investorSharesFailed && <p className="text-sm text-ledger-gray" role="status">Couldn’t load investor shares.</p>}
          {investorShares.map((share, index) => (
            <div key={share.id} className="flex flex-wrap justify-between gap-2 border-t border-ledger-line py-2 text-sm">
              <div>
                <p className="text-white">From investor {formatStealthName(share.investorName, index)}</p>
                <p className="text-ledger-gray">{share.ipoName} · {new Date(share.date).toLocaleDateString("en-IN")}</p>
              </div>
              <span className={getPLColorClass(share.amount)}>{formatPL(share.amount / 100)}</span>
            </div>
          ))}
        </section>
      )}

      {/* Action Bar & Filters */}
      <div className="phone-personal-filters flex flex-wrap items-start justify-between gap-4 border-b border-ledger-line pb-4 xl:flex-nowrap xl:items-center">
        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#0e1318] p-1 rounded-lg border border-ledger-line">
          {[
            { id: "all", label: "All" },
            { id: "applied", label: "Applied" },
            { id: "allotted", label: "Allotted" },
            { id: "closed", label: "Closed / Listed" },
            { id: "not_allotted", label: "Not Allotted" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filterStatus === tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition ${
                filterStatus === tab.id
                  ? "bg-ledger-primary text-white shadow-sm"
                  : "text-ledger-gray hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5 max-xl:flex-wrap">
          {(ipos.some(isRealizedPersonalIpo) || investorShares.length > 0) && (isSelf || canModify) && (
            <Button
              type="button"
              variant="secondary"
              onClick={handleExportTax}
              disabled={isExporting}
              className="!py-1.5 !px-3 !text-xs !border-white/10"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5 text-ledger-green" />
              {isExporting ? "Generating..." : "Realized Gains Report"}
            </Button>
          )}

          {canModify && (
            <Button
              type="button"
              onClick={() => setIsApplyModalOpen(true)}
              className="!py-1.5 !px-3.5 !text-xs bg-ledger-blue hover:bg-ledger-blue/90 text-white"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Record Application
            </Button>
          )}
        </div>
      </div>

      {exportError && <p role="alert" className="text-sm text-ledger-amber">{exportError}</p>}
      {deleteError && <p role="alert" className="text-sm text-ledger-amber">{deleteError}</p>}

      {/* Applications Table / Cards */}
      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner label="Loading personal IPOs..." />
        </div>
      ) : loadFailed ? (
        <p role="status" className="text-sm text-ledger-amber">
          Couldn’t load this personal ledger.{" "}
          <button type="button" className="underline" onClick={() => void fetchPersonalIpos()}>Retry</button>
        </p>
      ) : filteredIpos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-ledger-line bg-[#0e1318] p-10 text-center">
          <Layers className="h-10 w-10 text-ledger-gray/40 mx-auto mb-3" />
          <p className="text-sm font-medium text-white mb-1">No personal IPO applications found</p>
          <p className="text-xs text-ledger-gray max-w-sm mx-auto mb-4">
            Record your personal Demat applications, track allotment results for each account, and log your listing profits.
          </p>
          {canModify && (
            <Button
              type="button"
              onClick={() => setIsApplyModalOpen(true)}
              className="!py-1.5 !px-4 !text-xs"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Record First Application
            </Button>
          )}
        </div>
      ) : (
        <div className="xl:overflow-x-auto xl:rounded-xl xl:border xl:border-ledger-line xl:bg-[#0e1318]">
          <table role="table" className="w-full text-left text-xs max-xl:block">
            <thead role="rowgroup" className="border-b border-ledger-line bg-[#12171d] font-semibold uppercase text-ledger-gray max-xl:sr-only">
              <tr role="row">
                <th className="py-3 px-4">IPO Name</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Demats Applied</th>
                <th className="py-3 px-4">Blocked (₹)</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Allotted Cost</th>
                <th className="py-3 px-4">Personal Profit</th>
                {canModify && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody role="rowgroup" className="max-xl:block max-xl:space-y-3 xl:divide-y xl:divide-ledger-line/50">
              {filteredIpos.map((ipo) => {
                const allottedShares = getPersonalIpoAllottedShares(ipo);
                const allottedCost = allottedShares * ipo.pricePerShare;
                const sales = summarizePersonalIpoSales(getPersonalIpoSales(ipo), ipo.pricePerShare);
                const sharesHeld = Math.max(0, allottedShares - sales.sharesSold);
                const nextAction = ipo.status === "applied" ? "Check allotment" : ipo.status === "allotted" ? "Record sale" : "View or update results";
                return (
                  <tr key={ipo.id} role="row" className="phone-personal-row transition max-xl:grid max-xl:grid-cols-2 max-xl:gap-x-3 max-xl:gap-y-4 max-xl:rounded-xl max-xl:border max-xl:border-ledger-line max-xl:bg-[#0e1318] max-xl:p-4 max-xl:[&>td]:min-w-0 xl:hover:bg-white/[0.02]">
                    <td role="cell" className="col-span-2 px-4 py-3.5 max-xl:p-0">
                      <span className="font-semibold text-white block">{ipo.ipoName}</span>
                      {(ipo.status === "applied" ? ipo.allotmentDate : ipo.listingDate) && (
                        <span className="text-xs text-ledger-gray">
                          {ipo.status === "applied" ? `Allotment: ${ipo.allotmentDate}` : `Listing: ${ipo.listingDate}`}
                        </span>
                      )}
                    </td>
                    <td role="cell" className="px-4 py-3.5 font-mono uppercase text-ledger-gray max-xl:p-0">
                      <span aria-hidden="true" className="mb-1 block font-sans normal-case xl:hidden">Category</span>
                      {ipo.category}
                    </td>
                    <td role="cell" className="px-4 py-3.5 font-mono text-white max-xl:p-0">
                      <span aria-hidden="true" className="mb-1 block font-sans text-ledger-gray xl:hidden">Demats Applied</span>
                      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/5">
                        {ipo.applicationsCount} {ipo.applicationsCount === 1 ? "Demat" : "Demats"}
                      </span>
                    </td>
                    <td role="cell" className="px-4 py-3.5 font-mono text-ledger-gray max-xl:p-0 max-xl:whitespace-nowrap">
                      <span aria-hidden="true" className="mb-1 block font-sans xl:hidden">Blocked (₹)</span>
                      {formatStealthMoney(`₹${getPersonalIpoPendingAmount(ipo).toLocaleString("en-IN")}`)}
                    </td>
                    <td role="cell" className="px-4 py-3.5 max-xl:p-0 max-xl:[&>span.inline-flex]:whitespace-nowrap">
                      <span aria-hidden="true" className="mb-1 block text-ledger-gray xl:hidden">Status</span>
                      {ipo.status === "applied" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 text-ledger-amber border border-amber-500/20 text-[11px] font-medium">
                          <Clock className="h-3 w-3" />
                          Results pending
                        </span>
                      )}
                      {ipo.status === "allotted" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/10 text-ledger-blue border border-blue-500/20 text-[11px] font-medium">
                          <CheckCircle2 className="h-3 w-3" />
                          {ipo.allottedCount} Allotted
                        </span>
                      )}
                      {ipo.status === "closed" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-green-500/10 text-ledger-green border border-green-500/20 text-[11px] font-medium">
                          <CheckCircle2 className="h-3 w-3" />
                          Closed / Listed
                        </span>
                      )}
                      {ipo.status === "not_allotted" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-500/10 text-ledger-gray border border-white/10 text-[11px] font-medium">
                          <XCircle className="h-3 w-3" />
                          Not Allotted
                        </span>
                      )}
                      {sharesHeld > 0 && <span className="mt-1 block text-xs text-ledger-gray">{sharesHeld} shares held</span>}
                    </td>
                    <td role="cell" className="px-4 py-3.5 font-mono text-ledger-gray max-xl:p-0 max-xl:whitespace-nowrap">
                      <span aria-hidden="true" className="mb-1 block font-sans xl:hidden">Allotted Cost</span>
                      {ipo.allottedCount > 0
                        ? formatStealthMoney(`₹${allottedCost.toLocaleString("en-IN")}`)
                        : "—"}
                    </td>
                    <td role="cell" className="px-4 py-3.5 font-mono font-semibold max-xl:p-0 max-xl:whitespace-nowrap">
                      <span aria-hidden="true" className="mb-1 block font-sans font-normal text-ledger-gray xl:hidden">Personal Profit</span>
                      {ipo.status === "not_allotted" ? (
                        <span className="text-ledger-gray">₹0</span>
                      ) : (
                        <span className={getPLColorClass(ipo.netProfit)}>
                          {formatPL(ipo.netProfit)}
                        </span>
                      )}
                    </td>
                    {canModify && (
                      <td role="cell" className="col-span-2 px-4 py-3.5 text-right max-xl:border-t max-xl:border-ledger-line max-xl:px-0 max-xl:pb-0 max-xl:pt-2">
                        <div className="flex items-center justify-end gap-1.5 max-xl:gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedIpoForResult(ipo)}
                            className="rounded px-2 py-1.5 text-xs text-ledger-blue transition hover:bg-white/5 max-xl:min-h-11"
                            aria-label={`${nextAction} for ${ipo.ipoName}`}
                          >
                            {nextAction}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedIpoForEdit(ipo)}
                            className="rounded p-1.5 text-ledger-gray transition hover:bg-white/5 hover:text-white max-xl:flex max-xl:h-11 max-xl:w-11 max-xl:items-center max-xl:justify-center"
                            title="Edit Application"
                            aria-label={`Edit application for ${ipo.ipoName}`}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(ipo)}
                            disabled={deletingId !== null}
                            className="rounded p-1.5 text-ledger-gray transition hover:bg-white/5 hover:text-ledger-red disabled:opacity-50 max-xl:flex max-xl:h-11 max-xl:w-11 max-xl:items-center max-xl:justify-center"
                            title="Delete Record"
                            aria-label={`Delete ${ipo.ipoName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <ApplyPersonalIpoModal
        isOpen={isApplyModalOpen || !!selectedIpoForEdit}
        existingIpo={selectedIpoForEdit}
        recordFor={recordFor}
        onClose={() => {
          setIsApplyModalOpen(false);
          setSelectedIpoForEdit(null);
        }}
        onSuccess={() => {
          void fetchPersonalIpos();
          onDataChange?.();
        }}
      />

      <PersonalIpoResultModal
        isOpen={!!selectedIpoForResult}
        onClose={() => setSelectedIpoForResult(null)}
        ipo={selectedIpoForResult}
        onSuccess={() => {
          void fetchPersonalIpos();
          onDataChange?.();
        }}
      />
    </div>
  );
};

export default PersonalLedgerSection;
