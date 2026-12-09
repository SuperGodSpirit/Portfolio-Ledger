import { useEffect, useState, type FormEvent } from "react";
import Button from "../ui/Button";
import type { InvestorCommand, InvestorDetail, InvestorIpo, InvestorSplit } from "../../types/investor";
import { allocateInvestorShares, formatInvestorMoney, investorDay, parseTwoDecimals } from "../../utils/investorMoney";
import { getMarketIpos } from "../../services/marketIpoService";
import { getIpoCatalog } from "../../services/ipoCatalogService";
import { getIpos } from "../../services/ipoService";
import { useAuth } from "../../context/AuthContext";
import { getPanCards } from "../../services/panDirectoryService";
import type { PanSummary } from "../../types/panDirectory";
import InvestorIpoPicker, { type IpoChoice } from "./InvestorIpoPicker";

export type InvestorAction =
  | { type: "create" | "deposit" | "withdraw" | "apply" }
  | { type: "allot" | "book" | "editSale"; ipo: InvestorIpo };

const input = "w-full rounded-lg border border-ledger-line bg-ledger-ink px-3 py-2 text-white placeholder:text-ledger-gray";
const newApplication = () => ({ key: crypto.randomUUID(), panCardId: "", lots: "1" });
const newSplit = () => ({ key: crypto.randomUUID(), uid: "", mode: "percent" as InvestorSplit["mode"], value: "" });
const asInput = (value: number) => (value / 100).toFixed(2);
const catalogKey = (name: string) => name.trim().toLowerCase().replace(/\s*(?:\(sme\)|\bipo)\s*$/gi, "").trim();

function lotPrice(price: number | null, shares: number | null): number | undefined {
  if (!price || !shares || !Number.isSafeInteger(shares) || price <= 0 || shares <= 0) return;
  return parseTwoDecimals((price * shares).toFixed(2)) || undefined;
}

function money(value: string, label: string, minimum = 0) {
  const parsed = parseTwoDecimals(value);
  if (parsed === null || parsed < minimum) throw new Error(`Enter a valid ${label} with up to two decimals.`);
  return parsed;
}

