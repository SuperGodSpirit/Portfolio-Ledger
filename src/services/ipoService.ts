import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../config/firebase";
import type { IpoFormValues, IpoRecord } from "../types/ipo";
import type { PortfolioId } from "../types/portfolio";
import type { LedgerUser } from "../types/user";
import { createAuditLog } from "./auditService";
import { notificationSender } from "./notificationSender";
import { calculateIpoSettlement } from "../utils/calculationEngine";

const getIpoCacheKeys = (uid: string) => ({
  data: `ipos_cache_v2_${uid}`,
  time: `ipos_cache_time_v2_${uid}`
});
const CACHE_DURATION_MS = 1000 * 60 * 60; // 1 hour

const clearIpoCache = (uid: string) => {
  const keys = getIpoCacheKeys(uid);
  sessionStorage.removeItem(keys.data);
  sessionStorage.removeItem(keys.time);
};

const mapIpoDocument = (ipoId: string, data: Partial<IpoRecord>): IpoRecord => {
  const storedEntries = data.memberEntries ?? {};
  const instructions = data.calculationSnapshot?.settlementInstructions ?? [];
  // Older forms stored a missing sale as zero. Preserve completed payments and recorded proceeds.
  const legacyMissingSale = data.allotmentRecorded === undefined &&
    Object.values(storedEntries).some((entry) => entry.allottedAmount > 0) &&
    Object.values(storedEntries).every((entry) => !entry.finalBankCredit) &&
    !instructions.some((instruction) => instruction.status === "settled");
  const memberEntries = legacyMissingSale
    ? Object.fromEntries(Object.entries(storedEntries).map(([key, entry]) => [
        key, entry.allottedAmount > 0 ? { ...entry, finalBankCredit: null } : entry,
      ]))
    : storedEntries;
  const calculationSnapshot = legacyMissingSale
    ? calculateIpoSettlement(memberEntries, [])
    : {
        totalProfitLoss: 0,
        memberEntitlements: [],
        ...data.calculationSnapshot,
        settlementInstructions: instructions.map((instruction) => ({
          ...instruction,
          id: instruction.id || `${instruction.from}-${instruction.to}-${instruction.amount}`,
          status: instruction.status || "pending",
          settledAt: instruction.settledAt || null,
        })),
      };

  return {
    id: ipoId,
    ipoName: data.ipoName ?? "",
    portfolioId: data.portfolioId as PortfolioId,
    portfolioName: data.portfolioName ?? "",
    psrVersionId: data.psrVersionId,
    lockedPsr: data.lockedPsr?.length ? data.lockedPsr : undefined,
    allotmentDate: data.allotmentDate ?? "",
    allotmentRecorded: data.allotmentRecorded,
    lotValue: data.lotValue ?? null,
    memberEntries,
    status: data.status ?? "active",
    createdByUid: data.createdByUid ?? "",
    createdByName: data.createdByName ?? "",
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
    calculationSnapshot,
  };
};


