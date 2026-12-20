import { OpenAI } from 'openai';
import { parseGmp } from '../src/utils/marketGmp';
export { parseGmp } from '../src/utils/marketGmp';

export const MODEL_PROVIDER = "google";
export const MODEL_VERSION = "gemini-3.5-flash-lite";
export const PROMPT_VERSION = "ipo-outlook-v3";

export const SYSTEM_PROMPT = `You are an AI generating structured IPO Outlooks. 
You MUST ONLY use information explicitly supplied.
Do not infer.
Do not estimate missing company data.
Do not invent issue size, dates, industry, revenue, profits, debt, or management information.
If information is unavailable, return null.

Rules:
1. Return a structured JSON containing ONLY these keys:
   - "bearCase": { "min": number, "max": number, "probability": number (0-100) }
   - "baseCase": { "min": number, "max": number, "probability": number (0-100) }
   - "gmpCase": { "min": number, "max": number, "probability": number (0-100) } ONLY when published GMP is supplied; otherwise null
   - "bullCase": { "min": number, "max": number, "probability": number (0-100) }
   - "confidenceScore": number (0 to 100)
   - "rationale": string

2. CRITICAL: The min/max numbers for each case must represent the "Expected Listing Premium/Discount Percentage" (e.g., 25 means a 25% listing gain, -10 means a 10% listing loss). DO NOT output absolute price percentages like 125%.
3. Base the scenarios on supplied financial fundamentals, valuation, and subscription (if available). Include GMP only when explicitly supplied, never estimate or substitute it. If unavailable, use only bear/base/bull scenarios, set gmpCase to null, and explain that GMP is unavailable. The probabilities of the applicable scenarios must sum to 100.
4. High confidence (80-100) requires complete fundamentals. Partial data = moderate confidence. Missing critical data = low confidence. Never assign high confidence solely because GMP or subscription is strong.
5. If a field like peRatio, ronw, etc. is null, do NOT invent it. Note its absence in your rationale.
6. Do NOT include investment advice, recommendations, buy signals, or ratings.
7. Return JSON only.`;

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const metric = (value: unknown) => finite(value) ? value : null;

export function buildInputSnapshot(ipo: any) {
  return {
    gmp: parseGmp(ipo.gmp),
    subscription: metric(ipo.subscription),
    peRatio: metric(ipo.peRatio),
    ronw: metric(ipo.ronw),
    revenueGrowth: metric(ipo.revenueGrowth),
    profitGrowth: metric(ipo.profitGrowth),
    debtToEquity: metric(ipo.debtToEquity),
    issueSize: metric(ipo.issueSize),
  };
}

export function outlookTrigger(existing: any, input: ReturnType<typeof buildInputSnapshot>, preOpen: boolean, closeDate: boolean): string | null {
  if (!existing) return "Initial Creation";
  if (existing.status === "generating" || existing.status === "processing") return null;
  if (existing.status === "failed") return "Retry on Failure";
  const status = existing.triggerStatus || {};
  if (!status.preOpen && preOpen) return "T-1 Open Date";
  if (!status.closeDate && closeDate) return "Close Date";
  if (existing.promptVersion !== PROMPT_VERSION) return "Analysis model updated";
  const old = existing.inputSnapshot || {};
  if ((parseGmp(old.gmp) === null) !== (input.gmp === null)) return "GMP availability changed";
  const previousGmp = parseGmp(old.gmp);
  if (input.gmp !== null && previousGmp !== null) {
    const change = Math.abs(input.gmp - previousGmp);
    if (change >= 10 && change / Math.max(Math.abs(previousGmp), 1) >= 0.15) return "GMP Shift (>15% & >₹10)";
  }
  for (const key of ["peRatio", "ronw", "revenueGrowth", "profitGrowth", "debtToEquity", "issueSize"] as const) {
    if ((old[key] ?? null) !== input[key]) return "Financial inputs changed";
  }
  const previousSubscription = metric(old.subscription);
  if ((previousSubscription === null) !== (input.subscription === null)) return "Subscription availability changed";
  if (previousSubscription !== null && input.subscription !== null) {
    const change = Math.abs(input.subscription - previousSubscription);
    if (change >= 0.5 && change / Math.max(previousSubscription, 1) >= 0.25) return "Subscription changed";
  }
  return null;
}

const validProbability = (value: unknown) => finite(value) && value >= 0 && value <= 100;
const validRange = (range: any) => range && finite(range.min) && finite(range.max) &&
  range.min >= -100 && range.min <= range.max && validProbability(range.probability);

