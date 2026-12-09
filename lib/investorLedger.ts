import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { isActiveLedgerProfile, normalizeUserRole } from "../src/types/user";
import type { Investor, InvestorIpo, InvestorMember, InvestorPassbookEntry, InvestorShare, InvestorShareTotal } from "../src/types/investor";
import { allocateInvestorShares, investorDay, maxInvestorAmount } from "../src/utils/investorMoney";

export class InvestorError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvestorError("Invalid request.");
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string, limit = 100): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > limit) {
    throw new InvestorError(`Enter a valid ${label}.`);
  }
  return value.trim();
}

function id(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new InvestorError("Invalid account or record ID.");
  return value;
}

function amount(value: unknown, min = 0, max = maxInvestorAmount): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new InvestorError("Enter a valid amount.");
  }
  return value;
}

function member(uid: string, profile?: Record<string, unknown>): InvestorMember | undefined {
  const role = normalizeUserRole(profile?.role);
  if (!isActiveLedgerProfile(profile) || !role || role === "guest") return;
  return { uid, role, name: typeof profile?.name === "string" ? profile.name : "Member" };
}

const isStaff = (person: InvestorMember) => person.role === "owner" || person.role === "manager";
const notFound = () => new InvestorError("Investor ledger is unavailable.", 404);
type PassbookRow = InvestorPassbookEntry & { sequence: number; phase?: "apply" | "allot" | "sale" };
const readDay = (row: Pick<PassbookRow, "date" | "effectiveDate">) =>
  row.effectiveDate ?? investorDay(new Date(row.date));
const compareEntries = (a: PassbookRow, b: PassbookRow) =>
  readDay(a).localeCompare(readDay(b)) || a.sequence - b.sequence;
const phaseOf = (row: PassbookRow) => row.phase ?? (
  row.label.startsWith("Funds blocked · ") ? "apply" :
    /^(Allotment recorded|Funds released) · /.test(row.label) ? "allot" :
      /^(Principal accounted for|Net investor (profit|loss)) · /.test(row.label) ? "sale" : undefined
);

function checkedDay(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InvestorError("Enter a valid date.");
  const parsed = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value > investorDay()) {
    throw new InvestorError("Choose today or an earlier date.");
  }
  return value;
}

