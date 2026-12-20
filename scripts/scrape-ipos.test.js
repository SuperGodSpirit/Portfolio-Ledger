const assert = require("node:assert/strict");
const test = require("node:test");
const { parseMarketIpos, parseFinancialDetails, runScraper } = require("./scrape-ipos");

const oldHeaders = ["Name", "GMP", "Rating", "Sub", "Price (₹)", "IPO Size", "Lot", "Open", "Close", "BoA Dt", "Listing"];
const newHeaders = ["Name▲▼", "🔥Rating▲▼", "Sub", "Price (₹)▲▼", "IPO Size▲▼", "Lot", "Open", "Close", "BoA Dt▲▼", "Listing", "Updated-On▲▼", "Anchor▲▼"];
function marketTable(cells, headers = oldHeaders) {
  return "<table><thead><tr>" + headers.map(cell => "<th>" + cell + "</th>").join("") +
    "</tr></thead><tbody><tr>" + cells.map(cell => "<td>" + cell + "</td>").join("") + "</tr></tbody></table>";
}

const marketRow = [
  '<a href="/gmp/example/">Example IPO</a>',
  "<b>−25</b>",
  "",
  "",
  "₹1,000 – ₹1,050",
  "1,234.50 Cr",
  "10",
  "30 Dec",
  "3 Jan",
  "",
  "7 Jan",
];

test("parses comma-separated prices and negative GMP for an IPO spanning New Year", () => {
  const { ipos: [ipo], skipped } = parseMarketIpos(marketTable(marketRow), "2027-01-02");
  assert.equal(skipped, 0);
  assert.equal(ipo.openDateIso, "2026-12-30");
  assert.equal(ipo.closeDateIso, "2027-01-03");
  assert.equal(ipo.status, "active");
  assert.equal(ipo.minInvestment, "₹10,500");
  assert.equal(ipo.issueSize, 1234.5);
  assert.equal(ipo.gmp, "₹-25");
  assert.equal(ipo.sourceLink, "https://www.investorgain.com/gmp/example/");
  for (const field of ["peRatio", "ronw", "debtToEquity", "revenueGrowth", "profitGrowth"]) {
    assert.equal(Object.hasOwn(ipo, field), false);
  }
});

const newRow = [
  '<a href="/ipo/example/">Example IPO</a> <span>SME</span>', "🔥🔥", "2.42x", "136", "₹134.64 Cr",
  "110", "22-Dec", "24-Dec", "28-Dec", "30-Dec", "19-Dec 12:02", "✅",
];

test("parses the current 12-column layout without GMP; timestamp is not a listing date", () => {
  const { ipos: [ipo], skipped } = parseMarketIpos(marketTable(newRow, newHeaders), "2026-12-20");
  assert.equal(skipped, 0);
  assert.equal(ipo.id, "example-ipo-sme");
  assert.equal(ipo.name, "Example IPO (SME)");
  assert.equal(ipo.gmp, "N/A");
  assert.equal(ipo.subscription, 2.42);
  assert.equal(ipo.priceBand, "136");
  assert.equal(ipo.issueSize, 134.64);
  assert.equal(ipo.lotSize, "110");
  assert.equal(ipo.openDateIso, "2026-12-22");
  assert.equal(ipo.closeDateIso, "2026-12-24");
  assert.equal(ipo.listingDate, "30-Dec");
  assert.equal(ipo.minInvestment, "₹14,960");
  assert.equal(ipo.status, "upcoming");
});

test("uses named columns in shuffled order and ignores unrelated tables", () => {
  const order = [9, 5, 10, 0, 8, 7, 3, 4, 2, 6, 1, 11];
  const html = marketTable(["<a href='/other/'>Fake</a>", "1"], ["Name", "Other"]) +
    marketTable(order.map(i => newRow[i]), order.map(i => newHeaders[i]));
  const { ipos } = parseMarketIpos(html, "2026-12-20");
  assert.equal(ipos.length, 1);
  assert.equal(ipos[0].priceBand, "136");
  assert.equal(ipos[0].listingDate, "30-Dec");
});

