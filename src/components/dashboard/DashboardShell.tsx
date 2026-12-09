import {
  FileClock,
  Plus,
  Users,
  WalletCards,
  Activity,
  Briefcase,
  Trophy,
  UserCheck,
  Layers,
  ExternalLink,
  User,
  Wallet,
} from "lucide-react";
import CountUp from "react-countup";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getTrueIpoStatus } from "../../utils/ipoUtils";
import { getIpos, filterIposForUser } from "../../services/ipoService";
import { getAllPersonalIpos } from "../../services/personalIpoService";
import { getInvestorShareTotals } from "../../services/investorService";
import type { InvestorShareTotal } from "../../types/investor";
import type { PersonalIpoRecord } from "../../types/personal-ipo";
import { useAuth } from "../../context/AuthContext";
import { useStealth } from "../../context/StealthContext";
import type { IpoRecord } from "../../types/ipo";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import PortfolioAccessPanel from "./PortfolioAccessPanel";
import StealthModeButton from "./StealthModeButton";
import PersonalLedgerSection from "../personal/PersonalLedgerSection";
import ApplyPersonalIpoModal from "../ipo/ApplyPersonalIpoModal";

type DashboardShellProps = {
  mode: "owner" | "manager" | "viewer";
  basePath: "/owner" | "/manager" | "/viewer";
  readOnly?: boolean;
  portfolioIdFilter?: string;
};

// The two original portfolios used the local member code H before this account had a UID.
const himanshuAccount = {
  uid: "3pLqHaL0bWgOSaW9VlTDkifTEwB2",
  name: "Himanshujii",
  legacyPortfolioIds: new Set(["portfolioAlpha", "portfolioBeta"]),
};