export default function InvestorActionForm({ action, detail, busy, submit }: {
  action: InvestorAction;
  detail?: InvestorDetail;
  busy: boolean;
  submit: (command: InvestorCommand) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [customLotPrice, setCustomLotPrice] = useState("");
  const [cash, setCash] = useState(() => action.type === "editSale" ? asInput(action.ipo.proceeds ?? 0) : "");
  const [effectiveDate, setEffectiveDate] = useState(() =>
    action.type === "editSale" ? action.ipo.bookedOn ?? investorDay() : investorDay());
  const [note, setNote] = useState("");
  const [applications, setApplications] = useState(() => [newApplication()]);
  const [allotments, setAllotments] = useState(() => "ipo" in action ? action.ipo.applications.map(() => ({ result: "", value: "" })) : []);
  const [sold, setSold] = useState(false);
  const [saleDate, setSaleDate] = useState(investorDay);
  const [splits, setSplits] = useState<ReturnType<typeof newSplit>[]>(() => action.type === "editSale"
    ? (action.ipo.shares ?? []).map(share => ({ ...newSplit(), uid: share.uid,
      mode: share.mode ?? "amount", value: asInput(share.value ?? Math.abs(share.amount)) }))
    : []);
  const [error, setError] = useState("");
  const [ipoOptions, setIpoOptions] = useState<IpoChoice[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [panCards, setPanCards] = useState<PanSummary[]>();
  const [panError, setPanError] = useState("");
  const { ledgerUser } = useAuth();
  useEffect(() => {
    if ((action.type !== "apply" && action.type !== "allot") || !ledgerUser) return;
    let active = true;
    if (action.type === "apply") void getPanCards().then(
      cards => { if (active) setPanCards(cards); },
      failure => { if (active) setPanError(failure.message); },
    );
    void Promise.allSettled([getMarketIpos(), action.type === "apply" ? getIpos(ledgerUser) : Promise.resolve([]),
      getIpoCatalog()] as const).then(([market, history, catalog]) => {
      if (!active) return;
      const choices = new Map<string, IpoChoice>();
      if (history.status === "fulfilled") history.value.forEach(ipo => {
        const key = catalogKey(ipo.ipoName);
        const sortDate = ipo.allotmentDate ?? "";
        if (sortDate >= (choices.get(key)?.sortDate ?? "")) choices.set(key, { name: ipo.ipoName, sortDate });
      });
      if (catalog.status === "fulfilled") catalog.value.forEach(ipo => {
        const key = catalogKey(ipo.name);
        choices.set(key, { name: ipo.name, id: ipo.marketIpoId, sortDate: ipo.closeDate ?? ipo.allotmentDate ?? "",
          deadline: ipo.closeDate ?? undefined, lotCost: lotPrice(ipo.priceMax, ipo.lotSize) });
      });
      if (market.status === "fulfilled") market.value.forEach(ipo => {
        const key = catalogKey(ipo.name);
        const previous = choices.get(key);
        const deadline = /^\d{4}-\d{2}-\d{2}$/.test(ipo.closeDateIso ?? "") ? ipo.closeDateIso ?? undefined : previous?.deadline;
        const sortDate = deadline ?? ipo.openDateIso ?? previous?.sortDate ?? "";
        const prices = (ipo.priceBand ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
        const shares = Number((ipo.lotSize ?? "").match(/\d[\d,]*/)?.[0].replace(/,/g, ""));
        choices.set(key, { name: ipo.name, id: ipo.id ?? previous?.id, deadline, sortDate,
          lotCost: lotPrice(prices.length ? Math.max(...prices) : null, shares) ?? previous?.lotCost });
      });
      setIpoOptions([...choices.values()].sort((a, b) => b.sortDate.localeCompare(a.sortDate) || a.name.localeCompare(b.name)));
      setCatalogLoaded(true);
    });
    return () => { active = false; };
  }, [action.type, ledgerUser]);
  const investorId = detail?.investor.id ?? "";
  const findIpo = (value: string) => ipoOptions.find(ipo => catalogKey(ipo.name) === catalogKey(value));
  const selectedIpo = findIpo(name);
  const applicationLotCost = selectedIpo?.lotCost ?? parseTwoDecimals(customLotPrice);
  const futureApplication = action.type === "apply" && effectiveDate > investorDay();
  const validLots = (value: string) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 1_000_000;
  const reserved = applications.reduce((sum, app) => sum +
    (validLots(app.lots) ? Number(app.lots) * (applicationLotCost ?? 0) : 0), 0);
  const availableOnDate = detail?.passbook.find(entry => entry.effectiveDate <= effectiveDate)?.available ?? 0;
  const proceeds = parseTwoDecimals(cash);
  const settingAllotment = action.type === "allot";
  const lotCost = settingAllotment ? action.ipo.lotCost ?? findIpo(action.ipo.name)?.lotCost : undefined;
  const checkingLotPrice = settingAllotment && !action.ipo.lotCost && !catalogLoaded;
  const allotmentRows = settingAllotment ? action.ipo.applications.map((app, index) => {
    const maxLots = app.appliedLots ?? (lotCost ? Math.floor(app.blocked / lotCost) : 0);
    const selection = allotments[index];
    const lots = maxLots ? (maxLots === 1 ? 1 : Number(selection.value)) : null;
    const cost = selection.result === "no" ? 0 : selection.result === "yes"
      ? (lots === null ? parseTwoDecimals(selection.value) : lots * (lotCost ?? 0)) : null;
    const valid = selection.result === "no" ||
      (cost !== null && Number.isSafeInteger(cost) && cost > 0 && cost <= app.blocked &&
        (lots === null || (Number.isSafeInteger(lots) && lots >= 1 && lots <= maxLots)));
    return { app, maxLots, selection, lots: selection.result === "no" && maxLots ? 0 : lots, cost, valid };
  }) : [];
  const allottedCost = settingAllotment ? allotmentRows.reduce((total, row) => total + (row.valid ? row.cost ?? 0 : 0), 0)
    : "ipo" in action ? action.ipo.cost : 0;
  const isSale = action.type === "book" || action.type === "editSale" || (settingAllotment && sold);
  const gross = isSale && proceeds !== null ? proceeds - allottedCost : null;
  const earliestDate = settingAllotment ? action.ipo.appliedOn : "ipo" in action ? action.ipo.allottedOn : undefined;
  const eligible = detail?.members?.filter(person => person.role === "owner" || person.role === "manager" ||
    (person.role === "viewer" && detail.investor.readerUids.includes(person.uid))) ?? [];
  const { amounts: roundedSplits, total: totalSplit, exceeds: splitExceeds } = allocateInvestorShares(gross ?? 0,
    splits.map(row => ({ mode: row.mode, value: parseTwoDecimals(row.value) ?? 0 })));
  const net = gross === null ? null : gross - (gross < 0 ? -totalSplit : totalSplit);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    try {
      let command: InvestorCommand;
      switch (action.type) {
        case "create": command = { action: "create", name }; break;
        case "deposit":
        case "withdraw":
          command = { action: action.type, investorId, amount: money(cash, "amount", 1), note, effectiveDate };
          break;
        case "apply":
          command = { action: "apply", investorId, name, effectiveDate,
            marketIpoId: selectedIpo?.id, lotCost: selectedIpo?.lotCost ?? money(customLotPrice, "price per lot", 1),
            applications: applications.map(app => ({ panCardId: app.panCardId, appliedLots: Number(app.lots) })) };
          break;
        case "allot": {
          if (allotmentRows.some(row => !row.valid)) throw new Error("Check the allotment for each PAN.");
          const allocation = { investorId, ipoId: action.ipo.id, effectiveDate,
            allocations: allotmentRows.map(row => row.cost ?? 0), allottedLots: allotmentRows.map(row => row.lots) };
          command = sold ? { action: "allotAndBook", ...allocation, saleDate, proceeds: money(cash, "sale proceeds"),
            splits: splits.map(row => ({ uid: row.uid, mode: row.mode, value: money(row.value, "split", 1) })) }
            : { action: "allot", ...allocation };
          break;
        }
        case "book":
        case "editSale": {
          const result = { investorId, ipoId: action.ipo.id, proceeds: money(cash, "sale proceeds"), effectiveDate,
            splits: splits.map(row => ({ uid: row.uid, mode: row.mode, value: money(row.value, "split", 1) })) };
          command = action.type === "editSale"
            ? { action: "editSale", ...result, saleVersion: action.ipo.saleVersion ?? 0 }
            : { action: "book", ...result };
          break;
        }
      }
      await submit(command);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t save the changes.");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <fieldset disabled={busy} className="space-y-4">
        {action.type !== "create" && (
          <label className="block text-sm">{settingAllotment ? "Allotment date" : isSale ? "Sale date" :
            action.type === "apply" ? "Application date" : "Transaction date"}
            <input className={input} type="date" required min={earliestDate} max={investorDay()}
              value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} />
            {futureApplication && <span className="block text-sm text-ledger-amber">
              This IPO closes in the future. Choose today or an earlier date to record an application.
            </span>}
          </label>
        )}
        {action.type === "create" && (
          <label className="block text-sm">Investor name
            <input className={input} required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
          </label>
        )}
        {action.type === "apply" && <InvestorIpoPicker choices={ipoOptions} value={name} inputClass={input}
          onChange={nextName => {
            const choice = findIpo(nextName);
            if (choice && choice.name !== selectedIpo?.name) {
              if (choice.deadline) setEffectiveDate(choice.deadline);
              setCustomLotPrice("");
            }
            setName(nextName);
          }} />}
        {action.type === "apply" && name.trim() && (
          <label className="block text-sm">Price per lot (₹)
            <input className={input} inputMode="decimal" required
              readOnly={!!selectedIpo?.lotCost} placeholder="Enter one lot’s price"
              value={selectedIpo?.lotCost ? asInput(selectedIpo.lotCost) : customLotPrice}
              onChange={e => setCustomLotPrice(e.target.value)} />
          </label>
        )}
        {(action.type === "deposit" || action.type === "withdraw") && (
          <label className="block text-sm">Amount (₹)
            <input className={input} type="text" dir="ltr" inputMode="decimal" placeholder="0.00" required
              defaultValue={cash} onChange={e => setCash(e.currentTarget.value)} />
          </label>
        )}
        {(action.type === "deposit" || action.type === "withdraw") && (
          <label className="block text-sm">Passbook note (optional)
            <input className={input} maxLength={120} value={note} onChange={e => setNote(e.target.value)} />
          </label>
        )}
        {action.type === "apply" && (
          <div className="space-y-3">
            {applications.map((app, index) => (
              <div key={app.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <label className="min-w-0 text-sm">PAN {index + 1}
                  <select className={input} required disabled={!panCards?.length} value={app.panCardId}
                    onChange={e => setApplications(rows => rows.map(row => row.key === app.key ? { ...row, panCardId: e.target.value } : row))}>
                    <option value="">Choose saved PAN</option>
                    {panCards?.filter(card => card.id === app.panCardId || !applications.some(other => other.panCardId === card.id))
                      .map(card => <option key={card.id} value={card.id}>{card.alias}{card.broker ? ` · ${card.broker}` : ""}</option>)}
                  </select>
                </label>
                <label className="text-sm">Lots
                  <input className={input} type="number" inputMode="numeric" min={1} max={1_000_000} step={1}
                    required value={app.lots}
                    onChange={e => setApplications(rows => rows.map(row => row.key === app.key ? { ...row, lots: e.target.value } : row))} />
                </label>
                <Button type="button" variant="ghost" disabled={applications.length === 1} aria-label={`Remove PAN ${index + 1}`}
                  onClick={() => setApplications(rows => rows.filter(row => row.key !== app.key))}>×</Button>
              </div>
            ))}
            {panError && <p role="alert" className="text-sm text-red-400">{panError}</p>}
            {!panError && !panCards && <p role="status" className="text-sm text-ledger-gray">Loading saved PANs…</p>}
            {panCards?.length === 0 && <p className="text-sm text-ledger-gray">Add a PAN under Admin Center → PAN cards to record an application.</p>}
            <Button type="button" variant="secondary" disabled={applications.length >= Math.min(panCards?.length ?? 0, 50)}
              onClick={() => setApplications(rows => [...rows, newApplication()])}>Add PAN</Button>
            <p className="text-sm">Total to block <strong>{formatInvestorMoney(reserved)}</strong>
              {" · "}Available on that date {formatInvestorMoney(availableOnDate)}
            </p>
            {reserved > availableOnDate && <p role="alert" className="text-sm text-red-400">Insufficient funds on the application date.</p>}
          </div>
        )}
        {settingAllotment && (
          <div className="space-y-3">
            {checkingLotPrice && <p role="status" className="text-sm text-ledger-gray">Checking IPO lot price…</p>}
            {allotmentRows.map(({ app, maxLots, selection, cost }, index) => {
              const update = (value: { result: string; value: string }) =>
                setAllotments(states => states.map((item, itemIndex) => itemIndex === index ? value : item));
              return <div key={app.panCardId ?? app.demat} className="space-y-2 rounded-lg border border-ledger-line p-3">
                <p className="text-sm">{app.demat} · {maxLots > 0 ? `${maxLots} ${maxLots === 1 ? "lot" : "lots"} applied · ` : ""}Blocked {formatInvestorMoney(app.blocked)}</p>
                <fieldset disabled={checkingLotPrice} className="flex flex-wrap gap-3">
                  <legend className="sr-only">Allotment for {app.demat}</legend>
                  {([["yes", "Received allotment"], ["no", "No allotment"]] as const).map(([result, label]) => (
                    <label key={result} className="flex min-h-11 items-center gap-2 rounded border border-ledger-line px-3 text-sm">
                      <input type="radio" name={`investor-allotment-${index}`} required value={result}
                        checked={selection.result === result} onChange={() => {
                      update({ result, value: result === "yes" ? (maxLots ? "1" : asInput(app.blocked)) : "" });
                      if (result !== "yes" && !allotments.some((row, rowIndex) => rowIndex !== index && row.result === "yes")) setSold(false);
                    }} />{label}
                    </label>
                  ))}
                </fieldset>
                {selection.result === "yes" && (maxLots === 1 ? <p className="text-sm">1 lot · {formatInvestorMoney(cost ?? 0)}</p> :
                  <label className="block text-sm">{maxLots ? "Lots received" : "Allotted cost (₹)"}
                    <input className={input} type={maxLots ? "number" : "text"} min={maxLots ? 1 : undefined}
                      max={maxLots || undefined} step={maxLots ? 1 : undefined}
                      inputMode={maxLots ? "numeric" : "decimal"} required value={selection.value}
                      onChange={e => update({ ...selection, value: e.target.value })} />
                  </label>)}
              </div>;
            })}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sold} disabled={allottedCost === 0}
                onChange={e => { setSold(e.target.checked); setSaleDate(effectiveDate); }} />
              Sold
            </label>
          </div>
        )}
        {isSale && (
          <div className="space-y-3">
            {settingAllotment && <label className="block text-sm">Sale date
              <input className={input} type="date" required min={effectiveDate} max={investorDay()} value={saleDate}
                onChange={e => setSaleDate(e.target.value)} />
            </label>}
            <label className="block text-sm">Net sale proceeds (₹)
              <input className={input} type="text" dir="ltr" inputMode="decimal" placeholder="0.00" required
                defaultValue={cash} onChange={e => setCash(e.currentTarget.value)} />
            </label>
            <p className="text-sm">Allotted cost {formatInvestorMoney(allottedCost)}
              {gross !== null && <> · Original result <strong>{formatInvestorMoney(gross)}</strong></>}
            </p>
            <h3 className="font-semibold">Split profit or loss</h3>
            {splits.map((row, index) => {
              const derivedAmount = roundedSplits[index];
              const derivedPercent = gross ? (derivedAmount / Math.abs(gross) * 100).toFixed(2) : "0.00";
              const edit = (change: Partial<typeof row>) =>
                setSplits(rows => rows.map(item => item.key === row.key ? { ...item, ...change } : item));
              return (
                <div key={row.key} className="space-y-2 rounded-lg border border-ledger-line p-3">
                  <label className="block text-sm">Recipient {index + 1}
                    <select className={input} required value={row.uid} onChange={e => edit({ uid: e.target.value })}>
                      <option value="">Choose a recipient</option>
                      {row.uid && !eligible.some(member => member.uid === row.uid) && "ipo" in action &&
                        <option value={row.uid}>{action.ipo.shares?.find(share => share.uid === row.uid)?.name ?? "Previous recipient"}</option>}
                      {eligible.filter(member => member.uid === row.uid || !splits.some(other => other.uid === member.uid))
                        .map(member => <option key={member.uid} value={member.uid}>{member.name}</option>)}
                    </select>
                  </label>
                  <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                    <label className="text-sm">Percent (%)
                      <input className={input} inputMode="decimal" value={row.mode === "percent" ? row.value : ""}
                        placeholder={row.mode === "amount" ? derivedPercent : "0.00"}
                        onChange={e => edit({ mode: "percent", value: e.target.value })} />
                    </label>
                    <label className="text-sm">Amount (₹)
                      <input className={input} inputMode="decimal" value={row.mode === "amount" ? row.value : ""}
                        placeholder={row.mode === "percent" ? asInput(derivedAmount) : "0.00"}
                        onChange={e => edit({ mode: "amount", value: e.target.value })} />
                    </label>
                    <Button type="button" variant="ghost" aria-label={`Remove recipient ${index + 1}`}
                      onClick={() => setSplits(rows => rows.filter(item => item.key !== row.key))}>×</Button>
                  </div>
                </div>
              );
            })}
            <Button type="button" variant="secondary" disabled={!gross || splits.length >= Math.min(eligible.length, 30)}
              onClick={() => setSplits(rows => [...rows, newSplit()])}>Add recipient</Button>
            {net !== null && <p aria-live="polite">Investor’s result <strong>{formatInvestorMoney(net)}</strong></p>}
            {gross !== null && splitExceeds && (
              <p role="alert" className="text-red-400">The total split exceeds the original IPO result.</p>
            )}
          </div>
        )}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <Button type="submit" isLoading={busy}
        disabled={(action.type === "apply" && (!applicationLotCost || futureApplication || reserved > availableOnDate ||
          applications.some(app => !app.panCardId || !validLots(app.lots)))) ||
          (settingAllotment && (allotmentRows.some(row => !row.valid) || (sold && !allottedCost))) ||
          (isSale && gross !== null && splitExceeds)}>
        {settingAllotment && sold ? "Save allotment and sale" : action.type === "book" ? "Book result" : action.type === "apply" ? "Record applications" : "Save"}
      </Button>
    </form>
  );
}