export const createIpo = async (values: IpoFormValues, user: LedgerUser) => {
  const docRef = await addDoc(collection(db, "ipos"), {
    ...values,
    createdByUid: user.uid,
    createdByName: user.name,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await createAuditLog({
    eventType: "ipo_created",
    entityType: "ipo",
    entityId: docRef.id,
    userUid: user.uid,
    userName: user.name,
    description: `Created IPO: ${values.ipoName}`,
    portfolioId: values.portfolioId,
  });

  // Automated Notification
  notificationSender.sendToPortfolio(
    [values.portfolioId],
    "New IPO Available",
    `${values.ipoName} is now open for applications.`,
    "ipoAlerts"
  ).catch(e => console.error("Failed to send IPO creation notification", e));

  clearIpoCache(user.uid);
  return docRef.id;
};

export const updateIpo = async (ipoId: string, values: IpoFormValues, user: LedgerUser) => {
  await updateDoc(doc(db, "ipos", ipoId), {
    ...values,
    updatedAt: serverTimestamp(),
  });

  await createAuditLog({
    eventType: "ipo_edited",
    entityType: "ipo",
    entityId: ipoId,
    userUid: user.uid,
    userName: user.name,
    description: `Edited IPO: ${values.ipoName}`,
    portfolioId: values.portfolioId,
  });

  clearIpoCache(user.uid);
};

export const archiveIpo = async (ipoId: string, user: LedgerUser, ipoName: string, portfolioId: string) => {
  await updateDoc(doc(db, "ipos", ipoId), {
    status: "archived",
    updatedAt: serverTimestamp(),
  });

  await createAuditLog({
    eventType: "ipo_archived",
    entityType: "ipo",
    entityId: ipoId,
    userUid: user.uid,
    userName: user.name,
    description: `Archived IPO: ${ipoName}`,
    portfolioId,
  });

  clearIpoCache(user.uid);
};

export const unarchiveIpo = async (ipoId: string, user: LedgerUser, ipoName: string, portfolioId: string) => {
  await updateDoc(doc(db, "ipos", ipoId), {
    status: "active",
    updatedAt: serverTimestamp(),
  });

  await createAuditLog({
    eventType: "ipo_restored",
    entityType: "ipo",
    entityId: ipoId,
    userUid: user.uid,
    userName: user.name,
    description: `Restored IPO: ${ipoName}`,
    portfolioId,
  });

  clearIpoCache(user.uid);
};

export const updateSettlementStatus = async (
  ipoId: string,
  instructionId: string,
  status: "pending" | "settled",
  user: LedgerUser,
  portfolioId: string
) => {
  const ipoRef = doc(db, "ipos", ipoId);
  const ipoSnap = await getDoc(ipoRef);
  if (!ipoSnap.exists()) return;

  const data = ipoSnap.data() as Partial<IpoRecord>;
  if (!data.calculationSnapshot) return;

  const instructions = data.calculationSnapshot.settlementInstructions || [];
  let updatedAmount = 0;
  let updatedFrom = "";
  let updatedTo = "";

  const updatedInstructions = instructions.map((inst) => {
    const matchId = inst.id || `${inst.from}-${inst.to}-${inst.amount}`;
    if (matchId === instructionId) {
      updatedAmount = inst.amount;
      updatedFrom = inst.from;
      updatedTo = inst.to;
      return {
        ...inst,
        status,
        settledAt: status === "settled" ? new Date().toISOString() : null,
      };
    }
    return inst;
  });

  await updateDoc(ipoRef, {
    "calculationSnapshot.settlementInstructions": updatedInstructions,
    updatedAt: serverTimestamp(),
  });

  await createAuditLog({
    eventType: status === "settled" ? "settlement_settled" : "settlement_pending",
    entityType: "settlement",
    entityId: ipoId,
    userUid: user.uid,
    userName: user.name,
    description: `${status === "settled" ? "Marked settled" : "Reopened"} settlement: ${updatedFrom} pays ₹${updatedAmount} to ${updatedTo}`,
    portfolioId,
  });

  // Automated Notification
  notificationSender.sendToPortfolio(
    [portfolioId],
    `Settlement ${status === "settled" ? "Settled" : "Pending"}`,
    `${updatedFrom} pays ₹${updatedAmount} to ${updatedTo}`,
    "settlementAlerts"
  ).catch(e => console.error("Failed to send settlement notification", e));

  clearIpoCache(user.uid);
};

export const getIpoById = async (ipoId: string, role?: LedgerUser["role"]): Promise<IpoRecord | null> => {
  const ref = doc(db, "ipos", ipoId);
  const snapshot = await (role === "viewer" ? getDocFromServer(ref) : getDoc(ref));

  if (!snapshot.exists()) {
    return null;
  }

  return mapIpoDocument(snapshot.id, snapshot.data() as Partial<IpoRecord>);
};

export const getIpos = async (user: LedgerUser): Promise<IpoRecord[]> => {
  const canReadAll = user.role === "owner" || user.role === "manager";
  const keys = getIpoCacheKeys(user.uid);
  const now = Date.now();
  const cachedTime = sessionStorage.getItem(keys.time);
  const cachedData = sessionStorage.getItem(keys.data);

  if (canReadAll && cachedTime && cachedData && (now - parseInt(cachedTime, 10) < CACHE_DURATION_MS)) {
    try {
      return JSON.parse(cachedData) as IpoRecord[];
    } catch (e) {
      console.warn("Failed to parse cached IPOs", e);
    }
  }

  let iposQuery;

  if (canReadAll) {
    iposQuery = query(collection(db, "ipos"));
  } else {
    const allowedPortfolios: string[] = user.portfolios ? [...user.portfolios] : [];
    if (user.portfolioAlpha && !allowedPortfolios.includes("portfolioAlpha")) allowedPortfolios.push("portfolioAlpha");
    if (user.portfolioBeta && !allowedPortfolios.includes("portfolioBeta")) allowedPortfolios.push("portfolioBeta");

    if (allowedPortfolios.length === 0) {
      return [];
    }
    iposQuery = query(collection(db, "ipos"), where("portfolioId", "in", allowedPortfolios));
  }

  const snapshot = await (canReadAll ? getDocs(iposQuery) : getDocsFromServer(iposQuery));

  const records = snapshot.docs.map((ipoDoc) =>
    mapIpoDocument(ipoDoc.id, ipoDoc.data() as Partial<IpoRecord>),
  );

  const sortedRecords = records.sort((a, b) => {
    if (a.allotmentDate !== b.allotmentDate) {
      return b.allotmentDate.localeCompare(a.allotmentDate);
    }
    
    // Handle both real Firestore Timestamps and JSON-parsed mocked timestamps
    const timeA = a.createdAt ? (typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : (a.createdAt as any).seconds * 1000) : 0;
    const timeB = b.createdAt ? (typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : (b.createdAt as any).seconds * 1000) : 0;
    return timeB - timeA;
  });

  if (canReadAll) {
    sessionStorage.setItem(keys.data, JSON.stringify(sortedRecords));
    sessionStorage.setItem(keys.time, now.toString());
  }

  return sortedRecords;
};

export const filterIposForUser = (ipos: IpoRecord[], user: LedgerUser) => {
  if (user.role === "owner" || user.role === "manager") {
    return ipos;
  }

  return ipos.filter((ipo) => {
    const allowedPortfolios: string[] = user.portfolios ? [...user.portfolios] : [];
    if (user.portfolioAlpha && !allowedPortfolios.includes("portfolioAlpha")) allowedPortfolios.push("portfolioAlpha");
    if (user.portfolioBeta && !allowedPortfolios.includes("portfolioBeta")) allowedPortfolios.push("portfolioBeta");
    
    return allowedPortfolios.includes(ipo.portfolioId);
  });
};
