const test = require("node:test");
const assert = require("node:assert/strict");
const { buildCatalog } = require("./sync-ipo-catalog");

const row = {
  name: "Test Industries Limited", slug: "test-industries", open_date: "2025-12-30",
  close_date: "2026-01-02", allotment_date: "2026-01-05", listing_date: "2026-01-08",
  price_band_min_inr: 95, price_band_max_inr: 100, lot_size_shares: 40,
  listing_gain_percent: 0,
};

test("keeps issues spanning January, preserves zeroes, and carries through a unique market reference", () => {
  const [result] = buildCatalog({ ipos: [row] }, [
    { id: "market-test", name: "Test Industries Ltd IPO", gmp: "₹0" },
  ], "2026-12-04");
  assert.deepEqual(result, {
    id: "test-industries", name: "Test Industries Limited", closeDate: "2026-01-02",
    allotmentDate: "2026-01-05", listingDate: "2026-01-08", priceMin: 95, priceMax: 100,
    lotSize: 40, listingGainPercent: 0, gmp: 0, marketIpoId: "market-test",
  });
});

test("excludes out-of-range issues and omits unknown or ambiguous market data", () => {
  const result = buildCatalog({ ipos: [
    { ...row, slug: "old", close_date: "2025-12-31" },
    { ...row, slug: "future", open_date: "2026-12-09", close_date: "2026-12-12" },
    { ...row, listing_date: "2026-12-30", price_band_max_inr: null, lot_size_shares: 0 },
  ] }, [
    { id: "first", name: row.name, gmp: "₹10" },
    { id: "second", name: row.name, gmp: "₹500" },
  ], "2026-12-04");
  assert.equal(result.length, 1);
  assert.equal(result[0].lotSize, null);
  assert.equal(result[0].priceMax, null);
  assert.equal(result[0].listingGainPercent, null);
  assert.equal(result[0].gmp, null);
  assert.equal(result[0].marketIpoId, undefined);
});

test("keeps archive IDs containing punctuation", () => {
  const id = "test-&-co.-(india)";
  assert.equal(buildCatalog({ ipos: [{ ...row, slug: id }] }, [], "2026-12-04")[0].id, id);
});
