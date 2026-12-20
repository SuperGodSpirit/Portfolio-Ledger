const defaultSource = "https://theipolist.in/data/ipos.json";
const { createHash } = require("node:crypto");
const catalogDocument = "market_ipos_meta/ipo-catalog-2026";
const startDate = "2026-01-01";
const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

const date = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value) ? value : null;
};
const number = (value) => Number.isFinite(value) ? value : null;
const positive = (value) => Number.isFinite(value) && value > 0 ? value : null;
const nameKey = (value) => typeof value === "string"
  ? value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/(?:\s+(?:ipo|limited|ltd|sme))+$/, "")
  : "";

function marketGmp(market) {
  const raw = typeof market?.gmp === "string" ? market.gmp.replace(/[₹,\s]/g, "").replace(/\u2212/g, "-") : market?.gmp;
  return typeof raw === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(raw) ? number(Number(raw)) : number(raw);
}

function marketIndex(marketRows) {
  const result = new Map();
  for (const market of marketRows) {
    const key = nameKey(market.name);
    if (key) result.set(key, result.has(key) ? null : market);
  }
  return result;
}

function overlayCachedCatalog(rows, marketRows) {
  // Do not replace archive identifiers, dates or listing gains with partial market data.
  const byName = marketIndex(marketRows);
  const byId = new Map(marketRows.map(market => [market.id, market]));
  const names = new Map();
  for (const row of rows) {
    const key = nameKey(row.name);
    names.set(key, (names.get(key) ?? 0) + 1);
  }
  return rows.map(row => {
    const key = nameKey(row.name);
    const market = byId.get(row.marketIpoId) ?? (names.get(key) === 1 ? byName.get(key) : null);
    // Unmatched or no-longer-published GMP is not a current quote.
    return { ...row, gmp: marketGmp(market), ...(market?.id && { marketIpoId: market.id }) };
  });
}

function buildCatalog(feed, marketRows, today) {
  if (!Array.isArray(feed?.ipos)) throw new Error("IPO archive response is missing its issue list.");
  const marketByName = marketIndex(marketRows);
  const archiveNames = new Map();
  for (const row of feed.ipos) {
    const key = nameKey(row.name);
    archiveNames.set(key, (archiveNames.get(key) ?? 0) + 1);
  }
  const records = new Map();
  for (const row of feed.ipos) {
    const name = typeof row.name === "string" ? row.name.trim() : "";
    const id = typeof row.slug === "string" ? row.slug.trim() : "";
    if (!name || !id) continue;
    const openDate = date(row.open_date);
    const closeDate = date(row.close_date);
    const listingDate = date(row.listing_date);
    const firstDate = openDate ?? closeDate ?? listingDate;
    if (!firstDate || firstDate > today || (closeDate ?? firstDate) < startDate) continue;
    const key = nameKey(name);
    const market = archiveNames.get(key) === 1 ? marketByName.get(key) : null;
    const gmp = marketGmp(market);
    records.set(id, {
      id, name, closeDate, listingDate, allotmentDate: date(row.allotment_date),
      priceMin: positive(row.price_band_min_inr), priceMax: positive(row.price_band_max_inr),
      lotSize: Number.isSafeInteger(row.lot_size_shares) ? positive(row.lot_size_shares) : null,
      listingGainPercent: listingDate && listingDate <= today ? number(row.listing_gain_percent) : null,
      gmp,
      ...(market?.id && { marketIpoId: market.id }),
    });
  }
  return [...records.values()].sort((a, b) => (b.closeDate ?? "").localeCompare(a.closeDate ?? "") || a.name.localeCompare(b.name));
}

function catalogDatabase() {
  const { initializeApp, cert } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const { FIRESTORE_EMULATOR_HOST, GCLOUD_PROJECT, FIREBASE_SERVICE_ACCOUNT, FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
  if (FIRESTORE_EMULATOR_HOST) {
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(FIRESTORE_EMULATOR_HOST) || !GCLOUD_PROJECT?.startsWith("demo-")) {
      throw new Error("Catalog emulator imports require a loopback host and a demo project.");
    }
    return getFirestore(initializeApp({ projectId: GCLOUD_PROJECT }));
  }
  const credentials = FIREBASE_SERVICE_ACCOUNT ? JSON.parse(FIREBASE_SERVICE_ACCOUNT) : {
    projectId: FIREBASE_PROJECT_ID,
    clientEmail: FIREBASE_CLIENT_EMAIL,
    privateKey: FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  };
  return getFirestore(initializeApp({ credential: cert(credentials) }));
}

