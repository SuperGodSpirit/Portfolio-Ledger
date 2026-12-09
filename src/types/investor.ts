export type Investor = {
  id: string;
  name: string;
  available: number;
  blocked: number;
  invested: number;
  netResult: number;
  readerUids: string[];
};

export type InvestorMember = { uid: string; name: string; role: string };
export type InvestorSplit = { uid: string; mode: "percent" | "amount"; value: number };
export type InvestorShare = {
  id: string;
  investorName: string;
  ipoName: string;
  ipoId: string;
  amount: number;
  date: string;
};

export type InvestorShareTotal = { userId: string; userName: string; amount: number };

export type InvestorIpo = {
  id: string;
  name: string;
  status: "applied" | "allotted" | "no-allotment" | "booked";
  applications: { demat: string; blocked: number; appliedLots?: number; allotted?: number; allottedLots?: number; panCardId?: string }[];
  blocked: number;
  cost: number;
  lotCost?: number;
  marketIpoId?: string;
  appliedOn?: string;
  allottedOn?: string;
  bookedOn?: string;
  saleVersion?: number;
  proceeds?: number;
  gross?: number;
  investorResult?: number;
  shares?: { uid: string; name: string; amount: number; mode?: InvestorSplit["mode"]; value?: number }[];
};

export type InvestorPassbookEntry = {
  id: string;
  date: string;
  effectiveDate: string;
  label: string;
  change: number;
  available: number;
  ipoId?: string;
};

export type InvestorDetail = {
  investor: Investor;
  ipos: InvestorIpo[];
  passbook: InvestorPassbookEntry[];
  members?: InvestorMember[];
};

export type InvestorCommand =
  | { action: "create"; name: string }
  | { action: "deposit" | "withdraw"; investorId: string; amount: number; note: string; effectiveDate: string }
  | { action: "apply"; investorId: string; name: string; marketIpoId?: string; lotCost: number; applications: { panCardId: string; appliedLots: number }[]; effectiveDate: string }
  | { action: "allot"; investorId: string; ipoId: string; allocations: number[]; allottedLots: (number | null)[]; effectiveDate: string }
  | { action: "allotAndBook"; investorId: string; ipoId: string; allocations: number[]; allottedLots: (number | null)[]; effectiveDate: string; saleDate: string; proceeds: number; splits: InvestorSplit[] }
  | ({ investorId: string; ipoId: string; proceeds: number; splits: InvestorSplit[]; effectiveDate: string }
    & ({ action: "book" } | { action: "editSale"; saleVersion: number }))
  | { action: "deleteEntry"; investorId: string; entryId: string }
  | { action: "deleteIpo"; investorId: string; ipoId: string }
  | { action: "grant" | "revoke"; investorId: string; uid: string };