export async function readInvestorLedger(db: Firestore, uid: string, action?: string, recordId?: string, profiles = db) {
  const actor = member(uid, (await profiles.doc(`users/${uid}`).get()).data());
  if (!actor) throw new InvestorError("Active accounts only.", 403);
  const staff = isStaff(actor);
  if (action === "shareTotals") {
    if (!staff) throw new InvestorError("Only owners and managers can view member share totals.", 403);
    const shares = await db.collection("investor_shares").select("userUid", "amount").get();
    const totals = new Map<string, number>();
    for (const share of shares.docs) {
      const { userUid, amount } = share.data() as { userUid: string; amount: number };
      totals.set(userUid, (totals.get(userUid) ?? 0) + amount);
    }
    if (!totals.size) return { totals: [] };
    const users = await profiles.getAll(
      ...Array.from(totals.keys(), uid => profiles.collection("users").doc(uid)),
      { fieldMask: ["name"] },
    );
    return { totals: users.map(user => ({
      userId: user.id, userName: String(user.get("name") || "Member"), amount: totals.get(user.id)!,
    } satisfies InvestorShareTotal)) };
  }
  if (action === "shares") {
    const targetUid = recordId ? id(recordId) : uid;
    if (targetUid !== uid && !staff) throw notFound();
    const snapshot = await db.collection("investor_shares").where("userUid", "==", targetUid).get();
    return { shares: snapshot.docs.map(doc => {
      const value = doc.data() as InvestorShare;
      return { id: doc.id, investorName: value.investorName, ipoName: value.ipoName, ipoId: value.ipoId, amount: value.amount, date: value.date };
    }).sort((a, b) => b.date.localeCompare(a.date)) };
  }

  const investors = db.collection("investors");
  if (!recordId) {
    const snapshot = await (staff ? investors : investors.where("readerUids", "array-contains", uid)).get();
    return { investors: snapshot.docs.map(doc => {
      const value = doc.data() as Investor;
      return { id: doc.id, name: value.name, available: value.available, blocked: value.blocked, invested: value.invested, netResult: value.netResult };
    }).sort((a, b) => a.name.localeCompare(b.name)) };
  }

  const ref = investors.doc(id(recordId));
  const [{ investor, ipos, entries }, users] = await Promise.all([
    db.runTransaction(async tx => {
      const investor = (await tx.get(ref)).data() as Investor | undefined;
      if (!investor || (!staff && !investor.readerUids.includes(uid))) throw notFound();
      const [ipos, entries] = await Promise.all([
        tx.get(ref.collection("ipos").orderBy("sequence", "desc")),
        tx.get(ref.collection("passbook").orderBy("sequence", "desc")),
      ]);
      return { investor, ipos, entries };
    }, { readOnly: true }),
    staff ? profiles.collection("users").select("name", "role", "status", "active").get() : null,
  ]);
  let runningBalance = 0;
  const passbook = entries.docs.map(doc => ({ ...doc.data(), id: doc.id } as PassbookRow)).sort(compareEntries)
    .map(row => ({ ...row, available: runningBalance += row.change }));
  const dates = new Map<string, Partial<InvestorIpo>>();
  for (const entry of passbook) {
    if (!entry.ipoId) continue;
    const phase = phaseOf(entry);
    const fields = dates.get(entry.ipoId) ?? {};
    if (phase === "apply") fields.appliedOn = readDay(entry);
    if (phase === "allot") fields.allottedOn = readDay(entry);
    if (phase === "sale") fields.bookedOn = readDay(entry);
    dates.set(entry.ipoId, fields);
  }
  return {
    investor: { id: ref.id, name: investor.name, available: investor.available, blocked: investor.blocked,
      invested: investor.invested, netResult: investor.netResult, readerUids: staff ? investor.readerUids : [] },
    ipos: ipos.docs.map(doc => {
      const value = doc.data() as InvestorIpo;
      // The funding amounts and statuses are shared. Internal demat labels are staff-only.
      return { ...dates.get(doc.id), ...value, id: doc.id, applications: value.applications.map((app, index) => staff
        ? app : { demat: `Application ${index + 1}`, blocked: app.blocked, appliedLots: app.appliedLots,
          allotted: app.allotted, allottedLots: app.allottedLots }) };
    }),
    passbook: passbook.reverse().map(entry => ({ ...entry, effectiveDate: readDay(entry) })),
    ...(users && { members: users.docs.flatMap(doc => {
      const user = member(doc.id, doc.data());
      // Keep revoked/inactive accounts identifiable for staff managing existing grants.
      if (user) return [user];
      const profile = doc.data();
      return investor.readerUids.includes(doc.id)
        ? [{ uid: doc.id, role: "inactive", name: String(profile.name ?? "Inactive member") }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name)) }),
  };
}

export async function writeInvestorLedger(db: Firestore, uid: string, raw: unknown, profiles = db) {
  const input = object(raw);
  const commandId = id(input.commandId);
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const fingerprint = hash(JSON.stringify(input));
  const receipt = db.collection("investor_commands").doc(hash(`${uid}:${commandId}`));
  const investors = db.collection("investors");
  const ref = input.action === "create" ? investors.doc() : investors.doc(id(input.investorId));
  const date = new Date().toISOString();

  return db.runTransaction(async tx => {
    const readProfile = (id: string) => {
      const profile = profiles.doc(`users/${id}`);
      return db === profiles ? tx.get(profile) : profile.get();
    };
    const actor = member(uid, (await readProfile(uid)).data());
    if (!actor || !isStaff(actor)) throw new InvestorError("Only owners and managers can make changes.", 403);
    const previous = (await tx.get(receipt)).data();
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new InvestorError("This request has already been used.", 409);
      return { id: previous.investorId as string };
    }

    if (input.action === "create") {
      tx.create(ref, { name: text(input.name, "investor name"), readerUids: [],
        available: 0, blocked: 0, invested: 0, netResult: 0, sequence: 0, createdAt: date, createdBy: uid });
      tx.create(receipt, { fingerprint, investorId: ref.id, date });
      return { id: ref.id };
    }

    const data = (await tx.get(ref)).data() as (Investor & { sequence: number }) | undefined;
    if (!data) throw notFound();
    let { available, blocked, invested, netResult, sequence } = data;
    const affectsPassbook = input.action !== "grant" && input.action !== "revoke";
    const existing = affectsPassbook ? (await tx.get(ref.collection("passbook"))).docs
      .map(doc => ({ ...doc.data(), id: doc.id } as PassbookRow)) : [];
    const removed = new Set<string>();
    const newRows = new Set<string>();
    const rows = [...existing];
    const effectiveDate = input.effectiveDate === undefined ? investorDay(new Date(date)) : checkedDay(input.effectiveDate);
    const passbook = (label: string, change: number, ipoId?: string, phase?: PassbookRow["phase"], order?: number, entryDay = effectiveDate) => {
      const entryId = ref.collection("passbook").doc().id;
      newRows.add(entryId);
      rows.push({ id: entryId, label, change, available: 0, date, effectiveDate: entryDay, sequence: order ?? ++sequence,
        ...(ipoId ? { ipoId } : {}), ...(phase ? { phase } : {}) });
    };

    switch (input.action) {
      case "deposit":
      case "withdraw": {
        const money = amount(input.amount, 1);
        const note = typeof input.note === "string" ? input.note.trim().slice(0, 120) : "";
        const deposit = input.action === "deposit";
        passbook(`${deposit ? "Money received" : "Money returned"}${note ? ` · ${note}` : ""}`, deposit ? money : -money);
        break;
      }
      case "deleteEntry": {
        const entry = existing.find(row => row.id === id(input.entryId));
        if (!entry || entry.ipoId) throw new InvestorError("Only standalone money entries can be removed here.", 409);
        removed.add(entry.id);
        break;
      }
      case "grant":
      case "revoke": {
        const target = id(input.uid);
        if (input.action === "grant") {
          const targetMember = member(target, (await readProfile(target)).data());
          if (targetMember?.role !== "viewer") throw new InvestorError("Choose an active member account.");
        }
        const readerUids = input.action === "grant" ? [...new Set([...data.readerUids, target])]
          : data.readerUids.filter(reader => reader !== target);
        tx.update(ref, { readerUids });
        break;
      }
      case "apply": {
        const name = text(input.name, "IPO name");
        const lotCost = amount(input.lotCost, 1);
        if (!Array.isArray(input.applications) || !input.applications.length || input.applications.length > 50) {
          throw new InvestorError("Add between 1 and 50 demat applications.");
        }
        const requested = input.applications.map(row => {
          const app = object(row);
          const appliedLots = amount(app.appliedLots, 1, 1_000_000);
          return { panCardId: id(app.panCardId), appliedLots, blocked: amount(appliedLots * lotCost, 1) };
        });
        if (new Set(requested.map(app => app.panCardId)).size !== requested.length) {
          throw new InvestorError("Select each saved PAN only once.");
        }
        const snapshots = await tx.getAll(...requested.map(app => db.collection("pan_directory").doc(app.panCardId)));
        const applications = requested.map((app, index) => {
          const card = snapshots[index]?.data();
          if (!card || typeof card.alias !== "string" || !card.alias.trim()) {
            throw new InvestorError("Select an existing card from the PAN directory.");
          }
          return { ...app, demat: card.alias };
        });
        const reserved = applications.reduce((total, app) => total + app.blocked, 0);
        const ipo = ref.collection("ipos").doc();
        blocked += reserved;
        passbook(`Funds blocked · ${name}`, -reserved, ipo.id, "apply");
        const marketIpoId = input.marketIpoId ? text(input.marketIpoId, "IPO reference", 500) : undefined;
        tx.create(ipo, { name, applications, blocked: reserved, cost: 0, status: "applied", sequence, date, appliedOn: effectiveDate,
          lotCost, ...(marketIpoId && { marketIpoId }) });
        break;
      }
      case "allot":
      case "allotAndBook":
      case "book":
      case "editSale":
      case "deleteIpo": {
        const ipoRef = ref.collection("ipos").doc(id(input.ipoId));
        let ipo = (await tx.get(ipoRef)).data() as InvestorIpo | undefined;
        if (!ipo) throw new InvestorError("IPO application not found.", 404);
        const ipoRows = existing.filter(row => row.ipoId === ipoRef.id).sort(compareEntries);
        const oldShares = input.action === "editSale" || input.action === "deleteIpo"
          ? (await tx.get(db.collection("investor_shares").where("ipoId", "==", ipoRef.id))).docs
            .filter(doc => doc.data().investorId === ref.id)
          : [];
        if (input.action === "deleteIpo") {
          if (!ipoRows.length) throw new InvestorError("This IPO has no linked passbook history.", 409);
          if (ipo.status === "applied") blocked -= ipo.blocked;
          if (ipo.status === "allotted") invested -= ipo.cost;
          if (ipo.status === "booked") netResult -= ipo.investorResult ?? 0;
          ipoRows.forEach(row => removed.add(row.id));
          oldShares.forEach(share => tx.delete(share.ref));
          tx.delete(ipoRef);
          break;
        }
        const firstStage = ipoRows.find(row => phaseOf(row) === "apply");
        const appliedOn = ipo.appliedOn ?? (firstStage && readDay(firstStage));
        let allotmentUpdate: Partial<InvestorIpo> = {};
        const combined = input.action === "allotAndBook";
        if (input.action === "allot" || combined) {
          if (ipo.status !== "applied") throw new InvestorError("Allotment has already been recorded.", 409);
          if (appliedOn && effectiveDate < appliedOn) throw new InvestorError("Allotment cannot be dated before the application.");
          const allocations = input.allocations;
          if (!Array.isArray(allocations) || allocations.length !== ipo.applications.length) {
            throw new InvestorError("Enter an allotment amount for every application.");
          }
          const counts = input.allottedLots;
          if (counts !== undefined && (!Array.isArray(counts) || counts.length !== ipo.applications.length)) {
            throw new InvestorError("Enter lots allotted for each application.");
          }
          const lotCost = ipo.lotCost;
          const applications = ipo.applications.map((app, index) => {
            const allotted = amount(allocations[index], 0, app.blocked);
            const count = counts?.[index];
            const allottedLots = count == null ? undefined : amount(count, 0, 1_000_000);
            const appliedLots = app.appliedLots ?? (lotCost ? Math.floor(app.blocked / lotCost) : 0);
            if (appliedLots > 0 && allottedLots !== undefined && allottedLots > appliedLots) {
              throw new InvestorError("Lots allotted cannot exceed the lots applied for that PAN.");
            }
            if (lotCost && app.blocked >= lotCost &&
              (allottedLots === undefined || allottedLots * lotCost !== allotted)) {
              throw new InvestorError("Allotted cost must match the number of lots received.");
            }
            return { ...app, allotted, ...(allottedLots !== undefined ? { allottedLots } : {}) };
          });
          const cost = applications.reduce((sum, app) => sum + app.allotted, 0);
          blocked -= ipo.blocked;
          invested += cost;
          passbook(`Allotment recorded · ${ipo.name}`, 0, ipoRef.id, "allot");
          if (ipo.blocked > cost) passbook(`Funds released · ${ipo.name}`, ipo.blocked - cost, ipoRef.id, "allot");
          allotmentUpdate = { applications, cost, allottedOn: effectiveDate, status: cost ? "allotted" : "no-allotment" };
          if (!combined) {
            tx.update(ipoRef, allotmentUpdate);
            break;
          }
          if (!cost) throw new InvestorError("Record at least one allotment before booking a sale.");
          ipo = { ...ipo, ...allotmentUpdate };
        }

        const editing = input.action === "editSale";
        if (ipo.status !== (editing ? "booked" : "allotted")) throw new InvestorError("This IPO’s status changed. Refresh and try again.", 409);
        const saleVersion = ipo.saleVersion ?? 0;
        if (editing && input.saleVersion !== saleVersion) {
          throw new InvestorError("This sale changed while you were editing it. Refresh the page and reopen the result.", 409);
        }
        const allotment = ipoRows.find(row => phaseOf(row) === "allot");
        const earliestSale = ipo.allottedOn ?? (allotment ? readDay(allotment) : appliedOn);
        const saleDay = combined ? checkedDay(input.saleDate) : effectiveDate;
        if (earliestSale && saleDay < earliestSale) throw new InvestorError("A sale cannot be dated before allotment.");
        const proceeds = amount(input.proceeds);
        const originalIpo = ipo;
        const gross = proceeds - ipo.cost;
        if (!Array.isArray(input.splits) || input.splits.length > 30) throw new InvestorError("Invalid split recipients.");
        const inputs = input.splits.map(row => {
          const split = object(row);
          const target = id(split.uid);
          if (split.mode !== "percent" && split.mode !== "amount") throw new InvestorError("Choose how to enter the split.");
          const value = amount(split.value, 1, split.mode === "percent" ? 10_000 : Math.abs(gross));
          return { target, mode: split.mode as "percent" | "amount", value };
        });
        if (new Set(inputs.map(row => row.target)).size !== inputs.length) throw new InvestorError("Choose each recipient once.");
        const allocation = allocateInvestorShares(gross, inputs);
        if (allocation.exceeds || (!gross && inputs.length)) {
          throw new InvestorError("The total split cannot exceed the IPO result.");
        }
        const recipients = await Promise.all(inputs.map(async (row, index) => {
          const user = member(row.target, (await readProfile(row.target)).data());
          const rounded = allocation.amounts[index];
          const signed = rounded && gross < 0 ? -rounded : rounded;
          const prior = editing ? originalIpo.shares?.find(share => share.uid === row.target && share.amount === signed) : undefined;
          if (!user || (!isStaff(user) && !data.readerUids.includes(user.uid))) {
            if (prior) return { ...prior, mode: row.mode, value: row.value };
            throw new InvestorError("A recipient no longer has access to this investor.", 409);
          }
          return { uid: user.uid, name: user.name, amount: signed, mode: row.mode, value: row.value };
        }));
        const investorResult = gross - recipients.reduce((sum, row) => sum + row.amount, 0);
        const oldSale = editing ? ipoRows.filter(row => phaseOf(row) === "sale") : [];
        if (editing && oldSale.length !== 2) throw new InvestorError("This sale has incomplete passbook history.", 409);
        oldSale.forEach(row => removed.add(row.id));
        oldShares.forEach(share => tx.delete(share.ref));
        if (!editing) invested -= ipo.cost;
        netResult += investorResult - (editing ? ipo.investorResult ?? 0 : 0);
        passbook(`Principal accounted for · ${ipo.name}`, ipo.cost, ipoRef.id, "sale", oldSale[0]?.sequence, saleDay);
        passbook(`${investorResult < 0 ? "Net investor loss" : "Net investor profit"} · ${ipo.name}`, investorResult, ipoRef.id, "sale", oldSale[1]?.sequence, saleDay);
        tx.update(ipoRef, { ...allotmentUpdate, status: "booked", proceeds, gross, investorResult,
          bookedOn: saleDay, saleVersion: saleVersion + 1, shares: recipients });
        for (const recipient of recipients.filter(row => row.amount !== 0)) {
          tx.create(db.collection("investor_shares").doc(), {
            userUid: recipient.uid, investorId: ref.id, investorName: data.name,
            ipoId: ipoRef.id, ipoName: ipo.name, amount: recipient.amount, date: saleDay,
          });
        }
        break;
      }
      default:
        throw new InvestorError("Unknown investor action.");
    }

    if (affectsPassbook) {
      available = 0;
      const passbookRef = ref.collection("passbook");
      for (const row of rows.sort(compareEntries)) {
        if (removed.has(row.id)) {
          tx.delete(passbookRef.doc(row.id));
          continue;
        }
        available += row.change;
        if (!Number.isSafeInteger(available) || available < 0) {
          throw new InvestorError(`Insufficient available balance on ${readDay(row)} for “${row.label}”.`);
        }
        if (newRows.has(row.id)) {
          const { id: entryId, ...entry } = row;
          tx.create(passbookRef.doc(entryId), { ...entry, available });
        }
      }
      if (available > maxInvestorAmount) throw new InvestorError("The resulting balance is too large.");
    }
    tx.update(ref, { available, blocked, invested, netResult, sequence });
    tx.create(receipt, { fingerprint, investorId: ref.id, date });
    return { id: ref.id };
  });
}
