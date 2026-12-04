import type { Timestamp } from "firebase/firestore";
import type { MemberCode, PortfolioId, PortfolioMember } from "./portfolio";

export type IpoStatus = "active" | "archived";

export type SettlementInstruction = {
  id: string;
  from: string;
  to: string;
  amount: number;
  status: "pending" | "settled";
  settledAt: string | null;
};

export type MemberEntitlement = {
  memberCode: MemberCode;
  memberName: string;
  actual: number;
  entitled: number;
  net: number;
};

export type CalculationSnapshot = {
  totalProfitLoss: number;
  totalInvestment?: number;
  memberEntitlements: MemberEntitlement[];
  settlementInstructions: SettlementInstruction[];
};

export type IpoMemberEntry = {
  memberCode: MemberCode;
  memberName: string;
  appliedLots?: number;
  allottedLots?: number;
  appliedAmount: number;
  allottedAmount: number;
  finalBankCredit: number | null;
};

export type IpoRecord = {
  id: string;
  ipoName: string;
  portfolioId: PortfolioId;
  portfolioName: string;
  psrVersionId?: string; // Links to the PSR version used for calculation
  lockedPsr?: PortfolioMember[]; // Stores the exact PSR array used during creation
  allotmentDate: string;
  allotmentRecorded?: boolean;
  lotValue?: number | null;
  memberEntries: Record<string, IpoMemberEntry>;
  status: IpoStatus;
  createdByUid: string;
  createdByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  calculationSnapshot: CalculationSnapshot;
};

export type IpoFormValues = {
  ipoName: string;
  portfolioId: PortfolioId;
  portfolioName: string;
  psrVersionId?: string;
  lockedPsr?: PortfolioMember[];
  allotmentDate: string;
  allotmentRecorded?: boolean;
  lotValue: number | null;
  status: IpoStatus;
  memberEntries: Record<string, IpoMemberEntry>;
  calculationSnapshot: CalculationSnapshot;
};
