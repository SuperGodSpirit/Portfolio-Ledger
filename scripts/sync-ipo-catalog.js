const source = "https://theipolist.in/data/ipos.json";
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
  ? value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/(?:\s+(?:ipo|limited|ltd))+$/, "")
  : "";

function buildCatalog(feed, marketRows, today) {
  if (!Array.isArray(feed?.ipos)) throw new Error("IPO archive response is missing its issue list.");
  const marketByName = new Map();
  for (const market of marketRows) {
    const key = nameKey(market.name);
    if (key) marketByName.set(key, marketByName.has(key) ? null : market);
  }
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
    const rawGmp = typeof market?.gmp === "string" ? market.gmp.replace(/[₹,\s]/g, "") : market?.gmp;
    const gmp = typeof rawGmp === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(rawGmp) ? number(Number(rawGmp)) : number(rawGmp);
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

async function main({
  dryRun = process.argv.includes("--dry-run"),
  fetchArchive = fetch,
  getDatabase = catalogDatabase,
} = {}) {
  const response = await fetchArchive(source, { signal: AbortSignal.timeout(30_000) });
  if (response.status === 403 && !dryRun) {
    const previous = await getDatabase().doc(catalogDocument).get();
    const rows = previous.get("rows");
    if (Array.isArray(rows) && rows.length > 0) {
      console.warn(`::warning title=IPO catalog refresh skipped::The archive returned HTTP 403. Keeping ${rows.length} saved IPOs.`);
      return;
    }
  }
  if (!response.ok) throw new Error(`IPO archive returned HTTP ${response.status}.`);
  const feed = await response.json();
  let db;
  let marketRows = [];
  if (!dryRun) {
    db = getDatabase();
    const snapshot = await db.collection("market_ipos").select("name", "gmp").get();
    marketRows = snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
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
module.exports = { buildCatalog, main };