test("distinguishes explicitly published zero GMP from missing GMP and zero price", () => {
  const zero = marketRow.map((cell, i) => i === 1 ? "<b>0</b>" : cell);
  assert.equal(parseMarketIpos(marketTable(zero), "2027-01-02").ipos[0].gmp, "₹0");
  const unknown = newRow.map((cell, i) => i === 2 ? "-" : i === 3 ? "0" : cell);
  const ipo = parseMarketIpos(marketTable(unknown, newHeaders), "2026-12-20").ipos[0];
  assert.equal(ipo.gmp, "N/A");
  assert.equal(ipo.subscription, null);
  assert.equal(ipo.priceBand, "N/A");
  assert.equal(ipo.minInvestment, null);
});

test("rejects unknown or ambiguous required headers rather than guessing indexes", () => {
  for (const headers of [newHeaders.map((value, i) => i === 9 ? "Unknown" : value),
    newHeaders.map((value, i) => i === 8 ? "Listing" : value)]) {
    assert.throws(() => parseMarketIpos(marketTable(newRow, headers), "2026-12-20"), /Matched tables: 0/);
  }
});

test("dry run skips financial enrichment and never initializes or writes Firestore", async () => {
  await runScraper({
    dryRun: true,
    scrape: async options => {
      assert.deepEqual(options, { enrich: false });
      return [{ id: "test", gmp: "N/A" }];
    },
    getDatabase: () => assert.fail("read-only mode must not initialize Firestore"),
    write: () => assert.fail("read-only mode must not write Firestore"),
  });
});

test("production writes only parsed results and refuses an empty scrape", async () => {
  const db = {};
  const ipos = [{ id: "test", gmp: "N/A" }];
  let written = false;
  await runScraper({ dryRun: false, scrape: async options => {
    assert.deepEqual(options, { enrich: true });
    return ipos;
  }, getDatabase: () => db, write: async (database, rows) => {
    assert.equal(database, db);
    assert.equal(rows, ipos);
    written = true;
  } });
  assert.equal(written, true);
  await assert.rejects(runScraper({
    dryRun: false, scrape: async () => [],
    getDatabase: () => assert.fail("empty scrape must not initialize Firestore"),
  }), /No valid IPO rows/);
});

test("rejects missing columns, impossible dates, reversed dates and empty pages", () => {
  const shortRow = marketRow.slice(0, -1);
  const invalid = marketRow.map((cell, i) => i === 7 ? "30 Feb 2027" : cell);
  const reversed = marketRow.map((cell, i) => i === 7 ? "4 Jan 2027" : cell);
  for (const html of [marketTable(shortRow), marketTable(invalid), marketTable(reversed), "<main>Unavailable</main>"]) {
    assert.throws(() => parseMarketIpos(html, "2027-01-02"), /no valid IPO rows/);
  }
});

test("uses comparable fiscal years in chronological order and keeps absent fields out", () => {
  const html = [
    "<table>",
    "<tr><th>Period ended</th><th>31 Mar 2024</th><th>31 Mar 2025</th><th>30 Jun 2025</th></tr>",
    "<tr><td>Revenue</td><td>100</td><td>120</td><td>50</td></tr>",
    "<tr><td>Profit After Tax</td><td>-10</td><td>5</td><td>6</td></tr>",
    "</table>",
    "<table><tr><td>Debt / Equity</td><td>0.5x</td></tr><tr><td>P/E</td><td>–</td></tr></table>",
  ].join("");
  assert.deepEqual(parseFinancialDetails(html), { revenueGrowth: 20, profitGrowth: 150, debtToEquity: 0.5 });
  assert.deepEqual(parseFinancialDetails("<table><tr><td>Revenue</td><td>100</td><td>120</td></tr></table>"), {});
});
