const test = require("node:test");
const assert = require("node:assert/strict");
const { buildCatalog, overlayCachedCatalog, main } = require("./sync-ipo-catalog");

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

test("keeps the saved catalog when the archive refuses the request", async (t) => {
  const warning = t.mock.method(console, "warn", () => {});
  const getDatabase = () => ({
    doc(path) {
      return { path, get: async () => ({ get: () => undefined }) };
    },
    runTransaction: async work => work({
      get: async ref => {
        assert.equal(ref.path, "market_ipos_meta/ipo-catalog-2026");
        return { get: key => key === "rows" ? [row] : undefined };
      },
      set: () => assert.fail("No fresh market rows; cached catalog should not be changed"),
    }),
  });

  await main({ dryRun: false, fetchArchive: async () => new Response(null, { status: 403 }), getDatabase });

  assert.equal(warning.mock.callCount(), 1);
  assert.match(warning.mock.calls[0].arguments[0], /Keeping 1 saved IPOs/);
});

test("reports archive access failure when a saved catalog is unavailable", async () => {
  const getDatabase = () => ({
    doc: () => ({ get: async () => ({ get: () => undefined }) }),
    runTransaction: async work => work({ get: async () => ({ get: () => undefined }) }),
  });
  await assert.rejects(
    main({ dryRun: false, fetchArchive: async () => new Response(null, { status: 403 }), getDatabase }),
    /archive returned HTTP 403; no saved IPO catalog/,
  );
});

test("when blocked, overlay keeps archive IDs and listing gains, removes unavailable GMP, and retains real zero", () => {
  const previous = [
    { id: "archive-a", name: "Example Ltd", marketIpoId: "market-a", gmp: 55, listingGainPercent: 10 },
    { id: "archive-b", name: "Other IPO", gmp: 8, listingGainPercent: -7 },
    { id: "archive-c", name: "Not current", gmp: 2, listingGainPercent: 2 },
  ];
  const result = overlayCachedCatalog(previous, [
    { id: "market-a", name: "Example IPO", gmp: "N/A" },
    { id: "market-b", name: "Other IPO", gmp: "₹0" },
  ]);
  assert.deepEqual(result, [
    { ...previous[0], gmp: null },
    { ...previous[1], gmp: 0, marketIpoId: "market-b" },
    { ...previous[2], gmp: null },
  ]);
});

test("dry run uses a configured HTTPS archive without touching Firestore", async () => {
  await main({
    source: "https://example.org/ipos.json",
    dryRun: true,
    fetchArchive: async url => {
      assert.equal(url, "https://example.org/ipos.json");
      return Response.json({ ipos: [row] });
    },
    getDatabase: () => assert.fail("dry run must not connect to Firestore"),
  });
  await assert.rejects(main({ source: "http://example.org/ipos.json", dryRun: true }), /HTTPS/);
});