const DashboardShell = ({
  basePath,
  readOnly = false,
  portfolioIdFilter,
}: DashboardShellProps) => {
  const { ledgerUser } = useAuth();
  const { isStealthMode, formatStealthMoney, formatStealthName } = useStealth();
  const [ipos, setIpos] = useState<IpoRecord[]>([]);
  const [personalIpos, setPersonalIpos] = useState<PersonalIpoRecord[] | null>(null);
  const [investorShareTotals, setInvestorShareTotals] = useState<InvestorShareTotal[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Perspective for Owner: combined (default) | groups | solo
  const [viewPerspective, setViewPerspective] = useState<"combined" | "groups" | "solo">("combined");

  // Drilldown modal for inspecting a specific member's personal applications
  const [selectedMember, setSelectedMember] = useState<{ userId: string; userName: string } | null>(null);

  // Modal for owner to record their own personal IPO
  const [isOwnerApplyOpen, setIsOwnerApplyOpen] = useState(false);

  const isOwner = ledgerUser?.role === "owner";
  const canViewPersonalDirectory = ledgerUser?.status === "active" &&
    (isOwner || ledgerUser.role === "manager");
  const directoryProfitAvailable = personalIpos !== null && investorShareTotals !== null;

  const refreshPersonalIpos = async () => {
    if (!canViewPersonalDirectory) return;
    try {
      const pIpos = await getAllPersonalIpos();
      setPersonalIpos(pIpos);
    } catch (err) {
      console.error("Failed to refresh personal IPOs", err);
    }
  };

  useEffect(() => {
    let current = true;
    const fetchDashboardData = async () => {
      try {
        if (!ledgerUser) return;
        const [allIpos, pIpos, shareTotals] = await Promise.all([
          getIpos(ledgerUser),
          canViewPersonalDirectory
            ? getAllPersonalIpos().catch((err) => {
                console.error("Failed to fetch personal IPOs", err);
                return null;
              })
            : Promise.resolve([]),
          canViewPersonalDirectory ? getInvestorShareTotals().catch((err) => {
            console.error("Failed to fetch investor share totals", err);
            return null;
          }) : Promise.resolve(null),
        ]);
        if (!current) return;

        let filtered = filterIposForUser(allIpos, ledgerUser);
        if (portfolioIdFilter && portfolioIdFilter !== "all") {
          filtered = filtered.filter((i) => i.portfolioId === portfolioIdFilter);
        }
        setIpos(filtered);
        setPersonalIpos(pIpos);
        setInvestorShareTotals(shareTotals);
      } catch (error) {
        console.error("Failed to fetch dashboard data", error);
      } finally {
        if (current) setIsLoading(false);
      }
    };

    void fetchDashboardData();
    return () => { current = false; };
  }, [readOnly, ledgerUser, portfolioIdFilter, canViewPersonalDirectory]);

  const metrics = useMemo(() => {
    const activeIpos = ipos.filter((ipo) => getTrueIpoStatus(ipo) === "active");

    const portfolioProfits: Record<string, number> = {};
    const portfolioCounts: Record<string, number> = {};
    const portfolioBestIpo: Record<string, { name: string; pl: number }> = {};
    const userPortfolioProfits: Record<string, number> = {};

    let totalProfitLoss = 0;
    let userShareTotal = 0;

    let bestIpo: { name: string; pl: number; portfolio: string } | null = null;
    let worstIpo: { name: string; pl: number } | null = null;

    let totalProfitableCount = 0;
    let totalAllottedCount = 0;

    let totalSettledCount = 0;
    let totalArchivedCount = ipos.filter((i) => i.status === "archived").length;
    let totalPendingCount = 0;

    let pendingReceivable = 0;
    let pendingPayable = 0;

    const memberPerformance = new Map<string, { key: string; name: string; total: number; isCurrentUser: boolean }>();
    const monthlyPerformance: Record<
      string,
      { month: string; portfolios: Record<string, number>; userShare: number; timestamp: number }
    > = {};

    ipos.forEach((ipo) => {
      const snap = ipo.calculationSnapshot;
      if (!snap) return;

      (snap.settlementInstructions || []).forEach((inst) => {
        if (inst.status === "pending" || !inst.status) {
          totalPendingCount++;
          if (inst.from === ledgerUser?.name) pendingPayable += inst.amount;
          if (inst.to === ledgerUser?.name) pendingReceivable += inst.amount;
        } else if (inst.status === "settled") {
          totalSettledCount++;
        }
      });

      if (ipo.status !== "active") return;

      const pl = snap.totalProfitLoss;
      totalProfitLoss += pl;
      portfolioProfits[ipo.portfolioId] = (portfolioProfits[ipo.portfolioId] || 0) + pl;
      portfolioCounts[ipo.portfolioId] = (portfolioCounts[ipo.portfolioId] || 0) + 1;

      if (bestIpo === null || pl > bestIpo.pl)
        bestIpo = { name: ipo.ipoName, pl, portfolio: ipo.portfolioName };
      if (worstIpo === null || pl < worstIpo.pl) worstIpo = { name: ipo.ipoName, pl };

      const currentBest = portfolioBestIpo[ipo.portfolioId];
      if (!currentBest || pl > currentBest.pl) {
        portfolioBestIpo[ipo.portfolioId] = { name: ipo.ipoName, pl };
      }

      const isAllotted = Object.values(ipo.memberEntries).some(
        (m) => (m.allottedLots ?? 0) > 0 || m.allottedAmount > 0
      );

      if (pl > 0) totalProfitableCount++;
      if (isAllotted) totalAllottedCount++;

      const userEntitlement = (snap.memberEntitlements || []).find(
        (e) => e.memberName === ledgerUser?.name
      );
      if (userEntitlement) {
        userPortfolioProfits[ipo.portfolioId] =
          (userPortfolioProfits[ipo.portfolioId] || 0) + userEntitlement.entitled;
        userShareTotal += userEntitlement.entitled;
      }

      // Resolve the legacy identity for display without altering historical entitlements.
      (snap.memberEntitlements || []).forEach((entitlement) => {
        const isLegacyHimanshu = himanshuAccount.legacyPortfolioIds.has(ipo.portfolioId) &&
          entitlement.memberCode === "H" && entitlement.memberName === "Himanshu";
        const isHimanshujii = isLegacyHimanshu || entitlement.memberCode === himanshuAccount.uid;
        const name = isHimanshujii ? himanshuAccount.name : entitlement.memberName;
        const key = isHimanshujii ? `uid:${himanshuAccount.uid}` : `name:${name}`;
        const entry = memberPerformance.get(key);
        if (entry) {
          entry.total += entitlement.entitled;
          return;
        }
        memberPerformance.set(key, {
          key,
          name,
          total: entitlement.entitled,
          isCurrentUser: isHimanshujii ? ledgerUser?.uid === himanshuAccount.uid : ledgerUser?.name === name,
        });
      });

      // Monthly Timeline
      if (ipo.allotmentDate) {
        const dateParts = ipo.allotmentDate.split("-");
        if (dateParts.length === 3) {
          const date = new Date(
            parseInt(dateParts[0]),
            parseInt(dateParts[1]) - 1,
            parseInt(dateParts[2])
          );
          if (!isNaN(date.getTime())) {
            const monthKey = date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
            if (!monthlyPerformance[monthKey]) {
              monthlyPerformance[monthKey] = {
                month: monthKey,
                portfolios: {},
                userShare: 0,
                timestamp: date.getTime(),
              };
            }
            monthlyPerformance[monthKey].portfolios[ipo.portfolioId] =
              (monthlyPerformance[monthKey].portfolios[ipo.portfolioId] || 0) + pl;
            if (userEntitlement) {
              monthlyPerformance[monthKey].userShare += userEntitlement.entitled;
            }
          }
        }
      }
    });

    const monthlyTimeline = Object.values(monthlyPerformance).sort(
      (a, b) => b.timestamp - a.timestamp
    );
    const memberLeaderboard = Array.from(memberPerformance.values())
      .sort((a, b) => b.total - a.total);

    return {
      totalProfitLoss,
      portfolioProfits,
      portfolioCounts,
      portfolioBestIpo,
      userPortfolioProfits,
      totalCount: activeIpos.length,
      userShareTotal,
      bestIpo: bestIpo as { name: string; pl: number; portfolio: string } | null,
      worstIpo: worstIpo as { name: string; pl: number } | null,
      totalProfitableCount,
      totalAllottedCount,
      pendingReceivable,
      pendingPayable,
      netSettlementPosition: pendingReceivable - pendingPayable,
      totalSettledCount,
      totalArchivedCount,
      totalPendingCount,
      monthlyTimeline,
      memberLeaderboard,
    };
  }, [ipos, ledgerUser]);

  // Personal metrics across all users & owner's own solo data
  const ownerPersonalMetrics = useMemo(() => {
    let ownerSoloProfit = 0;
    let ownerSoloCount = 0;
    let allUsersPersonalProfit = 0;
    const userMap: Record<
      string,
      {
        userId: string;
        userName: string;
        count: number;
        demats: number;
        allottedDemats: number;
        profit: number;
      }
    > = {};

    (personalIpos ?? []).forEach((p) => {
      allUsersPersonalProfit += p.netProfit || 0;
      if (p.userId === ledgerUser?.uid) {
        ownerSoloProfit += p.netProfit || 0;
        ownerSoloCount++;
      }

      if (!userMap[p.userId]) {
        userMap[p.userId] = {
          userId: p.userId,
          userName: p.userName || "Investor",
          count: 0,
          demats: 0,
          allottedDemats: 0,
          profit: 0,
        };
      }
      userMap[p.userId].count++;
      userMap[p.userId].demats += p.applicationsCount || 1;
      userMap[p.userId].allottedDemats += p.allottedCount || 0;
      userMap[p.userId].profit += p.netProfit || 0;
    });

    for (const share of investorShareTotals ?? []) {
      const member = userMap[share.userId] ??= {
        userId: share.userId, userName: share.userName, count: 0, demats: 0, allottedDemats: 0, profit: 0,
      };
      member.profit += share.amount / 100;
    }
    const memberSoloDirectory = Object.values(userMap).sort((a, b) => b.profit - a.profit);

    return {
      ownerSoloProfit,
      ownerSoloCount,
      allUsersPersonalProfit,
      totalEcosystemProfit: metrics.totalProfitLoss + allUsersPersonalProfit,
      ownerTotalTakeHome: ownerSoloProfit + metrics.userShareTotal,
      memberSoloDirectory,
    };
  }, [personalIpos, investorShareTotals, ledgerUser, metrics.totalProfitLoss, metrics.userShareTotal]);

  const formatPL = (amount: number, maximumFractionDigits = 0) => {
    const isPositive = amount > 0;
    const isNegative = amount < 0;
    const formatted = Math.abs(amount).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits,
    });

    const str = isPositive ? `+${formatted}` : isNegative ? `-${formatted}` : formatted;
    return formatStealthMoney(str);
  };

  const getPLColorClass = (pl: number) => {
    if (pl > 0) return "text-ledger-green";
    if (pl < 0) return "text-ledger-red";
    return "text-white";
  };

  const solidCardClass =
    "rounded-xl border border-ledger-line bg-[#12171c] p-5 transition-colors hover:border-[#374151]";
  const primaryCardClass =
    "rounded-2xl border border-ledger-line bg-[#0a0d11] p-6 sm:p-8 relative overflow-hidden";

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <section className="flex flex-1 flex-col gap-6">
        {/* OWNER PERSPECTIVE & STEALTH CONTROLS */}
        {isOwner && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0e1318] p-2 rounded-xl border border-ledger-line">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewPerspective("combined")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  viewPerspective === "combined"
                    ? "bg-ledger-primary text-white shadow-sm"
                    : "text-ledger-gray hover:text-white"
                }`}
              >
                Combined Master View
              </button>
              <button
                type="button"
                onClick={() => setViewPerspective("groups")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  viewPerspective === "groups"
                    ? "bg-ledger-primary text-white shadow-sm"
                    : "text-ledger-gray hover:text-white"
                }`}
              >
                Group Portfolios Only
              </button>
              <button
                type="button"
                onClick={() => setViewPerspective("solo")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  viewPerspective === "solo"
                    ? "bg-ledger-primary text-white shadow-sm"
                    : "text-ledger-gray hover:text-white"
                }`}
              >
                Solo Directory ({ownerPersonalMetrics.memberSoloDirectory.length})
              </button>
            </div>

            <StealthModeButton label="Privacy mode" />
          </div>
        )}

        {/* COMMAND CENTER HERO CARD */}
        <div className={primaryCardClass}>
          {isLoading ? (
            <div className="animate-pulse flex flex-col gap-4">
              <div className="h-12 w-48 rounded bg-white/5"></div>
              <div className="h-8 w-32 rounded bg-white/5"></div>
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row justify-between gap-8 relative z-10">
              {/* Left Side: Profits Hierarchy */}
              <div className="flex flex-col gap-6">
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ledger-gray">
                    {isOwner && viewPerspective === "combined"
                      ? "Executive Financial Overview"
                      : "Financial Overview"}
                  </h4>

                  {/* Primary Hero Metric */}
                  {isOwner && viewPerspective === "combined" ? (
                    <div className="flex flex-col">
                      <span className="mb-1 text-sm text-[#9aa6b5]">Owner Total Net Take-Home</span>
                      <span
                        className={`font-mono text-5xl sm:text-6xl font-bold tracking-tight max-sm:text-[clamp(1.5rem,8vw,2rem)] max-xl:whitespace-nowrap ${getPLColorClass(
                          ownerPersonalMetrics.ownerTotalTakeHome
                        )}`}
                      >
                        {isStealthMode || ownerPersonalMetrics.ownerTotalTakeHome === 0 ? formatStealthMoney("₹0") : (
                          <CountUp
                            start={0}
                            end={ownerPersonalMetrics.ownerTotalTakeHome}
                            duration={0.7}
                            formattingFn={(val) => formatPL(val)}
                          />
                        )}
                      </span>

                      {/* Split Bar */}
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 border border-white/5 text-ledger-gray">
                          <User className="h-3 w-3 text-ledger-primary" />
                          Solo Demats:{" "}
                          <strong className={`max-xl:whitespace-nowrap ${getPLColorClass(ownerPersonalMetrics.ownerSoloProfit)}`}>
                            {formatPL(ownerPersonalMetrics.ownerSoloProfit)}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 border border-white/5 text-ledger-gray">
                          <Users className="h-3 w-3 text-ledger-blue" />
                          Group Share:{" "}
                          <strong className={`max-xl:whitespace-nowrap ${getPLColorClass(metrics.userShareTotal)}`}>
                            {formatPL(metrics.userShareTotal)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col">
                      <span className="mb-1 text-sm text-[#9aa6b5]">Total Portfolio Profit</span>
                      <span
                        className={`font-mono text-5xl sm:text-6xl font-bold tracking-tight max-sm:text-[clamp(1.5rem,8vw,2rem)] max-xl:whitespace-nowrap ${getPLColorClass(
                          metrics.totalProfitLoss
                        )}`}
                      >
                        {isStealthMode || metrics.totalProfitLoss === 0 ? formatStealthMoney("₹0") : (
                          <CountUp
                            start={0}
                            end={metrics.totalProfitLoss}
                            duration={0.7}
                            formattingFn={(val) => formatPL(val)}
                          />
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {/* Secondary Hero Metric */}
                {isOwner && viewPerspective === "combined" ? (
                  <div className="flex flex-col border-t border-white/5 pt-4">
                    <span className="mb-1 text-xs text-[#9aa6b5] uppercase tracking-wider">
                      Total Ecosystem / Network Profit
                    </span>
                    <span
                      className={`font-mono text-2xl sm:text-3xl font-semibold tracking-tight max-xl:whitespace-nowrap ${getPLColorClass(
                        ownerPersonalMetrics.totalEcosystemProfit
                      )}`}
                    >
                      {formatPL(ownerPersonalMetrics.totalEcosystemProfit)}
                    </span>
                    <span className="text-[11px] text-ledger-gray mt-1">
                      Groups: {formatPL(metrics.totalProfitLoss)} + Members' Solo:{" "}
                      {formatPL(ownerPersonalMetrics.allUsersPersonalProfit)}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col">
                    <span className="mb-1 text-sm text-[#9aa6b5]">Your Total Share</span>
                    <span
                      className={`font-mono text-3xl sm:text-4xl font-semibold tracking-tight max-sm:text-2xl max-xl:whitespace-nowrap ${getPLColorClass(
                        metrics.userShareTotal
                      )}`}
                    >
                      {isStealthMode || metrics.userShareTotal === 0 ? formatStealthMoney("₹0") : (
                        <CountUp
                          start={0}
                          end={metrics.userShareTotal}
                          duration={0.7}
                          formattingFn={(val) => formatPL(val)}
                        />
                      )}
                    </span>
                  </div>
                )}
              </div>

              {/* Right Side: Dense Metrics */}
              <div className="flex flex-col gap-4 lg:min-w-[280px]">
                <div className="rounded-xl border border-white/5 bg-black/20 p-4">
                  <div className="flex items-center justify-between mb-3 border-b border-white/5 pb-2">
                    <span className="text-sm text-ledger-gray">Active Group IPOs</span>
                    <span className="font-mono font-medium text-white">{metrics.totalCount}</span>
                  </div>
                  <div className="flex items-center justify-between mb-3 border-b border-white/5 pb-2">
                    <span className="text-sm text-ledger-gray">Settled IPOs</span>
                    <span className="font-mono font-medium text-white">
                      {metrics.totalSettledCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mb-3 border-b border-white/5 pb-2 max-xl:flex-wrap max-xl:gap-2">
                    <span className="text-sm text-ledger-gray">Top Group IPO Profit</span>
                    <span
                      className={`font-mono font-medium max-xl:whitespace-nowrap ${getPLColorClass(
                        metrics.bestIpo?.pl || 0
                      )}`}
                    >
                      {metrics.bestIpo ? formatPL(metrics.bestIpo.pl) : formatStealthMoney("₹0")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-ledger-gray">
                      {isOwner ? "Top Solo Earner" : "Top Earner"}
                    </span>
                    <span className="text-sm font-medium text-white">
                      {isOwner
                        ? formatStealthName(
                            ownerPersonalMetrics.memberSoloDirectory[0]?.userName || "-"
                          )
                        : formatStealthName(metrics.memberLeaderboard[0]?.name || "-")}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* OWNER SOLO VAULT SUMMARY (Shown in Combined and Solo views) */}
        {isOwner && viewPerspective !== "groups" && (
          <div className="rounded-xl border border-ledger-line bg-[#0e1318] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-ledger-primary/10 text-ledger-primary">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Owner's Personal Demats Vault</h3>
                  <p className="text-xs text-ledger-gray">
                    Track and log applications from your personal family accounts
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    ledgerUser &&
                    setSelectedMember({
                      userId: ledgerUser.uid,
                      userName: `${ledgerUser.name} (You)`,
                    })
                  }
                  className="!py-1.5 !px-3 !text-xs !border-white/10"
                >
                  <Layers className="h-3.5 w-3.5 mr-1" />
                  Manage My Solo Ledger
                </Button>
                <Button
                  type="button"
                  onClick={() => setIsOwnerApplyOpen(true)}
                  className="!py-1.5 !px-3 !text-xs bg-ledger-primary hover:bg-ledger-primary/90 text-white"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Record Solo Application
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-black/30 p-3 border border-white/5">
                <span className="text-xs text-ledger-gray block">Solo Profit</span>
                <span
                  className={`font-mono text-xl font-bold mt-1 block ${getPLColorClass(
                    ownerPersonalMetrics.ownerSoloProfit
                  )}`}
                >
                  {formatPL(ownerPersonalMetrics.ownerSoloProfit)}
                </span>
              </div>
              <div className="rounded-lg bg-black/30 p-3 border border-white/5">
                <span className="text-xs text-ledger-gray block">Solo IPOs Logged</span>
                <span className="font-mono text-xl font-bold text-white mt-1 block">
                  {ownerPersonalMetrics.ownerSoloCount}
                </span>
              </div>
              <div className="rounded-lg bg-black/30 p-3 border border-white/5">
                <span className="text-xs text-ledger-gray block">Status</span>
                <span className="text-xs font-medium text-ledger-green mt-1.5 block">
                  100% Private (No settlements)
                </span>
              </div>
            </div>
          </div>
        )}

        {/* TOP IPO & PORTFOLIO SUMMARIES (Shown in Combined & Groups views) */}
        {viewPerspective !== "solo" && (
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            {/* Top Performing IPO */}
            <div className={`${solidCardClass} flex flex-col justify-between`}>
              <div>
                <h4 className="mb-4 text-xs font-semibold uppercase tracking-widest text-ledger-gray flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-ledger-blue" />
                  Top Performing IPO
                </h4>
                {isLoading ? (
                  <p className="text-xl font-semibold text-ledger-gray opacity-50">...</p>
                ) : metrics.bestIpo ? (
                  <div className="flex flex-col gap-1">
                    <span className="text-lg font-semibold text-white">{metrics.bestIpo.name}</span>
                    <span className="text-sm text-ledger-gray">{metrics.bestIpo.portfolio}</span>
                  </div>
                ) : (
                  <p className="text-sm font-medium text-ledger-gray">No active IPOs</p>
                )}
              </div>
              {metrics.bestIpo && (
                <div className="mt-6 border-t border-white/5 pt-4">
                  <span
                    className={`font-mono text-2xl font-bold max-xl:whitespace-nowrap ${getPLColorClass(
                      metrics.bestIpo.pl
                    )}`}
                  >
                    {formatPL(metrics.bestIpo.pl)}
                  </span>
                </div>
              )}
            </div>

            {/* Dynamic Portfolio Summaries */}
            {Object.keys(metrics.portfolioProfits).map((portId) => {
              const count = metrics.portfolioCounts[portId] || 0;
              const best = metrics.portfolioBestIpo[portId];
              const portName = ipos.find((i) => i.portfolioId === portId)?.portfolioName || portId;
              const isBeta = portId === "portfolioBeta";

              return (
                <div key={portId} className={`${solidCardClass} flex flex-col justify-between`}>
                  <div>
                    <h4 className="mb-4 text-xs font-semibold uppercase tracking-widest text-ledger-gray flex items-center gap-2">
                      <Briefcase
                        className={`h-4 w-4 ${isBeta ? "text-ledger-gray" : "text-[#3b82f6]"}`}
                      />
                      {portName}
                    </h4>
                    {isLoading ? (
                      <p className="text-xl font-semibold text-ledger-gray opacity-50">...</p>
                    ) : (
                      <div className="flex flex-col">
                        <span
                          className={`font-mono text-3xl font-bold tracking-tight max-sm:text-2xl max-xl:whitespace-nowrap ${getPLColorClass(
                            metrics.portfolioProfits[portId]
                          )}`}
                        >
                          {formatPL(metrics.portfolioProfits[portId])}
                        </span>
                        <div className="mt-4 flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                            <span className="text-sm text-ledger-gray">Total IPOs</span>
                            <span className="font-mono text-sm text-white">{count}</span>
                          </div>
                          <div className="flex items-center justify-between max-xl:items-start max-xl:gap-3">
                            <span className="text-sm text-ledger-gray max-xl:shrink-0">Best IPO</span>
                            <span className="min-w-0 text-right text-sm font-medium text-white xl:max-w-[120px] xl:truncate">
                              {best?.name || "-"}
                            </span>
                          </div>
                          <div className="flex items-center justify-between max-xl:flex-wrap max-xl:gap-2">
                            <span className="text-sm text-ledger-gray">Best Profit</span>
                            <span
                              className={`font-mono text-sm font-medium max-xl:whitespace-nowrap ${getPLColorClass(
                                best?.pl || 0
                              )}`}
                            >
                              {best ? formatPL(best.pl) : "-"}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {canViewPersonalDirectory && viewPerspective !== "groups" && (
          <div className={`${solidCardClass} phone-member-directory`}>
            <div className="phone-member-directory-heading flex items-center justify-between mb-4">
              <h4 className="text-xs font-semibold uppercase tracking-widest text-ledger-gray flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-ledger-primary" />
                All Members' Personal Ledgers Directory
              </h4>
              <span className="text-[11px] text-ledger-gray">
                Visible to owners and managers
              </span>
            </div>

            {!isLoading && !directoryProfitAvailable && (
              <p className="mb-3 text-sm text-ledger-amber" role="status">Couldn’t load all profit entries. Refresh to see full profit totals.</p>
            )}
            {isLoading ? (
              <div className="animate-pulse flex flex-col gap-3">
                <div className="h-8 w-full bg-white/5 rounded"></div>
                <div className="h-8 w-full bg-white/5 rounded"></div>
              </div>
            ) : ownerPersonalMetrics.memberSoloDirectory.length === 0 ? (
              <p className="text-sm font-medium text-ledger-gray py-4 text-center">
                No personal IPO applications or investor shares to show.
              </p>
            ) : (
              <div className="phone-member-directory-table overflow-x-auto">
                <table aria-label="Members’ personal ledgers" role="table" className="w-full text-left text-xs">
                  <thead className="bg-[#151a20] text-ledger-gray uppercase font-semibold max-sm:sr-only">
                    <tr>
                      <th className="py-2.5 px-3">Member</th>
                      <th className="py-2.5 px-3">IPOs Applied</th>
                      <th className="py-2.5 px-3">Demats Used</th>
                      <th className="py-2.5 px-3">Allotment Rate</th>
                      <th className="py-2.5 px-3">Personal Profit</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup" className="divide-y divide-white/5">
                    {ownerPersonalMetrics.memberSoloDirectory.map((m, idx) => {
                      const isCurrentUser = m.userId === ledgerUser?.uid;
                      const displayName = isCurrentUser
                        ? `${m.userName} (You)`
                        : formatStealthName(m.userName, idx);
                      const rate =
                        m.demats > 0 ? Math.round((m.allottedDemats / m.demats) * 100) : 0;

                      return (
                        <tr key={m.userId} role="row" className="phone-member-row hover:bg-white/[0.02] transition">
                          <td role="cell" className="phone-member-name py-3 px-3 font-medium text-white flex items-center gap-2">
                            <span className="h-6 w-6 shrink-0 rounded-full bg-white/5 text-ledger-primary flex items-center justify-center font-mono text-[10px] font-bold">
                              {idx + 1}
                            </span>
                            <span className="min-w-0">{displayName}</span>
                          </td>
                          <td role="cell" className="py-3 px-3 font-mono text-ledger-gray">
                            <span aria-hidden="true" className="phone-member-field hidden max-sm:block">IPOs applied</span>{m.count}
                          </td>
                          <td role="cell" className="py-3 px-3 font-mono text-ledger-gray">
                            <span aria-hidden="true" className="phone-member-field hidden max-sm:block">Demats used</span>{m.demats}
                          </td>
                          <td role="cell" className="py-3 px-3 font-mono text-white">
                            <span aria-hidden="true" className="phone-member-field hidden max-sm:block">Allotment rate</span>
                            {rate}% ({m.allottedDemats}/{m.demats})
                          </td>
                          <td
                            role="cell"
                            className={`phone-member-profit py-3 px-3 font-mono font-semibold max-xl:whitespace-nowrap ${getPLColorClass(
                              directoryProfitAvailable ? m.profit : 0
                            )}`}
                          >
                            <span aria-hidden="true" className="phone-member-field hidden max-sm:block">Personal profit</span>
                            {directoryProfitAvailable ? formatPL(m.profit, 2) : "—"}
                          </td>
                          <td role="cell" className="phone-member-inspect py-3 px-3 text-right">
                            <Button
                              type="button"
                              variant="secondary"
                              aria-label={`Inspect ${displayName}`}
                              onClick={() =>
                                setSelectedMember({ userId: m.userId, userName: displayName })
                              }
                              className="!py-1 !px-2.5 !text-[11px] !border-white/10"
                            >
                              <ExternalLink className="h-3 w-3 mr-1" />
                              Inspect
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* GROUP MEMBER EARNINGS LEADERBOARD (Shown in Combined and Groups views) */}
        {viewPerspective !== "solo" && (
          <div className={solidCardClass}>
            <h4 className="mb-6 text-xs font-semibold uppercase tracking-widest text-ledger-gray flex items-center gap-2">
              <Users className="h-4 w-4 text-ledger-blue" />
              Group Member Earnings Leaderboard
            </h4>
            {isLoading ? (
              <div className="animate-pulse flex flex-col gap-3">
                <div className="h-8 w-full bg-white/5 rounded"></div>
                <div className="h-8 w-full bg-white/5 rounded"></div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {metrics.memberLeaderboard.length === 0 ? (
                  <p className="text-sm font-medium text-ledger-gray">No earnings data available.</p>
                ) : (
                  metrics.memberLeaderboard.map((member, idx) => {
                    const isTop = idx === 0;
                    const displayName =
                      member.isCurrentUser
                        ? `${member.name} (You)`
                        : formatStealthName(member.name, idx);

                    return (
                      <div
                        key={member.key}
                        className={`flex items-center justify-between pb-3 max-xl:gap-2 ${
                          idx !== metrics.memberLeaderboard.length - 1
                            ? "border-b border-white/5"
                            : ""
                        }`}
                      >
                        <div className="flex items-center gap-4 max-xl:min-w-0 max-xl:gap-2">
                          <div
                            className={`flex items-center justify-center h-6 w-6 rounded-full font-mono text-xs font-bold max-xl:shrink-0 ${
                              isTop
                                ? "bg-ledger-blue/20 text-ledger-blue"
                                : "bg-white/5 text-ledger-gray"
                            }`}
                          >
                            {idx + 1}
                          </div>
                          <span
                            className={`font-medium ${isTop ? "text-white" : "text-ledger-gray"}`}
                          >
                            {displayName}
                          </span>
                        </div>
                        <span
                          className={`font-mono font-semibold text-lg tracking-tight max-sm:text-sm max-xl:shrink-0 max-xl:whitespace-nowrap ${getPLColorClass(
                            member.total
                          )}`}
                        >
                          {formatPL(member.total)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* QUICK ACTIONS */}
        <div className="flex flex-wrap items-center gap-3 mt-2">
          {!readOnly && (
            <Link to={`${basePath}/ipos/add`}>
              <Button
                type="button"
                className="bg-ledger-blue text-white hover:bg-ledger-blue/90 border-transparent shadow-sm"
              >
                <Plus className="h-4 w-4 mr-2" aria-hidden="true" />
                Add Group IPO
              </Button>
            </Link>
          )}
          <Link to={`${basePath}/settlements`}>
            <Button
              type="button"
              variant="secondary"
              className="!text-white hover:!bg-white/10 !border-white/10"
            >
              <WalletCards className="h-4 w-4 mr-2" aria-hidden="true" />
              Settlement Center
            </Button>
          </Link>
          <Link to={`${basePath}/ipos`}>
            <Button
              type="button"
              variant="secondary"
              className="!text-white hover:!bg-white/10 !border-white/10"
            >
              <FileClock className="h-4 w-4 mr-2" aria-hidden="true" />
              IPO History
            </Button>
          </Link>
          {!readOnly && (
            <Link to={`${basePath}/admin`}>
              <Button
                type="button"
                variant="secondary"
                className="!text-white hover:!bg-white/10 !border-white/10"
              >
                <Users className="h-4 w-4 mr-2" aria-hidden="true" />
                Admin Center
              </Button>
            </Link>
          )}
          <Link to={`${basePath}/analytics`}>
            <Button
              type="button"
              variant="secondary"
              className="!text-white hover:!bg-white/10 !border-white/10"
            >
              <Activity className="h-4 w-4 mr-2" aria-hidden="true" />
              Analytics
            </Button>
          </Link>
        </div>
      </section>

      {/* PORTFOLIO ACCESS PANEL (SIDEBAR) */}
      <div className="w-full lg:w-80 lg:shrink-0">
        <PortfolioAccessPanel
          readOnly={readOnly}
          portfolioProfits={metrics.portfolioProfits}
          userPortfolioProfits={metrics.userPortfolioProfits}
        />
      </div>

      {/* Personal ledger drilldown */}
      <Modal
        title={
          selectedMember?.userId === ledgerUser?.uid
            ? "My Personal IPO Ledger"
            : `Member Personal Ledger: ${formatStealthName(selectedMember?.userName || "")}`
        }
        isOpen={canViewPersonalDirectory && !!selectedMember}
        onClose={() => setSelectedMember(null)}
        maxWidth="max-w-4xl"
      >
        {canViewPersonalDirectory && selectedMember && (
          <div className="pt-2">
            {selectedMember.userId !== ledgerUser?.uid && (
              <Link to={`${basePath}/personal?viewer=${encodeURIComponent(selectedMember.userId)}`}
                onClick={() => setSelectedMember(null)}
                className="mb-4 inline-flex text-sm text-ledger-blue underline">
                Manage personal ledger
              </Link>
            )}
            <PersonalLedgerSection
              targetUserId={selectedMember.userId}
              targetUserName={selectedMember.userName}
              readOnly={selectedMember.userId !== ledgerUser?.uid}
              onDataChange={refreshPersonalIpos}
            />
          </div>
        )}
      </Modal>

      {/* OWNER SOLO APPLICATION MODAL */}
      <ApplyPersonalIpoModal
        isOpen={isOwnerApplyOpen}
        onClose={() => setIsOwnerApplyOpen(false)}
        onSuccess={refreshPersonalIpos}
      />
    </div>
  );
};

export default DashboardShell;
