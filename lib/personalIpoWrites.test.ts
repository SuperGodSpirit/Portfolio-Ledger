import assert from "node:assert/strict";
import test from "node:test";
import {
  parsePersonalIpoWrite,
  preparePersonalApplication,
  preparePersonalResults,
  readPersonalApplication,
} from "./personalIpoWrites";
import type { PersonalIpoRecord, PersonalIpoResultInput } from "../src/types/personal-ipo";

const application = {
  ipoName: "Canopy Technologies", category: "retail", lotSize: 50, pricePerShare: 275,
  applications: [
    { id: "first", label: "My Demat", appliedLots: 1 },
    { id: "second", label: "Joint Demat", appliedLots: 1 },
  ],
};

test("accepts a viewer ID only when creating an application", () => {
  assert.deepEqual(
    parsePersonalIpoWrite({ operation: "create", id: "record", viewerId: "active-viewer", application }),
    { operation: "create", id: "record", viewerId: "active-viewer", application },
  );
  assert.throws(() => parsePersonalIpoWrite({
    operation: "application", id: "record", viewerId: "another-viewer", version: null, application,
  }), /unsupported fields/);
  assert.throws(() => parsePersonalIpoWrite({
    operation: "create", id: "record", viewerId: "users/active-viewer", application,
  }), /Invalid.*ID/);
});

test("deletion requires a record version and derives the account from the saved record", () => {
  const deletion = { operation: "delete", id: "record", version: { seconds: 10, nanoseconds: 1 } };
  assert.deepEqual(parsePersonalIpoWrite(deletion), deletion);
  assert.deepEqual(parsePersonalIpoWrite({ ...deletion, version: null }), { ...deletion, version: null });
  assert.throws(() => parsePersonalIpoWrite({ operation: "delete", id: "record" }), /Invalid/);
  assert.throws(() => parsePersonalIpoWrite({ ...deletion, viewerId: "another-account" }), /unsupported fields/);
});
const previous: PersonalIpoRecord = {
  ...preparePersonalApplication(readPersonalApplication(application)),
  id: "canopy", userId: "applicant", userName: "Applicant", createdAt: null, updatedAt: null,
};
const results: PersonalIpoResultInput = {
  allotments: [
    { id: "first", result: "allotted", allottedLots: 1 },
    { id: "second", result: "allotted", allottedLots: 1 },
  ],
  sales: [
    { id: "sale-one", dematId: "first", shares: 20, pricePerShare: 300, charges: 26.4, date: "2026-12-04" },
    { id: "sale-two", dematId: "first", shares: 30, pricePerShare: 310, charges: 0, date: "2026-12-05" },
  ],
};

test("the server calculates partial sale totals to the paise from the recorded issue price", () => {
  const saved = preparePersonalResults(results, previous);
  assert.equal(saved.totalBlockedAmount, 27_500);
  assert.equal(saved.totalProceeds, 15_300);
  assert.equal(saved.totalSaleCharges, 26.4);
  assert.equal(saved.netSaleProceeds, 15_273.6);
  assert.equal(saved.netProfit, 1_523.6);
  assert.equal(saved.status, "allotted");
});

test("rejects client totals and cost basis in a results save", () => {
  assert.throws(() => parsePersonalIpoWrite({
    operation: "results", id: "canopy", version: null, results, netProfit: 10_000,
  }), /unsupported fields/);
  assert.throws(() => preparePersonalResults({ ...results, pricePerShare: 1 }, previous), /unsupported fields/);
  assert.throws(() => readPersonalApplication({ ...application, totalBlockedAmount: 1 }), /unsupported fields/);
});

test("rejects invalid sale rows, excess allotments and shares oversold in one account", () => {
  const [first, second] = results.sales;
  for (const [sale, error] of [
    [{ ...first, charges: -1 }, /fees and charges/],
    [{ ...first, charges: 0.001 }, /fees and charges/],
    [{ ...first, shares: 1.5 }, /shares sold/],
    [{ ...first, shares: 21 }, /exceed the allotment/],
    [{ ...first, pricePerShare: 0 }, /sale price/],
    [{ ...first, pricePerShare: Number.POSITIVE_INFINITY }, /sale price/],
    [{ ...first, pricePerShare: 9_000_000_000_000 }, /too large/],
    [{ ...first, dematId: "unknown" }, /exceed the allotment/],
    [{ ...first, date: "2026-02-30" }, /sale date/],
    [{ ...first, id: "legacy-made-up", date: "" }, /sale date/],
    [{ ...first, id: second.id }, /Duplicate sale IDs/],
  ] as const) {
    assert.throws(() => preparePersonalResults({ ...results, sales: [sale, second] }, previous), error);
  }
  assert.throws(() => preparePersonalResults({
    ...results, allotments: [{ ...results.allotments[0], allottedLots: 2 }, results.allotments[1]],
  }, previous), /fit the application/);
});

test("editing an existing application preserves fees and revalidates the recorded sales", () => {
  const saved = { ...previous, ...preparePersonalResults(results, previous) };
  const edited = readPersonalApplication({ ...application, ipoName: "Canopy Tech", pricePerShare: 280 }, saved);
  const updated = preparePersonalApplication(edited, saved);
  assert.deepEqual(updated.sales, results.sales);
  assert.equal(updated.totalSaleCharges, 26.4);
  assert.equal(updated.netProfit, 1_273.6);
  assert.throws(() => preparePersonalApplication({ ...edited, lotSize: 49 }, saved), /exceed the allotment/);
  assert.throws(() => preparePersonalApplication({ ...edited, applications: edited.applications.slice(1) }, saved), /cannot be removed/);
});

test("sales can occur on or after the allotment date, and edits cannot move allotment past a recorded sale", () => {
  const dated = { ...previous, allotmentDate: "2026-12-04" };
  const saved = { ...dated, ...preparePersonalResults(results, dated) };
  assert.equal(saved.netProfit, 1_523.6);
  const [first, second] = results.sales;
  assert.throws(() => preparePersonalResults({
    ...results, sales: [{ ...first, date: "2026-12-03" }, second],
  }, dated), /on or after the allotment date/);
  const edited = readPersonalApplication({ ...application, allotmentDate: "2026-12-05" }, saved);
  assert.throws(() => preparePersonalApplication(edited, saved), /on or after the allotment date/);
});

test("supports historical sales with no sale date and an unchanged fractional price", () => {
  const legacy = {
    ...previous, status: "closed" as const, sales: undefined, sellingPricePerShare: 300.001,
    applications: [{ ...previous.applications[0], result: undefined, isAllotted: true, allottedLots: 1 }, previous.applications[1]],
  };
  const sale = { id: "legacy-first", dematId: "first", date: "", shares: 50, charges: 0, pricePerShare: 300.001 };
  const saved = preparePersonalResults({ ...results, sales: [sale] }, legacy);
  assert.equal(saved.totalProceeds, 15_000.05);
  assert.throws(() => preparePersonalResults({ ...results, sales: [{ ...sale, dematId: "second" }] }, legacy), /sale date/);
});
