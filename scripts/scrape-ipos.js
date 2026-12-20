const path = require("node:path");
const cheerio = require("cheerio");
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const sourceUrl = "https://www.investorgain.com/report/ipo-live/331/";
const dateFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const missingValue = /^(?:[-–—]+|n\/?a|tba|tbd|to be announced)?$/i;

function initializeFirestore() {
  require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
  if (getApps().length === 0) {
    const { FIREBASE_SERVICE_ACCOUNT, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
    const serviceAccount = FIREBASE_SERVICE_ACCOUNT
      ? JSON.parse(FIREBASE_SERVICE_ACCOUNT)
      : {
          projectId: FIREBASE_PROJECT_ID,
          clientEmail: FIREBASE_CLIENT_EMAIL,
          privateKey: FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
        };
    initializeApp({ credential: cert(serviceAccount) });
  }
  return getFirestore();
}

function parseNumber(value) {
  const match = value.replace(/[,\u00a0]/g, "").replace(/\u2212/g, "-").match(/^[₹\s]*([+-]?\d+(?:\.\d+)?)(?:\s*(?:%|x|times|cr\.?|crores?|lakhs?|shares?))?$/i);
  return match ? Number(match[1]) : null;
}

function getMinimumInvestment(priceBand, lotSize) {
  const shares = parseNumber(lotSize);
  const prices = priceBand.replace(/,/g, "").match(/^\s*₹?\s*(\d+(?:\.\d+)?)(?:\s*(?:to|[-–—])\s*₹?\s*(\d+(?:\.\d+)?))?\s*$/i);
  const upperPrice = prices ? Number(prices[2] || prices[1]) : 0;
  return upperPrice > 0 && Number.isInteger(shares) && shares > 0
    ? "₹" + (upperPrice * shares).toLocaleString("en-IN")
    : undefined;
}

function parseDate(value, today) {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const named = value.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s/-]+([a-z]{3,9})(?:[\s,/-]+(\d{2}|\d{4}))?$/i);
  const numeric = value.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/);
  if (!iso && !named && !numeric) return null;

  const day = Number(iso?.[3] || named?.[1] || numeric?.[1]);
  const month = named ? months.indexOf(named[2].slice(0, 3).toLowerCase()) + 1 : Number(iso?.[2] || numeric[2]);
  const yearText = iso?.[1] || named?.[3] || numeric?.[3];
  const referenceYear = Number(today.slice(0, 4));
  // InvestorGain sometimes omits the year. Use the valid date closest to the market date.
  const years = yearText
    ? [Number(yearText.length === 2 ? "20" + yearText : yearText)]
    : [referenceYear, referenceYear - 1, referenceYear + 1];

  let nearest = null;
  let nearestDistance = Infinity;
  for (const year of years) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) continue;
    const distance = Math.abs(date.getTime() - Date.parse(today));
    if (distance < nearestDistance) {
      nearest = date.toISOString().slice(0, 10);
      nearestDistance = distance;
    }
  }
  return nearest;
}

