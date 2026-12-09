import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import DashboardLayout from "../layouts/DashboardLayout";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import Spinner from "../components/ui/Spinner";
import InvestorActionForm, { type InvestorAction } from "../components/investor/InvestorActionForm";
import { getInvestorLedger, listInvestorLedgers, saveInvestorCommand } from "../services/investorService";
import type { Investor, InvestorCommand, InvestorDetail } from "../types/investor";
import { formatInvestorDay, formatInvestorMoney as money } from "../utils/investorMoney";

const panel = "space-y-4 rounded-xl border border-ledger-line bg-ledger-panel p-4";
const statuses = { applied: "Applications pending", allotted: "Allotted", "no-allotment": "No allotment", booked: "Booked" };
const actionTitles = { create: "Add investor", deposit: "Record money received", withdraw: "Record money returned",
  apply: "Apply for IPO", allot: "Record allotment", book: "Book IPO result", editSale: "Edit IPO result" };

export default function InvestorPage() {
  const { ledgerUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const investorId = params.get("investor") ?? "";
  const view = params.get("view");
  const passbookView = view === "passbook";
  const accessView = view === "access";
  const [investors, setInvestors] = useState<Omit<Investor, "readerUids">[]>([]);
  const [detail, setDetail] = useState<InvestorDetail>();
  const [action, setAction] = useState<InvestorAction>();
  const [error, setError] = useState("");
  const [accessError, setAccessError] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [grantUid, setGrantUid] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const unconfirmed = useRef<{ data: string; id: string } | null>(null);
  const saving = useRef(false);
  const uid = ledgerUser?.uid;
  const page = `/${ledgerUser?.role ?? "viewer"}/investors`;
  const ledgerPath = `${page}?investor=${encodeURIComponent(investorId)}`;
  const staff = ledgerUser?.status === "active" && (ledgerUser.role === "owner" || ledgerUser.role === "manager");

  useEffect(() => {
    if (!uid) return;
    let current = true;
    setDetail(undefined);
    setLoading(true);
    setError("");
    setAccessError("");
    setRemoveError("");
    setGrantUid("");
    const load = investorId
      ? getInvestorLedger(investorId).then(data => { if (current) setDetail(data); })
      : listInvestorLedgers().then(data => { if (current) setInvestors(data); });
    void load.catch(failure => { if (current) setError(failure.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [uid, investorId, revision]);

  const currentDetail = detail?.investor.id === investorId ? detail : undefined;
  const canEdit = staff && !!currentDetail?.members;
  useEffect(() => {
    if (!currentDetail || passbookView || accessView || !hash.startsWith("#investor-ipo-")) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [currentDetail, hash, passbookView, accessView]);
  const submit = async (command: InvestorCommand) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const data = JSON.stringify(command);
      if (unconfirmed.current?.data !== data) unconfirmed.current = { data, id: crypto.randomUUID() };
      const result = await saveInvestorCommand(command, unconfirmed.current.id);
      unconfirmed.current = null;
      setAction(undefined);
      if (command.action === "create") setParams({ investor: result.id });
      else setRevision(value => value + 1);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const changeAccess = async (type: "grant" | "revoke", memberUid: string) => {
    setAccessError("");
    try { await submit({ action: type, investorId, uid: memberUid }); }
    catch (failure) { setAccessError(failure instanceof Error ? failure.message : "Couldn’t change access."); }
  };
  const remove = async (command: InvestorCommand, message: string) => {
    if (busy || !window.confirm(message)) return;
    setRemoveError("");
    try { await submit(command); }
    catch (failure) { setRemoveError(failure instanceof Error ? failure.message : "Couldn’t remove the entry."); }
  };

  return (
    <DashboardLayout title={staff ? "Investor" : "My Investments"}
      subtitle={passbookView ? "Passbook" : accessView && staff ? "Manage access" : staff ? "Investor" : "My Investments"} readOnly={!staff}>
      {investorId && <Link className="mb-4 inline-flex text-sm text-ledger-blue underline" to={view ? ledgerPath : page}>
        {view ? "Back to investor" : "All accessible investors"}
      </Link>}
      {loading ? <Spinner label="Loading investor ledgers" /> : error ? (
        <div className={panel}><p role="alert">{error}</p>
          <Button type="button" variant="secondary" onClick={() => setRevision(value => value + 1)}>Retry</Button>
        </div>
      ) : !investorId ? (
        <section className={panel}>
          {staff && <Button type="button" onClick={() => setAction({ type: "create" })}>Add investor</Button>}
          {investors.length === 0 && <p className="text-ledger-gray">No investor ledgers available.</p>}
          <ul className="divide-y divide-ledger-line">
            {investors.map(investor => <li key={investor.id}>
              <Link className="flex flex-wrap justify-between gap-2 py-3 hover:text-ledger-green"
                to={`${page}?investor=${encodeURIComponent(investor.id)}`}>
                <span className="font-semibold">{investor.name}</span>
                <span>Available {money(investor.available)}</span>
              </Link>
            </li>)}
          </ul>
        </section>
      ) : currentDetail && (
        <div className="space-y-6">
          {removeError && <p role="alert" className="text-sm text-red-400">{removeError}</p>}
          {!passbookView && !accessView && <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-semibold text-white">{currentDetail.investor.name}</h2>
              <div className="flex flex-wrap gap-4 text-sm text-ledger-blue">
                <Link className="underline" to={`${ledgerPath}&view=passbook`}>Passbook</Link>
                {canEdit && <Link className="underline" to={`${ledgerPath}&view=access`}>Manage access</Link>}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {([["Available", "available"], ["Blocked", "blocked"], ["Still invested", "invested"], ["Net profit / loss", "netResult"]] as const).map(([label, key]) => (
                <div key={key}><dt className="text-sm text-ledger-gray">{label}</dt>
                  <dd className="font-semibold text-white">{money(currentDetail.investor[key])}</dd>
                </div>
              ))}
            </dl>
            {canEdit && <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setAction({ type: "apply" })}>Apply for IPO</Button>
              <Button type="button" variant="secondary" onClick={() => setAction({ type: "deposit" })}>Money received</Button>
              <Button type="button" variant="secondary" onClick={() => setAction({ type: "withdraw" })}>Money returned</Button>
            </div>}
          </section>}
          {passbookView && <section className={panel}>
            <h3 className="text-lg font-semibold text-white">{currentDetail.investor.name}</h3>
            {currentDetail.passbook.length === 0 ? <p className="text-ledger-gray">No entries yet.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                <thead><tr className="text-ledger-gray"><th>Date</th><th>Activity</th><th className="text-right">Change</th>
                  <th className="text-right">Available</th>{canEdit && <th className="sr-only">Actions</th>}</tr></thead>
                <tbody className="divide-y divide-ledger-line">{currentDetail.passbook.map(entry => (
                  <tr key={entry.id}>
                    <td className="py-2 pr-2">{formatInvestorDay(entry.effectiveDate)}</td>
                    <td className="py-2 pr-2">{entry.ipoId
                      ? <Link className="underline" to={`${ledgerPath}#investor-ipo-${entry.ipoId}`}>{entry.label}</Link> : entry.label}</td>
                    <td className="text-right">{entry.change > 0 ? "+" : ""}{money(entry.change)}</td>
                    <td className="text-right">{money(entry.available)}</td>
                    {canEdit && <td className="pl-2 text-right">{!entry.ipoId && (
                      <button type="button" disabled={busy} className="min-h-10 text-sm text-red-400"
                        aria-label={`Permanently remove ${entry.label}`}
                        onClick={() => void remove({ action: "deleteEntry", investorId, entryId: entry.id },
                          "Permanently remove this passbook entry? All running balances will be recalculated.")}>Remove</button>
                    )}</td>}
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>}
          {!passbookView && !accessView && <section className={panel}>
            <h3 className="text-lg font-semibold text-white">IPO activity</h3>
            {currentDetail.ipos.length === 0 && <p className="text-ledger-gray">No IPO applications yet.</p>}
            {currentDetail.ipos.map(ipo => (
              <article className="scroll-mt-24 space-y-2 rounded-lg border border-ledger-line p-3" id={`investor-ipo-${ipo.id}`} key={ipo.id}>
                <div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold">{ipo.name}</h4>
                  <span className="text-sm text-ledger-gray">{statuses[ipo.status]}</span>
                </div>
                {ipo.appliedOn && <p className="text-sm text-ledger-gray">Applied {formatInvestorDay(ipo.appliedOn)}
                  {ipo.allottedOn && <> · Allotment {formatInvestorDay(ipo.allottedOn)}</>}
                  {ipo.bookedOn && <> · Sold {formatInvestorDay(ipo.bookedOn)}</>}</p>}
                {ipo.applications.map(app => <p key={app.panCardId ?? app.demat} className="text-sm">
                  {app.demat} · Blocked {money(app.blocked)}
                  {app.appliedLots !== undefined && <> · {app.appliedLots} {app.appliedLots === 1 ? "lot" : "lots"} applied</>}
                  {app.allottedLots !== undefined && <> · {app.allottedLots} {app.allottedLots === 1 ? "lot" : "lots"} allotted</>}
                  {app.allotted !== undefined && <> · Allotted cost {money(app.allotted)}</>}
                </p>)}
                {ipo.status === "booked" && <div className="space-y-1 border-t border-ledger-line pt-2 text-sm">
                  <p>Sale proceeds {money(ipo.proceeds ?? 0)} · Original result {money(ipo.gross ?? 0)}</p>
                  {ipo.shares?.map(share => <p key={share.uid}>{share.name} · {money(share.amount)}</p>)}
                  <p className="font-semibold">Investor’s result {money(ipo.investorResult ?? 0)}</p>
                </div>}
                {canEdit && ipo.status === "applied" && <Button type="button" variant="secondary"
                  onClick={() => setAction({ type: "allot", ipo })}>Record allotment</Button>}
                {canEdit && ipo.status === "allotted" && <Button type="button" variant="secondary"
                  onClick={() => setAction({ type: "book", ipo })}>Book result</Button>}
                {canEdit && <div className="flex flex-wrap gap-2">
                  {ipo.status === "booked" && <Button type="button" variant="secondary"
                    onClick={() => setAction({ type: "editSale", ipo })}>Edit result</Button>}
                  <Button type="button" variant="ghost" disabled={busy}
                    onClick={() => void remove({ action: "deleteIpo", investorId, ipoId: ipo.id },
                      "Permanently remove this IPO, its passbook entries, and any linked Personal Ledger shares?")}>Remove IPO</Button>
                </div>}
              </article>
            ))}
          </section>}
          {accessView && !canEdit && <p role="alert">Only owners and managers can manage access.</p>}
          {accessView && canEdit && <section className={panel}>
            <h3 className="text-lg font-semibold text-white">{currentDetail.investor.name}</h3>
            <label className="block space-y-1 text-sm">Grant read-only access
              <select className="block w-full rounded border border-ledger-line bg-ledger-ink p-2"
                value={grantUid} onChange={e => setGrantUid(e.target.value)}>
                <option value="">Choose an active account</option>
                {currentDetail.members?.filter(person => person.role === "viewer" && !currentDetail.investor.readerUids.includes(person.uid))
                  .map(person => <option key={person.uid} value={person.uid}>{person.name}</option>)}
              </select>
            </label>
            <Button type="button" variant="secondary" disabled={!grantUid || busy}
              onClick={() => void changeAccess("grant", grantUid)}>Grant investor access</Button>
            {currentDetail.investor.readerUids.map(reader => (
              <div key={reader} className="flex items-center justify-between gap-2 border-t border-ledger-line pt-2">
                <span>{currentDetail.members?.find(person => person.uid === reader)?.name ?? "Removed account"}</span>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => void changeAccess("revoke", reader)}>Revoke access</Button>
              </div>
            ))}
            {accessError && <p role="alert" className="text-red-400">{accessError}</p>}
          </section>}
        </div>
      )}
      {action && staff && <Modal title={actionTitles[action.type]} isOpen closeDisabled={busy} onClose={() => setAction(undefined)}>
        <InvestorActionForm key={action.type} action={action} detail={currentDetail} busy={busy} submit={submit} />
      </Modal>}
    </DashboardLayout>
  );
}
