import type { MarketIpo } from "./market-ipo";
import type { IpoOutlook } from "./ipo-outlook";

export interface DeepDiveSourceSnapshot {
  marketIpo: MarketIpo;
  aiOutlook: IpoOutlook | null;
  scrapedFinancials: {
    peRatio?: number;
    ronw?: number;
    debtToEquity?: number;
    revenue?: string;
    pat?: string;
    gmp?: string;
  };
}

interface IpoDeepDiveMetadata {
  generatedAt: number;
  generationTimeMs: number;
  generatorVersion: number;
  promptVersion: string; // e.g., "1.0.0"
  provider: string; // "Google"
  model: string;
  searchGrounding?: boolean;
  marketDataHash: string; // SHA-256 of stableStringify(snapshot)
  generatedByUid: string;
  generatedByName: string;
}

export interface IpoDeepDiveReport {
  executiveSummary: string;
  businessOverview: string;
  industryOverview: string;
  revenueAnalysis: string;
  profitability: string;
  debt: string;
  valuation: string;
  objectsOfIssue: string;
  promoterBackground: string;
  competitiveAdvantages: string;
  swot: {
    strengths: string[];
    weaknesses: string[];
    opportunities: string[];
    threats: string[];
  };
  riskMatrixText: string;
  greyMarketDiscussion: string;
  subscriptionAnalysis: string;
  comparableCompanies: string;
  investmentThesis: string;
  shortTermView: string;
  longTermView: string;
  finalVerdict: "Favorable" | "Balanced" | "Cautious" | "Uncertain";
  overallRisk: "Low" | "Moderate" | "Elevated" | "High";
  confidenceScore: number;
  charts: {
    riskRadar: {
      Financial: number;
      Operational: number;
      Competition: number;
      Regulatory: number;
      Execution: number;
    };
    valuationBreakdown: any;
    financialHealth: any;
    profitabilityTrend: any;
    strengthsVsWeaknesses: any;
  };
  dataSources?: {
    url: string;
    title: string;
    category: "Official Documents" | "Stock Exchanges" | "Financial Data" | "News" | "Other";
  }[];
}

export interface IpoDeepDive {
  ipoId: string;
  status: "idle" | "generating" | "completed" | "failed"; // For progress UI and recovery
  metadata: IpoDeepDiveMetadata;
  sourceSnapshot: DeepDiveSourceSnapshot;
  rawResponse?: string; // Stored for debugging JSON failures
  report?: IpoDeepDiveReport;
  lastError?: string;
}
