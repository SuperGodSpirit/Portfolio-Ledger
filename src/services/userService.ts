import { doc, getDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import { normalizeUserRole, type LedgerUser, type NotificationPreferences } from "../types/user";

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

export const getAssignedPortfolioIds = (data: UserDocumentData): string[] => {
  if (Array.isArray(data.portfolios)) {
    return data.portfolios.filter((id): id is string => typeof id === "string");
  }

  const portfolios: string[] = [];
  if (data.portfolioAlpha === true || data.PortfolioAlpha === true) portfolios.push("portfolioAlpha");
  if (data.portfolioBeta === true || data.PortfolioBeta === true) portfolios.push("portfolioBeta");
  return portfolios;
};

export const getLedgerUser = async (uid: string): Promise<LedgerUser | null> => {
  const userSnapshot = await getDoc(doc(db, "users", uid));

  if (!userSnapshot.exists()) {
    return null;
  }

  const data = userSnapshot.data() as UserDocumentData;
  const role = normalizeUserRole(data.role);

  const status = data.status === "pending" || data.status === "active" || data.status === "deactivated"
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
