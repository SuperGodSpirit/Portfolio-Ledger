import { Timestamp } from "firebase/firestore";

type ScenarioRange = {
  min: number;
  max: number;
  probability?: number | "Low" | "Moderate" | "High";
};
export type IpoOutlook = {
  id: string;
  ipoId: string;

  modelProvider: string;
  modelVersion: string;
  promptVersion?: string;

  generatedAt: Timestamp | { toMillis: () => number } | any;
  gmpAtGeneration?: number | null;
  generationDurationMs?: number;
  triggerReason?: string;
  triggeredBy?: string;
  triggeredByRole?: string;
  triggerStatus?: {
    initial: boolean;
    preOpen: boolean;
    closeDate: boolean;
  };

  status:
    | "pending"
    | "processing"
    | "completed"
    | "failed";

  lastError?: string;

  bearCase: ScenarioRange;
  baseCase: ScenarioRange;
  gmpCase: ScenarioRange;
  bullCase: ScenarioRange;

  confidenceScore: number;
  rationale: string;

  inputSnapshot?: {
    gmp?: number | null;
    subscription?: number | null;
    peRatio?: number | null;
    ronw?: number | null;
    revenueGrowth?: number | null;
    profitGrowth?: number | null;
    debtToEquity?: number | null;
    issueSize?: number | null;
  };

  rawResponse?: string;

  actualListingGain: number | null;
  modelAccuracyScore: number | null;
};
