import { collection, doc, getDoc, onSnapshot, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import { isActiveLedgerProfile, normalizeUserRole, type LedgerUser, type NotificationPreferences } from "../types/user";

type UserDocumentData = {
  name?: unknown;
  role?: unknown;
  status?: unknown;
  portfolios?: unknown;
  // Legacy fields
  active?: unknown;
  portfolioAlpha?: unknown;
  portfolioBeta?: unknown;
  PortfolioAlpha?: unknown;
  PortfolioBeta?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastReadNotificationAt?: unknown;
  notifications?: Partial<NotificationPreferences>;
};

export const DISPLAY_NAME_MAX_LENGTH = 80;

export const validateDisplayName = (value: string): string => {
  const name = value.trim();
  if (!name || name.length > DISPLAY_NAME_MAX_LENGTH || /[\r\n]/.test(name)) {
    throw new Error("Enter a display name of up to 80 characters.");
  }

  return name;
};

export const updateDisplayName = async (uid: string, value: string): Promise<string> => {
  const name = validateDisplayName(value);
  await updateDoc(doc(db, "users", uid), { name, updatedAt: serverTimestamp() });
  return name;
};

export const resubmitAccessRequest = async (uid: string): Promise<void> => {
  const profile = doc(db, "users", uid);
  await runTransaction(db, async (transaction) => {
    const status = (await transaction.get(profile)).data()?.status;
    if (status === "pending") return;
    if (status !== "rejected") throw new Error("Only declined access requests can be resubmitted.");
    transaction.update(profile, { status: "pending", updatedAt: serverTimestamp() });
  });
};

export const getAssignedPortfolioIds = (data: UserDocumentData): string[] => {
  if (Array.isArray(data.portfolios)) {
    return data.portfolios.filter((id): id is string => typeof id === "string");
  }

  const portfolios: string[] = [];
  if (data.portfolioAlpha === true || data.PortfolioAlpha === true) portfolios.push("portfolioAlpha");
  if (data.portfolioBeta === true || data.PortfolioBeta === true) portfolios.push("portfolioBeta");
  return portfolios;
};

export type PersonalLedgerMember = Pick<LedgerUser, "uid" | "name"> & { role: "owner" | "manager" | "viewer" };

export const subscribeToPersonalLedgerMembers = (
  onMembers: (members: PersonalLedgerMember[]) => void,
  onError: () => void,
) => onSnapshot(collection(db, "users"), (snapshot) => {
  const members = snapshot.docs.flatMap((profile) => {
    const data = profile.data();
    const legacyDeactivated = (data.status === undefined || data.status === "") && data.active === false;
    if (!isActiveLedgerProfile(data) && data.status !== "deactivated" && !legacyDeactivated) return [];

    const role = normalizeUserRole(data.role);
    if (!role || role === "guest") return [];

    const name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : "Investor";
    return [{ uid: profile.id, name, role }];
  }).sort((a, b) => a.name.localeCompare(b.name) || a.uid.localeCompare(b.uid));
  onMembers(members);
}, onError);

export const getLedgerUser = async (uid: string): Promise<LedgerUser | null> => {
  const userSnapshot = await getDoc(doc(db, "users", uid));

  if (!userSnapshot.exists()) {
    return null;
  }

  const data = userSnapshot.data() as UserDocumentData;
  const role = normalizeUserRole(data.role);

  const status = data.status === "pending" || data.status === "active" || data.status === "deactivated" || data.status === "rejected"
    ? data.status
    : (!data.status && data.active === true ? "active" : "deactivated");
  const portfolios = getAssignedPortfolioIds(data);

  if (typeof data.name !== "string" || !role) {
    throw new Error("User profile is missing required name or role fields.");
  }

  return {
    uid,
    name: data.name,
    role,
    status,
    portfolios,
    // Keep legacy around just in case
    active: status === "active",
    portfolioAlpha: portfolios.includes("portfolioAlpha"),
    portfolioBeta: portfolios.includes("portfolioBeta"),
    createdAt: data.createdAt as any,
    updatedAt: data.updatedAt as any,
    notifications: data.notifications ? {
      enabled: data.notifications.enabled !== false,
      ipoAlerts: data.notifications.ipoAlerts !== false,
      settlementAlerts: data.notifications.settlementAlerts !== false,
      adminAlerts: data.notifications.adminAlerts !== false,
    } : undefined,
    lastReadNotificationAt: typeof data.lastReadNotificationAt === "string" ? data.lastReadNotificationAt : null,
  };
};