async function getMarketRows(db) {
  const metadata = await db.doc("market_ipos_meta/metadata").get();
  const fetchedAt = metadata.get("lastFetchedAt");
  if (!fetchedAt) return [];
  const snapshot = await db.collection("market_ipos").select("name", "gmp", "sourceFetchedAt").get();
  return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
    .filter(row => row.sourceFetchedAt === fetchedAt);
}

async function keepSavedCatalog(db, reason) {
  const ref = db.doc(catalogDocument);
  const marketRows = await getMarketRows(db);
  await db.runTransaction(async transaction => {
    const previous = await transaction.get(ref);
    const rows = previous.get("rows");
    if (!Array.isArray(rows) || !rows.length) throw new Error(reason + "; no saved IPO catalog is available.");
    if (marketRows.length) {
      const updated = overlayCachedCatalog(rows, marketRows);
      const serialized = JSON.stringify(updated);
      if (Buffer.byteLength(serialized) > 750_000) throw new Error("Cached IPO catalog is too large.");
      const contentHash = createHash("sha256").update(serialized).digest("hex");
      if (contentHash !== previous.get("contentHash")) {
        transaction.set(ref, { rows: updated, contentHash, marketOverlayAt: new Date() }, { merge: true });
      }
    }
    console.warn(`::warning title=IPO archive unavailable::${reason}. Keeping ${rows.length} saved IPOs; archive dates and listing gains are unchanged.`);
  });
}

async function main({
  dryRun = process.argv.includes("--dry-run"),
  fetchArchive = fetch,
  getDatabase = catalogDatabase,
  source = process.env.IPO_ARCHIVE_URL || defaultSource,
} = {}) {
  const url = new URL(source);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("IPO_ARCHIVE_URL must be an authorized HTTPS feed without credentials in the URL.");
  let response;
  try {
    response = await fetchArchive(url.href, { signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    if (dryRun) throw error;
    await keepSavedCatalog(getDatabase(), "The archive request failed");
    return;
  }
  if (!dryRun && (response.status === 403 || response.status === 429 || response.status >= 500)) {
    await keepSavedCatalog(getDatabase(), "The archive returned HTTP " + response.status);
    return;
  }
  if (!response.ok) throw new Error(`IPO archive returned HTTP ${response.status}.`);
  const feed = await response.json();
  let db;
  let marketRows = [];
  if (!dryRun) {
    db = getDatabase();
    marketRows = await getMarketRows(db);
  }
  const rows = buildCatalog(feed, marketRows, indiaDate.format(new Date()));
  const serialized = JSON.stringify(rows);
  const bytes = Buffer.byteLength(serialized);
  if (!rows.length || bytes > 750_000) throw new Error("The IPO catalog is empty or too large for a single Firestore document.");
  if (db) {
    const ref = db.doc(catalogDocument);
    const contentHash = createHash("sha256").update(serialized).digest("hex");
    await db.runTransaction(async (transaction) => {
      const previous = await transaction.get(ref);
      if (rows.length < (previous.get("rows")?.length ?? 0) * 0.9) throw new Error("The archive lost more than 10% of its recent issues.");
      if (previous.get("contentHash") !== contentHash) {
        transaction.set(ref, { rows, contentHash, updatedAt: new Date() });
      }
    });
  }
  console.log(`${dryRun ? "Validated" : "Synced"} ${rows.length} IPOs (${bytes} bytes); ${rows.filter(x => x.listingGainPercent !== null).length} with listing gain, ${rows.filter(x => x.gmp !== null).length} with GMP.`);
}

if (require.main === module) main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { buildCatalog, overlayCachedCatalog, main };
