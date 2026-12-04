import { ArrowRight, Bell, CalendarDays, Plus, TrendingUp } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import StealthModeButton from "../components/dashboard/StealthModeButton";
import { useAuth } from "../context/AuthContext";
import { useStealth } from "../context/StealthContext";
import { useInAppNotifications } from "../hooks/useInAppNotifications";
import DashboardLayout from "../layouts/DashboardLayout";
import { getPersonalIposForUser } from "../services/personalIpoService";
import { filterIposForUser, getIpos } from "../services/ipoService";
import type { PersonalIpoRecord } from "../types/personal-ipo";
import { getPersonalIpoPendingAmount } from "../utils/personalIpoCalculations";
import { getRealizedGroupProfitForMember } from "../utils/calculationEngine";

const ApplicationSheet = lazy(() => import("../components/ipo/ApplyPersonalIpoModal"));
const ResultsSheet = lazy(() => import("../components/ipo/PersonalIpoResultModal"));
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const allotmentDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

const formatDate = (value?: string) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? allotmentDate.format(date) : "Date pending";
};

const PhoneHome = () => {
  const { ledgerUser } = useAuth();
  const { formatStealthMoney, isStealthMode } = useStealth();
  const { notifications, unreadCount, isLoading: isInboxLoading, loadError: inboxError } = useInAppNotifications();
  const [records, setRecords] = useState<PersonalIpoRecord[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [groupProfit, setGroupProfit] = useState<number | null>(null);
  const [groupLoadFailed, setGroupLoadFailed] = useState(false);
  const [groupRefresh, setGroupRefresh] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [showApplication, setShowApplication] = useState(false);
  const [selectedIpo, setSelectedIpo] = useState<PersonalIpoRecord | null>(null);
  const uid = ledgerUser?.uid;
  const basePath = ledgerUser ? `/${ledgerUser.role}` : "";
  const refreshApplications = () => setRefresh((value) => value + 1);

  useEffect(() => {
    if (!uid) return;
    let isCurrent = true;
    setLoadFailed(false);
    void getPersonalIposForUser(uid).then(
      (data) => { if (isCurrent) setRecords(data); },
      () => { if (isCurrent) setLoadFailed(true); },
    );
    return () => { isCurrent = false; };
  }, [uid, refresh]);

  useEffect(() => {
    if (!ledgerUser) return;
    let isCurrent = true;
    setGroupLoadFailed(false);
    void getIpos(ledgerUser).then(
      (ipos) => {
        if (isCurrent) setGroupProfit(getRealizedGroupProfitForMember(filterIposForUser(ipos, ledgerUser), ledgerUser));
      },
      () => { if (isCurrent) setGroupLoadFailed(true); },
    );
    return () => { isCurrent = false; };
  }, [ledgerUser, groupRefresh]);

  const applied = records?.filter((ipo) => ipo.status === "applied") ?? [];
  const upcoming = applied
    .sort((a, b) => (a.allotmentDate || "9999").localeCompare(b.allotmentDate || "9999"))
    .slice(0, 3);
  const blocked = records?.reduce((total, ipo) => total + getPersonalIpoPendingAmount(ipo), 0) ?? 0;
  const personalProfit = records?.reduce((total, ipo) => total + ipo.netProfit, 0);
  const profit = personalProfit === undefined || groupProfit === null ? null : personalProfit + groupProfit;
  const profitLoading = (!records && !loadFailed) || (groupProfit === null && !groupLoadFailed);
  const firstName = ledgerUser?.name.trim().split(/\s+/)[0];
  const greeting = firstName && !isStealthMode ? `Hi, ${firstName}` : "Your ledger";
  const latest = notifications[0];

  return (
    <DashboardLayout title="PaisaFolio" subtitle="Home" phoneHome>
      <div className="phone-home">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1>{greeting}</h1>
          {ledgerUser?.role === "manager" && <StealthModeButton />}
        </div>

        <section className="phone-balance" aria-label="Your IPO balances" aria-busy={profitLoading}>
          <p>Your total realized profit</p>
          <strong data-negative={!isStealthMode && profit !== null && profit < 0}>
            {profit === null || loadFailed || groupLoadFailed ? "—" : formatStealthMoney(money.format(profit))}
          </strong>
          <div className="phone-profit-breakdown">
            <span>Personal <b>{personalProfit === undefined || loadFailed ? "—" : formatStealthMoney(money.format(personalProfit))}</b></span>
            <span>Group share <b>{groupProfit === null || groupLoadFailed ? "—" : formatStealthMoney(money.format(groupProfit))}</b></span>
          </div>
          {groupLoadFailed && (
            <p role="status">Couldn’t load group profit. <button type="button" className="underline" onClick={() => setGroupRefresh((value) => value + 1)}>Retry</button></p>
          )}
          <div className="phone-balance-meta">
            <span>Personal capital blocked</span>
            <span>{records ? formatStealthMoney(money.format(blocked)) : "—"}</span>
          </div>
          <Link className="phone-balance-link" to={`${basePath}/personal`}>
            Personal ledger <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>

        <div className="phone-quick-actions">
          <button type="button" className="phone-action phone-action-primary" onClick={() => setShowApplication(true)}>
            <Plus size={20} aria-hidden="true" /> Record IPO
          </button>
          <Link className="phone-action" to={`${basePath}/market`}>
            <TrendingUp size={19} aria-hidden="true" /> Browse IPOs
          </Link>
        </div>

        <section aria-labelledby="allotments-heading">
          <div className="phone-section-heading">
            <h2 id="allotments-heading">Allotments</h2>
            <Link to={`${basePath}/personal`}>View ledger <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          <div className="phone-list">
            {loadFailed && (
              <div className="phone-list-empty" role="status">
                Couldn’t load your IPOs. <button type="button" onClick={refreshApplications}>Retry</button>
              </div>
            )}
            {!records && !loadFailed && <p className="phone-list-empty" role="status">Loading your IPOs…</p>}
            {records && !loadFailed && upcoming.length === 0 && (
              <p className="phone-list-empty"><CalendarDays size={19} aria-hidden="true" /> No pending allotments</p>
            )}
            {!loadFailed && upcoming.map((ipo) => (
              <button className="phone-list-row" key={ipo.id} type="button" onClick={() => setSelectedIpo(ipo)}>
                <span className="phone-row-icon"><CalendarDays size={19} aria-hidden="true" /></span>
                <span className="phone-row-copy">
                  <strong>{ipo.ipoName}</strong>
                  <span>{ipo.applicationsCount} {ipo.applicationsCount === 1 ? "Demat" : "Demats"}</span>
                </span>
                <span className="phone-row-meta">{formatDate(ipo.allotmentDate)}</span>
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="activity-heading">
          <div className="phone-section-heading">
            <h2 id="activity-heading">Activity</h2>
            <Link to={`${basePath}/notifications`}>Open inbox <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          <Link className="phone-list phone-list-row" to={`${basePath}/notifications`}>
            <span className="phone-row-icon"><Bell size={19} aria-hidden="true" /></span>
            <span className="phone-row-copy">
              <strong>{inboxError ? "Inbox unavailable" : latest && !isStealthMode ? latest.title : "Notifications"}</strong>
              <span>{unreadCount ? `${unreadCount} unread` : isInboxLoading ? "Loading…" : inboxError ? "Open inbox for details" : "You’re caught up"}</span>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      </div>

      {(showApplication || selectedIpo) && (
        <Suspense fallback={<p className="phone-list-empty" role="status">Opening…</p>}>
          {showApplication && (
            <ApplicationSheet isOpen onClose={() => setShowApplication(false)} onSuccess={refreshApplications} />
          )}
          {selectedIpo && (
            <ResultsSheet isOpen ipo={selectedIpo} onClose={() => setSelectedIpo(null)} onSuccess={refreshApplications} />
          )}
        </Suspense>
      )}
    </DashboardLayout>
  );
};

export default PhoneHome;