export function isValid(outlook: any, inputSnapshot: any) {
  if (!outlook || !validProbability(outlook.confidenceScore) ||
      typeof outlook.rationale !== "string" || !outlook.rationale.trim()) return false;
  const ranges = [outlook.bearCase, outlook.baseCase, outlook.bullCase];
  if (parseGmp(inputSnapshot.gmp) !== null) ranges.push(outlook.gmpCase);
  else if (!outlook.gmpCase || outlook.gmpCase.min !== 0 || outlook.gmpCase.max !== 0 || outlook.gmpCase.probability !== 0) return false;
  if (!ranges.every(validRange) || Math.abs(ranges.reduce((sum, range) => sum + range.probability, 0) - 100) > 1) return false;
  const missingCount = ["peRatio", "ronw", "revenueGrowth", "profitGrowth"].filter(key => !finite(inputSnapshot[key])).length;
  if (missingCount >= 2 && outlook.confidenceScore > 79) return false;
  return true;
}

// Older deployed clients expect a scenario object. Keep a zero-weight compatibility
// placeholder, never a prediction or actual GMP reading. New clients hide it.
export function normalizeOutlookPayload(outlook: any, input: ReturnType<typeof buildInputSnapshot>) {
  if (input.gmp !== null || !outlook || typeof outlook !== "object" || Array.isArray(outlook)) return outlook;
  return {
    ...outlook,
    gmpCase: { min: 0, max: 0, probability: 0 },
    rationale: typeof outlook.rationale === "string" && outlook.rationale.trim()
      ? outlook.rationale + " Published GMP is unavailable; the GMP scenario is excluded from this analysis."
      : outlook.rationale,
  };
}

export function buildOutlookPrompt(ipo: any) {
  const input = buildInputSnapshot(ipo);
  const percent = (value: number | null) => value === null ? "Unavailable" : value + "%";
  return [
    "IPO Name: " + ipo.name,
    "Price Band: " + (ipo.priceBand || "Unavailable"),
    "GMP: " + (input.gmp === null ? "Unavailable — do not infer or estimate" : "₹" + input.gmp),
    "Total subscription: " + (input.subscription === null ? "Unavailable" : input.subscription + "x"),
    "Lot Size: " + (ipo.lotSize || "Unavailable"),
    "Min Investment: " + (ipo.minInvestment || "Unavailable"),
    "Issue Size: " + (input.issueSize === null ? "Unavailable" : input.issueSize + " Crores"),
    "Open Date: " + (ipo.openDate || "Unavailable"),
    "Listing Date: " + (ipo.listingDate || "Unavailable"),
    "PE Ratio: " + (input.peRatio ?? "Unavailable"),
    "RoNW: " + percent(input.ronw),
    "Debt to Equity: " + (input.debtToEquity ?? "Unavailable"),
    "Revenue Growth: " + percent(input.revenueGrowth),
    "Profit Growth: " + percent(input.profitGrowth),
  ].join("\n");
}

export class OutlookGenerator {
  private activeClient: OpenAI;
  private primaryKey: string;
  private backupKey?: string;
  private usingBackupKey = false;

  constructor(primaryKey: string, backupKey?: string) {
    this.primaryKey = primaryKey;
    this.backupKey = backupKey;
    
    this.activeClient = new OpenAI({
      apiKey: this.primaryKey,
      baseURL: process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai",
      timeout: 90_000,
      maxRetries: 0,
    });
  }

  async generateOutlookPayload(ipoData: any, attempt = 0): Promise<any> {
    const prompt = buildOutlookPrompt(ipoData);

    try {
      const response = await this.activeClient.chat.completions.create({
        model: MODEL_VERSION,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt }
        ],
        response_format: { type: "json_object" },
      });

      const raw = response.choices[0].message.content;
      if (!raw) throw new Error("Empty response from AI");
      return normalizeOutlookPayload(JSON.parse(raw), buildInputSnapshot(ipoData));
    } catch (error: any) {
      if (!this.usingBackupKey && this.backupKey) {
        console.log(`Primary key failed (${error.status || error.message || 'unknown error'}). Switching to backup key...`);
        this.activeClient = new OpenAI({
          apiKey: this.backupKey,
          baseURL: process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai",
          timeout: 90_000,
          maxRetries: 0,
        });
        this.usingBackupKey = true;
        return await this.generateOutlookPayload(ipoData, attempt);
      }
      
      if (attempt >= 3) {
        throw new Error(`Max retries (3) exceeded. Last error: ${error.message}`);
      }
      
      if (error.status === 429 || (error.message && error.message.includes('429')) || error.status >= 500) {
        const backoffDelays = [60 * 1000, 180 * 1000, 5 * 60 * 1000];
        const delay = backoffDelays[attempt];
        console.log(`API Error. Waiting ${delay / 1000} seconds before retrying (Attempt ${attempt + 1})...`);
        await new Promise(res => setTimeout(res, delay));
        return await this.generateOutlookPayload(ipoData, attempt + 1);
      }
      
      throw error;
    }
  }
}
