import crypto from "node:crypto";
import { deepDiveMessages } from "../src/utils/deepDiveErrors";
import type { DeepDiveSourceSnapshot, IpoDeepDiveReport } from '../src/types/ipo-deep-dive';
import { parseGmp } from '../src/utils/marketGmp';

export const DEEP_DIVE_PROVIDER = "Google";
export const DEEP_DIVE_MODEL = "gemini-3.5-flash-lite";
export const DEEP_DIVE_PROMPT_VERSION = "2.2.0";

const SYSTEM_PROMPT = `You are an elite financial analyst creating a highly structured Deep Dive Research Report for an upcoming IPO.

Use the PaisaFolio snapshot as the primary source. Treat prior AI outlooks as context and estimates, not independent factual evidence.
Label missing facts "Unavailable". Do not invent financial metrics, business details, comparable companies, or news.

Rules:
1. Follow the supplied JSON schema and complete every section. Write professionally and objectively. Use "Unavailable" for information that cannot be found.
2. Do not give explicit buy or sell advice.
3. The confidence score reflects completeness and consistency of public information, not a prediction of performance.
4. Use risk scores from 0 (no risk) to 100 (extreme risk).
5. If published GMP is unavailable, do not search for, estimate, infer or substitute it. Explain the missing data and analyze valuation, financials and subscription instead.`;

const reportSections = [
  "executiveSummary", "businessOverview", "industryOverview", "revenueAnalysis", "profitability",
  "debt", "valuation", "objectsOfIssue", "promoterBackground", "competitiveAdvantages",
  "riskMatrixText", "greyMarketDiscussion", "subscriptionAnalysis", "comparableCompanies",
  "investmentThesis", "shortTermView", "longTermView",
];
const swotSections = ["strengths", "weaknesses", "opportunities", "threats"];
const risks = ["Financial", "Operational", "Competition", "Regulatory", "Execution"];
const verdicts = ["Favorable", "Balanced", "Cautious", "Uncertain"];
const levels = ["Low", "Moderate", "Elevated", "High"];
const score = { type: "number", minimum: 0, maximum: 100 };
const propertiesFor = (keys: string[], value: object) =>
  Object.fromEntries(keys.map(key => [key, value]));
const reportSchema = {
  type: "object",
  required: [...reportSections, "swot", "finalVerdict", "overallRisk", "confidenceScore", "charts"],
  properties: {
    ...propertiesFor(reportSections, { type: "string" }),
    swot: {
      type: "object",
      required: swotSections,
      properties: propertiesFor(swotSections, { type: "array", items: { type: "string" } }),
    },
    finalVerdict: { type: "string", enum: verdicts },
    overallRisk: { type: "string", enum: levels },
    confidenceScore: score,
    charts: {
      type: "object",
      required: ["riskRadar"],
      properties: {
        riskRadar: { type: "object", required: risks, properties: propertiesFor(risks, score) },
      },
    },
  },
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const isScore = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
const isText = (value: unknown) => typeof value === "string" && Boolean(value.trim());
const isTextList = (value: unknown) => Array.isArray(value) && value.every(isText);

function parseReport(raw: string): IpoDeepDiveReport {
  const text = raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, "$1");
  let report: Record<string, unknown>;
  try {
    report = asRecord(JSON.parse(text));
  } catch {
    throw new Error(deepDiveMessages.incomplete);
  }
  const swot = asRecord(report.swot);
  const charts = asRecord(report.charts);
  const radar = asRecord(charts.riskRadar);
  if (!reportSections.every(section => isText(report[section])) ||
      !swotSections.every(section => isTextList(swot[section])) ||
      !risks.every(risk => isScore(radar[risk])) ||
      typeof report.finalVerdict !== "string" || !verdicts.includes(report.finalVerdict) ||
      typeof report.overallRisk !== "string" || !levels.includes(report.overallRisk) ||
      !isScore(report.confidenceScore)) {
    throw new Error(deepDiveMessages.incomplete);
  }
  return {
    ...report,
    charts: { valuationBreakdown: {}, financialHealth: {}, profitabilityTrend: {}, strengthsVsWeaknesses: {}, ...charts },
  } as unknown as IpoDeepDiveReport;
}

// Deterministic JSON stringify
function stableStringify(obj: any): string {
  if (obj === null) return 'null';
  if (typeof obj !== 'object') return JSON.stringify(obj);
  
  if (Array.isArray(obj)) {
    return '[' + obj.map(stableStringify).join(',') + ']';
  }
  
  const keys = Object.keys(obj).sort();
  let result = '{';
  for (let i = 0; i < keys.length; i++) {
    if (i > 0) result += ',';
    result += JSON.stringify(keys[i]) + ':' + stableStringify(obj[keys[i]]);
  }
  result += '}';
  return result;
}

export function generateMarketDataHash(snapshot: DeepDiveSourceSnapshot): string {
  const stableString = stableStringify(snapshot);
  return crypto.createHash('sha256').update(stableString).digest('hex');
}

function categorizeDomain(url: string): 'Official Documents' | 'Stock Exchanges' | 'Financial Data' | 'News' | 'Other' {
  try {
    const domain = new URL(url).hostname.toLowerCase();
    
    if (domain.includes('nseindia') || domain.includes('bseindia')) return 'Stock Exchanges';
    if (domain.includes('sebi.gov')) return 'Official Documents';
    if (domain.includes('moneycontrol') || domain.includes('screener') || domain.includes('ticker') || domain.includes('ipowatch') || domain.includes('chittorgarh')) return 'Financial Data';
    if (domain.includes('economictimes') || domain.includes('business-standard') || domain.includes('livemint') || domain.includes('bloomberg') || domain.includes('reuters') || domain.includes('cnbctv18') || domain.includes('money.rediff')) return 'News';
    
    return 'Other';
  } catch (e) {
    return 'Other';
  }
}

