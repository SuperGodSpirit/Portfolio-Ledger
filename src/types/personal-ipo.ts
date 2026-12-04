import type { Timestamp } from "firebase/firestore";

export type PersonalIpoStatus = "applied" | "allotted" | "not_allotted" | "closed";

export type DematApplicationDetail = {
  id: string; // e.g. "demat-1"
  label: string; // e.g. "Self", "Spouse", "Father"
  isAllotted: boolean;
  allottedLots?: number;
};

export type PersonalIpoRecord = {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  ipoName: string;
  marketIpoId?: string;
  category: "retail" | "shni" | "bhni" | "other";
  applicationsCount: number; // e.g. 3 Demat IDs
  applications: DematApplicationDetail[];
  lotSize: number;
  pricePerShare: number;
  amountPerApplication: number;
  totalBlockedAmount: number;
  allotmentDate?: string;
  listingDate?: string;
  status: PersonalIpoStatus;
  allottedCount: number; // e.g. 1 out of 3
  sellingPricePerShare?: number | null;
  totalProceeds?: number | null;
  netProfit: number;
  notes?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export type PersonalIpoFormValues = Omit<PersonalIpoRecord, "id" | "createdAt" | "updatedAt">;
