import crypto from 'crypto';
import type { DeepDiveSourceSnapshot, IpoDeepDiveReport } from '../src/types/ipo-deep-dive';

export const DEEP_DIVE_PROVIDER = "Google";
export const DEEP_DIVE_MODEL = "gemini-2.5-flash";
export const DEEP_DIVE_PROMPT_VERSION = "2.0.0";

const SYSTEM_PROMPT = `You are an elite financial analyst creating a highly structured Deep Dive Research Report for an upcoming IPO.

Data Precedence & Grounding Rules:
Priority 1: Use the Portfolio Ledger snapshot data provided in the prompt.
Priority 2: Use the Stored AI Outlook context provided.
Priority 3: Use the Google Search tool whenever required to obtain missing or outdated factual information (e.g., missing RHP details, financial metrics, recent news, grey market premiums). Base factual claims on grounded search results when available.
Priority 4: If information cannot be found via search, mention it as "Unavailable" or use reasoned inference. Do NOT fabricate unavailable information. Do NOT fail the entire report because one metric couldn't be found; gracefully continue.

Rules:
1. Return a structured JSON matching this exact schema:
{
  "executiveSummary": string,
  "businessOverview": string,
  "industryOverview": string,
  "revenueAnalysis": string,
  "profitability": string,
  "debt": string,
  "valuation": string,
  "objectsOfIssue": string,
  "promoterBackground": string,
  "competitiveAdvantages": string,
  "swot": {
    "strengths": string[],
    "weaknesses": string[],
    "opportunities": string[],
    "threats": string[]
  },
  "riskMatrixText": string,
  "greyMarketDiscussion": string,
  "subscriptionAnalysis": string,
  "comparableCompanies": string,
  "investmentThesis": string,
  "shortTermView": string,
  "longTermView": string,
  "finalVerdict": "Favorable" | "Balanced" | "Cautious" | "Uncertain",
  "overallRisk": "Low" | "Moderate" | "Elevated" | "High",
  "confidenceScore": number,
  "charts": {
    "riskRadar": {
      "Financial": number,
      "Operational": number,
      "Competition": number,
      "Regulatory": number,
      "Execution": number
    },
    "valuationBreakdown": {},
    "financialHealth": {},
    "profitabilityTrend": {},
    "strengthsVsWeaknesses": {}
  }
}

2. finalVerdict MUST be exactly one of: "Favorable", "Balanced", "Cautious", "Uncertain". Do NOT give explicit buy/sell advice.
3. overallRisk MUST be exactly one of: "Low", "Moderate", "Elevated", "High".
4. confidenceScore (0-100) reflects the completeness and consistency of available public information, NOT a prediction of investment performance.
5. In charts.riskRadar, provide a risk score (0-100) where 100 means extreme risk and 0 means no risk.
6. Write professionally and objectively.`;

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

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    // Base URL shouldn't include /openai anymore, it should be the direct Gemini models endpoint
    this.baseUrl = (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/models").replace('/openai', '/models');
  }

  async generateDeepDive(snapshot: DeepDiveSourceSnapshot): Promise<{ report: IpoDeepDiveReport, rawResponse: string, timeMs: number }> {
    const startTime = Date.now();
    
    const promptText = `
IPO Name: ${snapshot.marketIpo.name}
Price Band: ${snapshot.marketIpo.priceBand}
GMP: ${snapshot.marketIpo.gmp || snapshot.scrapedFinancials?.gmp || 'Unknown'}
Lot Size: ${snapshot.marketIpo.lotSize || 'Unknown'}
Min Investment: ${snapshot.marketIpo.minInvestment || 'Unknown'}
Issue Size: ${snapshot.marketIpo.issueSize ? snapshot.marketIpo.issueSize + ' Crores' : 'Unknown'}

Financial Metrics (Scraped/RHP):
PE Ratio: ${snapshot.scrapedFinancials?.peRatio || snapshot.marketIpo.peRatio || 'Unknown'}
RoNW: ${snapshot.scrapedFinancials?.ronw || snapshot.marketIpo.ronw || 'Unknown'}%
Debt to Equity: ${snapshot.scrapedFinancials?.debtToEquity || snapshot.marketIpo.debtToEquity || 'Unknown'}
Revenue: ${snapshot.scrapedFinancials?.revenue || 'Unknown'}
PAT (Profit After Tax): ${snapshot.scrapedFinancials?.pat || 'Unknown'}

AI Outlook Summary Context (if any):
${snapshot.aiOutlook ? `Bear Case: ${snapshot.aiOutlook.bearCase.min}% to ${snapshot.aiOutlook.bearCase.max}%
Base Case: ${snapshot.aiOutlook.baseCase.min}% to ${snapshot.aiOutlook.baseCase.max}%
Bull Case: ${snapshot.aiOutlook.bullCase.min}% to ${snapshot.aiOutlook.bullCase.max}%` : 'No outlook data available'}
`;

    const payload = {
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }]
      },
      contents: [
        { role: "user", parts: [{ text: promptText }] }
      ],
      tools: [{ googleSearch: {} }],
      generationConfig: {
        temperature: 0.2
      }
    };

    const url = `${this.baseUrl}/${DEEP_DIVE_MODEL}:generateContent?key=${this.apiKey}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini API Error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    const timeMs = Date.now() - startTime;
    
    const candidate = data.candidates?.[0];
    if (!candidate) {
      throw new Error("No candidates returned from Gemini API");
    }

    let rawResponse = candidate.content?.parts?.[0]?.text || "{}";
    
    // Clean up potential markdown formatting if model wraps it in ```json
    if (rawResponse.startsWith('```json')) {
      rawResponse = rawResponse.replace(/^```json\n/, '').replace(/\n```$/, '');
    } else if (rawResponse.startsWith('```')) {
      rawResponse = rawResponse.replace(/^```\n/, '').replace(/\n```$/, '');
    }

    let report: IpoDeepDiveReport;
    try {
      report = JSON.parse(rawResponse);
    } catch (e) {
      throw new Error("Failed to parse Deep Dive report as JSON.");
    }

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

    return { report, rawResponse, timeMs };
  }
}