export class DeepDiveGenerator {
  private apiKey: string;
  private baseUrl: string;
  private searchGrounding: boolean;

  constructor(apiKey: string, searchGrounding = process.env.DEEP_DIVE_GOOGLE_SEARCH === "true") {
    this.searchGrounding = searchGrounding;
    this.apiKey = apiKey;
    // Base URL shouldn't include /openai anymore, it should be the direct Gemini models endpoint
    this.baseUrl = (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/models").replace('/openai', '/models');
  }

  async generateDeepDive(snapshot: DeepDiveSourceSnapshot): Promise<{ report: IpoDeepDiveReport, rawResponse: string, timeMs: number, searchGrounding: boolean }> {
    const startTime = Date.now();
    const outlook = snapshot.aiOutlook?.status === "completed" ? snapshot.aiOutlook : null;
    const { marketIpo, scrapedFinancials } = snapshot;
    const ronw = scrapedFinancials?.ronw ?? marketIpo.ronw;
    const gmp = parseGmp(marketIpo.gmp);
    
    const promptText = `
IPO Name: ${snapshot.marketIpo.name}
Price Band: ${snapshot.marketIpo.priceBand}
GMP: ${gmp === null ? 'Unavailable — no GMP-based analysis' : '₹' + gmp}
Total subscription: ${marketIpo.subscription == null ? 'Unavailable' : marketIpo.subscription + 'x'}
Lot Size: ${snapshot.marketIpo.lotSize || 'Unknown'}
Application window: ${marketIpo.openDate ?? 'Unknown'} to ${marketIpo.closeDate ?? 'Unknown'}
Listing date: ${marketIpo.listingDate ?? 'Unknown'}
Min Investment: ${snapshot.marketIpo.minInvestment || 'Unknown'}
Issue Size: ${snapshot.marketIpo.issueSize != null ? snapshot.marketIpo.issueSize + ' Crores' : 'Unknown'}

Financial Metrics (Scraped/RHP):
PE Ratio: ${scrapedFinancials?.peRatio ?? marketIpo.peRatio ?? 'Unknown'}
RoNW: ${ronw == null ? 'Unknown' : ronw + '%'}
Debt to Equity: ${scrapedFinancials?.debtToEquity ?? marketIpo.debtToEquity ?? 'Unknown'}
Revenue growth: ${snapshot.scrapedFinancials?.revenue || 'Unknown'}
Profit after tax growth: ${snapshot.scrapedFinancials?.pat || 'Unknown'}

AI Outlook Summary Context (if any):
${outlook?.bearCase && outlook.baseCase && outlook.bullCase ? `Bear Case: ${outlook.bearCase.min}% to ${outlook.bearCase.max}%
Base Case: ${outlook.baseCase.min}% to ${outlook.baseCase.max}%
Bull Case: ${outlook.bullCase.min}% to ${outlook.bullCase.max}%
Stored AI rationale: ${outlook.rationale ?? 'Unavailable'}` : 'No completed outlook available'}
`;

    const payload = {
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT + (this.searchGrounding
          ? "\nUse Google Search for missing or outdated facts and base new factual claims on the search results."
          : "\nUse only the supplied snapshot and stored outlook. Live search is disabled. Mark facts not supported by the supplied data as Unavailable.") }]
      },
      contents: [
        { role: "user", parts: [{ text: promptText }] }
      ],
      ...(this.searchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: reportSchema
      }
    };

    const url = this.baseUrl + "/" + DEEP_DIVE_MODEL + ":generateContent";
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000),
    }).catch(() => { throw new Error(deepDiveMessages.unavailable); });

    if (!response.ok) {
      console.warn("Gemini Deep Dive HTTP failure", response.status, DEEP_DIVE_MODEL);
      if (response.status === 429) throw new Error(deepDiveMessages.quota);
      if (response.status >= 500) throw new Error(deepDiveMessages.unavailable);
      throw new Error(deepDiveMessages.configuration);
    }

    const data = await response.json().catch(() => { throw new Error(deepDiveMessages.incomplete); });
    const timeMs = Date.now() - startTime;
    const candidate = data.candidates?.[0];
    if (!candidate || (candidate.finishReason && candidate.finishReason !== "STOP")) {
      throw new Error(deepDiveMessages.incomplete);
    }

    const parts: { text?: string; thought?: boolean }[] = candidate.content?.parts ?? [];
    const rawResponse = parts.filter(part => !part.thought && typeof part.text === "string")
      .map(part => part.text).join("");
    const report = parseReport(rawResponse);
    if (gmp === null) report.greyMarketDiscussion = "Published GMP is unavailable and is excluded from this report.";

    // Extract grounding metadata for dataSources
    const dataSources = [];
    const groundingChunks = candidate.groundingMetadata?.groundingChunks || [];
    const seenUrls = new Set<string>();

    for (const chunk of groundingChunks) {
      if (chunk.web?.uri && chunk.web?.title) {
        if (!seenUrls.has(chunk.web.uri)) {
          seenUrls.add(chunk.web.uri);
          dataSources.push({
            title: chunk.web.title,
            url: chunk.web.uri,
            category: categorizeDomain(chunk.web.uri)
          });
        }
      }
    }

    report.dataSources = dataSources;

    return { report, rawResponse, timeMs, searchGrounding: this.searchGrounding };
  }
}
