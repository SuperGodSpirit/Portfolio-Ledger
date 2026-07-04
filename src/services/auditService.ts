import { addDoc, collection, getDocs, orderBy, query, serverTimestamp, Timestamp, where } from "firebase/firestore";
import { db } from "../config/firebase";
import type { AuditLog } from "../types/audit";
import type { LedgerUser } from "../types/user";

const getAuditCacheKeys = (uid: string) => ({
  data: `audit_cache_${uid}`,
  time: `audit_cache_time_${uid}`
});
const CACHE_DURATION_MS = 1000 * 60 * 60; // 1 hour

export const createAuditLog = async (
  log: Omit<AuditLog, "id" | "timestamp">
) => {
  try {
    await addDoc(collection(db, "audit_logs"), {
      ...log,
      timestamp: serverTimestamp(),
    });
    
    // Invalidate cache for the user who performed the action
    if (log.userUid) {
      const keys = getAuditCacheKeys(log.userUid);
      sessionStorage.removeItem(keys.data);
      sessionStorage.removeItem(keys.time);
    }
  } catch (error) {
    console.error("Failed to create audit log", error);
  }
};

export const getAuditLogs = async (user: LedgerUser): Promise<AuditLog[]> => {
  const keys = getAuditCacheKeys(user.uid);
  const now = Date.now();
  const cachedTime = sessionStorage.getItem(keys.time);
  const cachedData = sessionStorage.getItem(keys.data);

  if (cachedTime && cachedData && (now - parseInt(cachedTime, 10) < CACHE_DURATION_MS)) {
    try {
      return JSON.parse(cachedData) as AuditLog[];
    } catch (e) {
      console.warn("Failed to parse cached audit logs", e);
    }
  }

  const mapDoc = (doc: any) => {
    const data = doc.data();
    return {
      id: doc.id,
      eventType: data.eventType,
      entityType: data.entityType,
      entityId: data.entityId,
      userUid: data.userUid,
      userName: data.userName,
      description: data.description,
      portfolioId: data.portfolioId,
      timestamp: data.timestamp ? (data.timestamp as Timestamp).toDate().toISOString() : new Date().toISOString(),
    } as AuditLog;
  };

  if (user.role === "owner" || user.role === "manager") {
    const auditQuery = query(collection(db, "audit_logs"), orderBy("timestamp", "desc"));
    const snapshot = await getDocs(auditQuery);
    const result = snapshot.docs.map(mapDoc);
    
    sessionStorage.setItem(keys.data, JSON.stringify(result));
    sessionStorage.setItem(keys.time, now.toString());
    
    return result;
  }

  const allowedPortfolios: string[] = [];
  if (user.portfolioAlpha) allowedPortfolios.push("portfolioAlpha");
  if (user.portfolioBeta) allowedPortfolios.push("portfolioBeta");

  const logs: AuditLog[] = [];

  if (allowedPortfolios.length > 0) {
    const portQuery = query(collection(db, "audit_logs"), where("portfolioId", "in", allowedPortfolios));
    const portSnap = await getDocs(portQuery);
    logs.push(...portSnap.docs.map(mapDoc));
  }

  const sysQuery = query(collection(db, "audit_logs"), where("userUid", "==", user.uid), where("entityType", "==", "system"));
  const sysSnap = await getDocs(sysQuery);
  const sysLogs = sysSnap.docs.map(mapDoc);
  logs.push(...sysLogs);

  const uniqueMap = new Map<string, AuditLog>();
  logs.forEach(l => uniqueMap.set(l.id, l));
  const uniqueLogs = Array.from(uniqueMap.values());

  const sortedLogs = uniqueLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  sessionStorage.setItem(keys.data, JSON.stringify(sortedLogs));
  sessionStorage.setItem(keys.time, now.toString());

  return sortedLogs;
};

export const getAuditLogsForIpo = async (ipoId: string, user: LedgerUser): Promise<AuditLog[]> => {
  const mapDoc = (doc: any) => {
    const data = doc.data();
    return {
      id: doc.id,
      eventType: data.eventType,
      entityType: data.entityType,
      entityId: data.entityId,
      userUid: data.userUid,
      userName: data.userName,
      description: data.description,
      portfolioId: data.portfolioId,
      timestamp: data.timestamp ? (data.timestamp as Timestamp).toDate().toISOString() : new Date().toISOString(),
    } as AuditLog;
  };

  // Direct query to avoid fetching all logs. No orderBy to avoid requiring a composite index.
  const logsQuery = query(
    collection(db, "audit_logs"),
    where("entityId", "==", ipoId)
  );

  const snapshot = await getDocs(logsQuery);
  const logs = snapshot.docs.map(mapDoc);
  const sortedLogs = logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  if (user.role === "owner" || user.role === "manager") {
    return sortedLogs;
  }

  const allowedPortfolios: string[] = [];
  if (user.portfolioAlpha) allowedPortfolios.push("portfolioAlpha");
  if (user.portfolioBeta) allowedPortfolios.push("portfolioBeta");

  return sortedLogs.filter(log => 
    (log.portfolioId && allowedPortfolios.includes(log.portfolioId)) || 
    (log.entityType === "system" && log.userUid === user.uid)
  );
};
