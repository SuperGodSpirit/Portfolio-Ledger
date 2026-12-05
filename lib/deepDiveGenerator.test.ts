import assert from "node:assert/strict";
import test from "node:test";
import { DeepDiveGenerator, DEEP_DIVE_MODEL } from "./deepDiveGenerator";
import type { DeepDiveSourceSnapshot } from "../src/types/ipo-deep-dive";
import { deepDiveMessages, describeDeepDiveError } from "../src/utils/deepDiveErrors";

const snapshot = {
  marketIpo: { name: "Canopy Technologies", priceBand: "₹260–275" },
  aiOutlook: null,
  scrapedFinancials: {},
} as DeepDiveSourceSnapshot;
const generator = new DeepDiveGenerator("local-test-key");

test("requests grounded structured output and joins only report parts", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.match(url, new RegExp("/" + DEEP_DIVE_MODEL + ":generateContent$"));
    assert.doesNotMatch(url, /local-test-key/);
    assert.equal(new Headers(init.headers).get("x-goog-api-key"), "local-test-key");
    const payload = JSON.parse(String(init.body));
    assert.deepEqual(payload.tools, [{ googleSearch: {} }]);
    assert.equal(payload.generationConfig.responseMimeType, "application/json");
    const { required, properties } = payload.generationConfig.responseJsonSchema;
    assert.ok(required.includes("executiveSummary") && required.includes("charts"));
    const report = {
      ...Object.fromEntries(required.filter((key: string) => properties[key].type === "string").map((key: string) => [key, "Unavailable"])),
      finalVerdict: "Uncertain",
      overallRisk: "Moderate",
      confidenceScore: 15,
      swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
      charts: { riskRadar: { Financial: 30, Operational: 40, Competition: 50, Regulatory: 60, Execution: 70 } },
    };
    const text = JSON.stringify(report);
    return Response.json({ candidates: [{
      finishReason: "STOP",
      content: { parts: [{ text: "analysis", thought: true }, { text: text.slice(0, 120) }, { text: text.slice(120) }] },
      groundingMetadata: { groundingChunks: [
        { web: { uri: "https://www.nseindia.com/test", title: "Exchange notice" } },
        { web: { uri: "https://www.nseindia.com/test", title: "Duplicate notice" } },
      ] },
    }] });
  });
  const result = await new DeepDiveGenerator("local-test-key", true).generateDeepDive(snapshot);
  assert.equal(result.searchGrounding, true);
  assert.equal(result.report.charts.riskRadar.Financial, 30);
  assert.equal(result.report.dataSources?.length, 1);
  assert.doesNotMatch(result.rawResponse, /analysis/);
});

test("rejects malformed, incomplete and truncated reports", async (t) => {
  for (const [text, finishReason] of [["broken JSON", "STOP"], ["{}", "STOP"], ["{}", "MAX_TOKENS"]]) {
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
      candidates: [{ finishReason, content: { parts: [{ text }] } }],
    }));
    await assert.rejects(generator.generateDeepDive(snapshot), { message: deepDiveMessages.incomplete });
    fetch.mock.restore();
  }
});

test("does not retry a quota error or expose Gemini’s response body", async (t) => {
  const original = process.env.DEEP_DIVE_GOOGLE_SEARCH;
  delete process.env.DEEP_DIVE_GOOGLE_SEARCH;
  t.after(() => {
    if (original === undefined) delete process.env.DEEP_DIVE_GOOGLE_SEARCH;
    else process.env.DEEP_DIVE_GOOGLE_SEARCH = original;
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    assert.equal(payload.tools, undefined);
    assert.match(payload.systemInstruction.parts[0].text, /Live search is disabled/);
    return Response.json({ error: { message: "public users should not see these provider details" } }, { status: 429 });
  });
  await assert.rejects(new DeepDiveGenerator("local-test-key").generateDeepDive(snapshot), { message: deepDiveMessages.quota });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(describeDeepDiveError("Gemini API Error: 429 - old raw response"), deepDiveMessages.quota);
});
