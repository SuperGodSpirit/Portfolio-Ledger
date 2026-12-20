import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInputSnapshot, buildOutlookPrompt, isValid, normalizeOutlookPayload, outlookTrigger,
  parseGmp, PROMPT_VERSION, MODEL_VERSION, OutlookGenerator,
} from "../lib/outlookGenerator";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { calculateAccuracyScore } = require("./score-outlooks.js");

const ipo = { name: "Test IPO", priceBand: "₹100", gmp: "N/A", subscription: 2.5, peRatio: 15, ronw: 12, revenueGrowth: 10, profitGrowth: 8 };
const input = buildInputSnapshot(ipo);
const noGmp = {
  bearCase: { min: -10, max: -2, probability: 20 },
  baseCase: { min: 2, max: 10, probability: 50 },
  bullCase: { min: 12, max: 20, probability: 30 },
  gmpCase: null,
  confidenceScore: 70,
  rationale: "Conditional scenarios from supplied fundamentals and demand.",
};

test("unavailable GMP is distinct from zero, signed rupees are preserved", () => {
  for (const missing of [undefined, null, "", "N/A", "--", "10% premium", Infinity]) assert.equal(parseGmp(missing), null);
  assert.equal(parseGmp("₹0"), 0);
  assert.equal(parseGmp("₹−25.50"), -25.5);
  assert.equal(parseGmp("₹1,250"), 1250);
  assert.equal(input.gmp, null);
  assert.match(buildOutlookPrompt(ipo), /GMP: Unavailable/);
  assert.match(buildOutlookPrompt(ipo), /Total subscription: 2.5x/);
  assert.match(buildOutlookPrompt({ ...ipo, gmp: "₹0" }), /GMP: ₹0/);
});

test("three scenarios validate without GMP; compatibility field has zero probability", () => {
  const payload = normalizeOutlookPayload(noGmp, input);
  assert.deepEqual(payload.gmpCase, { min: 0, max: 0, probability: 0 });
  assert.match(payload.rationale, /GMP is unavailable/);
  assert.equal(isValid(payload, input), true);
  assert.equal(isValid({ ...payload, gmpCase: { min: 10, max: 15, probability: 10 } }, input), false);
  assert.equal(isValid({ ...payload, bullCase: { ...payload.bullCase, probability: 5 } }, input), false);
  assert.equal(isValid({ ...payload, bearCase: null }, input), false);
  assert.equal(isValid({ ...payload, confidenceScore: NaN }, input), false);
  assert.equal(isValid({ ...payload, confidenceScore: 95 }, buildInputSnapshot({ name: "Incomplete IPO" })), false);
});

test("published zero GMP still requires its own valid scenario", () => {
  const known = buildInputSnapshot({ ...ipo, gmp: "₹0" });
  const payload = {
    ...noGmp,
    baseCase: { ...noGmp.baseCase, probability: 30 },
    gmpCase: { min: -2, max: 2, probability: 20 },
  };
  assert.equal(normalizeOutlookPayload(payload, known), payload);
  assert.equal(isValid(payload, known), true);
  assert.equal(isValid(noGmp, known), false);
});

test("outlook triggers distinguish source loss from GMP movement and refresh on subscription/fundamentals", () => {
  const existing = { status: "completed", promptVersion: PROMPT_VERSION, inputSnapshot: input, triggerStatus: {} };
  assert.equal(outlookTrigger(existing, input, false, false), null);
  assert.equal(outlookTrigger(existing, { ...input, gmp: 0 }, false, false), "GMP availability changed");
  assert.equal(outlookTrigger({ ...existing, inputSnapshot: { ...input, gmp: 40 } }, input, false, false), "GMP availability changed");
  assert.equal(outlookTrigger(existing, { ...input, subscription: 5 }, false, false), "Subscription changed");
  assert.equal(outlookTrigger(existing, { ...input, peRatio: 18 }, false, false), "Financial inputs changed");
  assert.equal(outlookTrigger(existing, input, true, false), "T-1 Open Date");
  assert.equal(outlookTrigger(existing, input, false, true), "Close Date");
  assert.equal(outlookTrigger({ ...existing, promptVersion: "ipo-outlook-v2" }, input, false, false), "Analysis model updated");
});

test("accuracy uses base scenario instead of a missing GMP placeholder", () => {
  const generated = normalizeOutlookPayload(noGmp, input);
  const result = calculateAccuracyScore(6, { ...generated, gmpAtGeneration: null, inputSnapshot: input });
  assert.equal(result, 90);
});

test("generator requests a non-deprecated model and handles a mocked three-case response", async t => {
  const http = t.mock.method(globalThis, "fetch", async (_url, init) => {
    const data = JSON.parse(String(init?.body));
    assert.equal(data.model, MODEL_VERSION);
    assert.equal(data.model, "gemini-3.5-flash-lite");
    assert.equal(data.temperature, undefined);
    assert.match(data.messages[1].content, /GMP: Unavailable/);
    return Response.json({ choices: [{ message: { content: JSON.stringify(noGmp) } }] });
  });
  const generator = new OutlookGenerator("test-key-not-real");
  const payload = await generator.generateOutlookPayload(ipo);
  assert.equal(http.mock.callCount(), 1);
  assert.equal(isValid(payload, input), true);
});
