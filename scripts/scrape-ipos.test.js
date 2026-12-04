const assert = require("node:assert/strict");
const test = require("node:test");
const { parseMarketIpos, parseFinancialDetails } = require("./scrape-ipos");

function marketTable(cells) {
  return "<table><tbody><tr>" + cells.map(cell => "<td>" + cell + "</td>").join("") + "</tr></tbody></table>";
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
  assert.equal(ipo.sourceLink, "https://investorgain.com/gmp/example/");
  for (const field of ["peRatio", "ronw", "debtToEquity", "revenueGrowth", "profitGrowth"]) {
    assert.equal(Object.hasOwn(ipo, field), false);
  }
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
