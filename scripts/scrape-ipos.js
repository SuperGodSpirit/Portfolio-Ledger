const path = require("node:path");
const cheerio = require("cheerio");
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const sourceUrl = "https://investorgain.com/report/live-ipo-gmp/331/";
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

function parseMarketIpos(html, today = dateFormatter.format(new Date())) {
  const $ = cheerio.load(html);
  const ipos = new Map();
  let skipped = 0;

  $("table tbody tr").each((_, row) => {
    const cells = $(row).children("td");
    const nameAnchor = cells.eq(0).find("a").first();
    const name = nameAnchor.text().trim();
    if (!name) return;
    if (cells.length < 11) {
      skipped++;
      return;
    }

    const text = index => cells.eq(index).text().trim();
    const dateText = index => text(index).replace(/\s*GMP.*$/i, "").trim();
    const openDate = dateText(7);
    const closeDate = dateText(8);
    const listingDate = dateText(10);
    const openDateIso = parseDate(openDate, today);
    const closeDateIso = parseDate(closeDate, today);

    if ((!openDateIso && !missingValue.test(openDate)) ||
        (!closeDateIso && !missingValue.test(closeDate)) ||
        (openDateIso && closeDateIso && closeDateIso < openDateIso) ||
        (!missingValue.test(listingDate) && !parseDate(listingDate, today))) {
      skipped++;
      return;
    }

    const idBase = name.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
    if (!/[a-z0-9]/.test(idBase)) {
      skipped++;
      return;
    }

    const isSme = text(0).toLowerCase().includes("sme");
    const id = idBase + (isSme ? "-sme" : "");
    if (ipos.has(id)) {
      skipped++;
      return;
    }
    const priceBand = text(4);
    const lotSize = text(6);
    const gmp = parseNumber(cells.eq(1).find("b").first().text().trim() || text(1));
    const issueSize = parseNumber(text(5));
    const sourceLink = getIssuerLink(nameAnchor.attr("href"));
    const minInvestment = getMinimumInvestment(priceBand, lotSize);
    const status = closeDateIso && closeDateIso < today ? "closed"
      : openDateIso && closeDateIso && openDateIso <= today ? "active" : "upcoming";

    // Omit missing optional fields so Firestore merge writes preserve previous values.
    ipos.set(id, {
      id,
      name: isSme ? name + " (SME)" : name,
      status,
      openDate,
      closeDate,
      openDateIso,
      closeDateIso,
      listingDate,
      gmp: gmp === null ? "N/A" : "₹" + gmp,
      ...(sourceLink && { sourceLink }),
      priceBand: priceBand || "N/A",
      lotSize: lotSize || null,
      ...(minInvestment !== undefined && { minInvestment }),
      ...(issueSize !== null && { issueSize }),
    });
  });

  if (ipos.size === 0) throw new Error("InvestorGain returned no valid IPO rows. Check upstream availability and table layout.");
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

async function scrapeInvestorGain() {
  const puppeteer = require("puppeteer");
  console.log("Fetching InvestorGain GMP data...");
  const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
  let result;
  try {
    const page = await browser.newPage();
    await page.setUserAgent("Mozilla/5.0");
    const response = await page.goto(sourceUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    if (!response?.ok()) throw new Error("InvestorGain market page returned HTTP " + (response?.status() ?? "unknown"));
    await page.waitForFunction(() => [...document.querySelectorAll("table tbody tr")].some(
      row => row.querySelectorAll("td").length >= 11 && row.querySelector("td a")
    ), { timeout: 15000 });
    result = parseMarketIpos(await page.content());
  } finally {
    await browser.close();
  }

  console.log("Parsed " + result.ipos.length + " IPOs from InvestorGain. Skipped " + result.skipped + " incomplete or duplicate rows.");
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
  // Firestore batches support up to 500 writes, including the metadata write.
  const batchSize = 499;
  for (let start = 0; start < ipos.length; start += batchSize) {
    const batch = db.batch();
    const collection = db.collection("market_ipos");
    for (const ipo of ipos.slice(start, start + batchSize)) {
      batch.set(collection.doc(ipo.id), { ...ipo, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
    if (start + batchSize >= ipos.length) {
      batch.set(db.collection("market_ipos_meta").doc("metadata"), {
        lastFetchedAt: new Date().toISOString(),
        status: "success",
      });
    }
    await batch.commit();
  }
}

if (require.main === module) {
  (async () => {
    const db = initializeFirestore();
    await updateFirestore(db, await scrapeInvestorGain());
    console.log("Successfully updated Firestore with IPO data.");
  })().catch(error => {
    console.error("Fatal error in scraper:", error);
    process.exitCode = 1;
  });
}

module.exports = { parseMarketIpos, parseFinancialDetails };
