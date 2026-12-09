import type { Timestamp } from "firebase/firestore";

export type UserRole = "owner" | "manager" | "viewer" | "guest";
type UserStatus = "pending" | "active" | "deactivated" | "rejected";

export interface NotificationPreferences {
  enabled: boolean;
  ipoAlerts: boolean;
  settlementAlerts: boolean;
  adminAlerts: boolean;
}

export type LedgerUser = {
  uid: string;
  name: string;
  email?: string;
  role: UserRole;
  status: UserStatus;
  portfolios: string[];
  notificationTokens?: string[];
  notifications?: NotificationPreferences;
  lastReadNotificationAt?: string | null;
  // Legacy fields for migration fallback (optional)
  active?: boolean;
  portfolioAlpha?: boolean;
  portfolioBeta?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
};

const isUserRole = (role: unknown): role is UserRole =>
  role === "owner" || role === "manager" || role === "viewer" || role === "guest";

export const normalizeUserRole = (role: unknown): UserRole | null => {
  if (typeof role !== "string") {
    return null;
  }

  const normalizedRole = role.toLowerCase();
  return isUserRole(normalizedRole) ? normalizedRole : null;
};

export const isActiveLedgerProfile = (profile?: { status?: unknown; active?: unknown }) =>
  profile?.status === "active" ||
  ((profile?.status === "" || profile?.status === undefined) && profile?.active === true);