function getIssuerLink(href) {
  if (!href) return null;
  try {
    const url = new URL(href, sourceUrl);
    if (url.protocol === "https:" && ["investorgain.com", "www.investorgain.com"].includes(url.hostname)) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

// Use column labels, not positions: InvestorGain can remove or reorder optional columns.
const headerAliases = {
  name: /^(?:name|ipo(?: name)?|company(?: name)?)$/,
  gmp: /^(?:gmp|grey market premium)(?: (?:rs|inr))?$/,
  price: /^(?:ipo |issue )?price(?: band)?(?: (?:rs|inr))?$/,
  issueSize: /^(?:ipo |issue )?size(?: (?:rs|inr|cr|crores))*$/,
  lotSize: /^(?:lot|lot size|market lot)(?: shares)?$/,
  open: /^(?:ipo )?open(?:ing)?(?: date| dt)?$/,
  close: /^(?:ipo )?clos(?:e|ing)(?: date| dt)?$/,
  listing: /^(?:ipo )?listing(?: date| dt)?$/,
  subscription: /^(?:sub|subscription)(?: status| times| x)?$/,
};
const requiredHeaders = ["name", "price", "issueSize", "lotSize", "open", "close", "listing"];

function headerKey(value) {
  const clean = value.toLowerCase().replace(/₹/g, " rs ")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  return Object.keys(headerAliases).find(key => headerAliases[key].test(clean));
}

function parseMarketIpos(html, today = dateFormatter.format(new Date())) {
  const $ = cheerio.load(html);
  const ipos = new Map();
  let skipped = 0;
  let matchedTables = 0;
  const headersSeen = [];

  $("table").each((_, table) => {
    const rows = $(table).find("tr").toArray().filter(row => $(row).closest("table")[0] === table);
    let columns;
    let headerRow;
    let headerWidth;
    for (const row of rows) {
      const cells = $(row).children("th, td").toArray();
      if (!cells.length || cells.some(cell => Number($(cell).attr("colspan") || 1) !== 1)) continue;
      const labels = cells.map(cell => $(cell).text().trim());
      if ($(row).children("th").length) headersSeen.push(labels.join(" | ").slice(0, 350));
      const mapped = {};
      const ambiguous = new Set();
      labels.forEach((label, index) => {
        const key = headerKey(label);
        if (!key) return;
        if (Object.hasOwn(mapped, key)) ambiguous.add(key);
        mapped[key] = index;
      });
      if (requiredHeaders.every(key => Object.hasOwn(mapped, key) && !ambiguous.has(key))) {
        for (const key of ambiguous) delete mapped[key];
        columns = mapped;
        headerRow = row;
        headerWidth = cells.length;
        break;
      }
    }
    if (!columns) return;
    matchedTables++;
    for (const row of rows.slice(rows.indexOf(headerRow) + 1)) {
      const cells = $(row).children("td");
      if (cells.length !== headerWidth || cells.toArray().some(cell => Number($(cell).attr("colspan") || 1) !== 1)) {
        if (cells.length) skipped++;
        continue;
      }
      const cell = key => Object.hasOwn(columns, key) ? cells.eq(columns[key]) : $();
      const text = key => cell(key).text().trim();
      const nameAnchor = cell("name").find("a").filter((_, anchor) => Boolean($(anchor).text().trim())).first();
      const name = nameAnchor.text().trim();
      if (!name) { skipped++; continue; }

      const dateText = key => text(key).replace(/\s*GMP.*$/i, "").trim();
      const openDate = dateText("open");
      const closeDate = dateText("close");
      const listingDate = dateText("listing");
      const openDateIso = parseDate(openDate, today);
      const closeDateIso = parseDate(closeDate, today);
      if ((!openDateIso && !missingValue.test(openDate)) ||
          (!closeDateIso && !missingValue.test(closeDate)) ||
          (openDateIso && closeDateIso && closeDateIso < openDateIso) ||
          (!missingValue.test(listingDate) && !parseDate(listingDate, today))) {
        skipped++;
        continue;
      }

      const idBase = name.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
      if (!/[a-z0-9]/.test(idBase)) { skipped++; continue; }
      const isSme = text("name").toLowerCase().includes("sme");
      const id = idBase + (isSme ? "-sme" : "");
      if (ipos.has(id)) { skipped++; continue; }

      const rawPrice = text("price");
      const priceBand = missingValue.test(rawPrice) || parseNumber(rawPrice) === 0 ? "N/A" : rawPrice;
      const lotSize = text("lotSize");
      const gmp = parseNumber(cell("gmp").find("b").first().text().trim() || text("gmp"));
      const issueSize = parseNumber(text("issueSize"));
      const subscription = parseNumber(text("subscription"));
      const sourceLink = getIssuerLink(nameAnchor.attr("href"));
      const minInvestment = getMinimumInvestment(priceBand, lotSize);
      const status = closeDateIso && closeDateIso < today ? "closed"
        : openDateIso && closeDateIso && openDateIso <= today ? "active" : "upcoming";

      ipos.set(id, {
        id, name: isSme ? name + " (SME)" : name, status,
        openDate, closeDate, openDateIso, closeDateIso, listingDate,
        // Explicitly replace stale GMP when the source no longer publishes it.
        gmp: gmp === null ? "N/A" : "₹" + gmp,
        subscription: subscription !== null && subscription >= 0 ? subscription : null,
        ...(sourceLink && { sourceLink }),
        priceBand,
        lotSize: lotSize || null,
        // Do not retain a stale minimum if the issue price or lot becomes unavailable.
        minInvestment: minInvestment ?? null,
        ...(issueSize !== null && { issueSize }),
      });
    }
  });

  if (ipos.size === 0) {
    throw new Error("InvestorGain returned no valid IPO rows. Matched tables: " + matchedTables +
      "; rejected rows: " + skipped + "; headers: " + (headersSeen.slice(0, 5).join(" / ") || "(none)"));
  }
  return { ipos: [...ipos.values()], skipped };
}

function parseAnnualPeriod(label) {
  const range = label.match(/^(?:FY\s*)?(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/i);
  if (range) {
    const first = Number(range[1]);
    const second = Number(range[2].length === 2 ? range[1].slice(0, 2) + range[2] : range[2]);
    return second === first + 1 ? second : null;
  }
  const end = label.match(/^(?:period ended\s+|year ended\s+)?(?:31(?:st)?[\s/-]+mar(?:ch)?[\s/-]+|mar(?:ch)?\s+31(?:st)?[\s,]+|31[/-]0?3[/-])(\d{4})$/i);
  const fiscal = label.match(/^FY\s*(\d{4})$/i);
  return end || fiscal ? Number((end || fiscal)[1]) : null;
}

function parseFinancialDetails(html) {
  const $ = cheerio.load(html);
  const fields = {};
  const metrics = [
    [/^(?:p\/e|pe)(?: ratio)?(?:\s|$|\()/i, "peRatio"],
    [/^(?:ronw|return on net worth)(?:\s|$|\()/i, "ronw"],
    [/^debt\s*(?:\/|to|-to-)\s*equity(?:\s|$|\()/i, "debtToEquity"],
  ];

  $("table").each((_, table) => {
    const rows = $(table).find("tr").toArray().map(row =>
      $(row).children("td, th").toArray().map(cell => $(cell).text().trim())
    );
    const header = rows.find(row => row.slice(1).filter(label => parseAnnualPeriod(label) !== null).length >= 2);
    const periods = (header || []).slice(1)
      .map((label, index) => ({ year: parseAnnualPeriod(label), column: index + 1 }))
      .filter(period => period.year !== null)
      .sort((left, right) => right.year - left.year);
    const [latest, previous] = periods;
    const comparable = latest && previous && latest.year === previous.year + 1;

    for (const [label, ...values] of rows) {
      if (!label) continue;
      for (const [pattern, field] of metrics) {
        const amount = parseNumber(values[0] || "");
        if (fields[field] === undefined && pattern.test(label) && amount !== null) fields[field] = amount;
      }

      if (!comparable) continue;
      const field = /^(?:total income|(?:total )?revenue(?: from operations)?)(?:\s*\([^)]*\))?$/i.test(label)
        ? "revenueGrowth"
        : /^(?:profit after tax|profit\/loss after tax|pat)(?:\s*\([^)]*\))?$/i.test(label) ? "profitGrowth" : null;
      if (!field || fields[field] !== undefined) continue;
      const current = parseNumber(values[latest.column - 1] || "");
      const former = parseNumber(values[previous.column - 1] || "");
      if (current !== null && former !== null && former !== 0) {
        fields[field] = Number(((current - former) / Math.abs(former) * 100).toFixed(2));
      }
    }
  });
  return fields;
}

async function scrapeInvestorGain({ enrich = true } = {}) {
  const puppeteer = require("puppeteer");
  console.log("Fetching InvestorGain IPO data...");
  const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
  let result;
  try {
    const page = await browser.newPage();
    await page.setUserAgent("Mozilla/5.0");
    const response = await page.goto(sourceUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    if (!response?.ok()) throw new Error("InvestorGain market page returned HTTP " + (response?.status() ?? "unknown"));
    // Wait for a valid mapped table, not a fixed number of cells.
    const deadline = Date.now() + 15000;
    while (true) {
      try {
        result = parseMarketIpos(await page.content());
        break;
      } catch (error) {
        if (Date.now() >= deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
  } finally {
    await browser.close();
  }

  console.log("Parsed " + result.ipos.length + " IPOs from InvestorGain. Skipped " + result.skipped + " incomplete or duplicate rows.");
  if (!enrich) return result.ipos;
  let closedCount = 0;
  for (const ipo of result.ipos) {
    if (ipo.status === "closed" && ++closedCount > 10) continue;
    if (!ipo.sourceLink) continue;

    try {
      const detailsUrl = ipo.sourceLink.replace("/gmp/", "/ipo/");
      const response = await fetch(detailsUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      Object.assign(ipo, parseFinancialDetails(await response.text()));
    } catch (error) {
      console.warn("Could not enrich " + ipo.name + ": " + error.message);
    } finally {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  return result.ipos;
}

async function updateFirestore(db, ipos) {
  const fetchedAt = new Date().toISOString();
  // Firestore batches support up to 500 writes, including the metadata write.
  const batchSize = 499;
  for (let start = 0; start < ipos.length; start += batchSize) {
    const batch = db.batch();
    const collection = db.collection("market_ipos");
    for (const ipo of ipos.slice(start, start + batchSize)) {
      batch.set(collection.doc(ipo.id), { ...ipo, sourceFetchedAt: fetchedAt, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    if (start + batchSize >= ipos.length) {
      batch.set(db.collection("market_ipos_meta").doc("metadata"), {
        lastFetchedAt: fetchedAt,
        status: "success",
      });
    }
    await batch.commit();
  }
}

async function runScraper({
  dryRun = process.argv.includes("--dry-run"),
  scrape = scrapeInvestorGain,
  getDatabase = initializeFirestore,
  write = updateFirestore,
} = {}) {
  const ipos = await scrape({ enrich: !dryRun });
  if (!ipos.length) throw new Error("No valid IPO rows; refusing to update Firestore.");
  if (dryRun) {
    console.log("Read-only validation: " + ipos.length + " IPOs, " +
      ipos.filter(ipo => ipo.gmp !== "N/A").length + " with published GMP. No Firestore writes.");
    return;
  }
  await write(getDatabase(), ipos);
  console.log("Successfully updated Firestore with IPO data.");
}

if (require.main === module) {
  runScraper().catch(error => {
    console.error("Fatal error in scraper:", error);
    process.exitCode = 1;
  });
}

module.exports = { parseMarketIpos, parseFinancialDetails, scrapeInvestorGain, runScraper };
