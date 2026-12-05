import type { Timestamp } from "firebase/firestore";

type PersonalIpoStatus = "applied" | "allotted" | "not_allotted" | "closed";

export type DematAllotmentStatus = "pending" | "allotted" | "not_allotted";

export type DematApplicationDetail = {
  id: string; // e.g. "demat-1"
  label: string; // e.g. "Self", "Spouse", "Father"
  isAllotted: boolean;
  result?: DematAllotmentStatus;
  appliedLots?: number;
  allottedLots?: number;
};

export type PersonalIpoSale = {
  id: string;
  dematId: string;
  date: string;
  shares: number;
  pricePerShare: number;
  charges: number;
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
  totalSaleCharges?: number;
  netSaleProceeds?: number | null;
  sales?: PersonalIpoSale[];
  netProfit: number;
  notes?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

export type PersonalIpoApplicationInput = Pick<
  PersonalIpoRecord, "ipoName" | "category" | "lotSize" | "pricePerShare" | "allotmentDate" | "listingDate" | "marketIpoId"
> & {
  applications: { id: string; label: string; appliedLots: number }[];
};

export type PersonalIpoResultInput = {
  allotments: { id: string; result: DematAllotmentStatus; allottedLots: number }[];
  sales: PersonalIpoSale[];
};

export type PersonalIpoVersion = Pick<Timestamp, "seconds" | "nanoseconds"> | null;

export type PersonalIpoSaveRequest =
  | { operation: "create"; id: string; viewerId?: string; application: PersonalIpoApplicationInput }
  | { operation: "application"; id: string; version: PersonalIpoVersion; application: PersonalIpoApplicationInput }
  | { operation: "results"; id: string; version: PersonalIpoVersion; results: PersonalIpoResultInput }
  | { operation: "delete"; id: string; version: PersonalIpoVersion };
