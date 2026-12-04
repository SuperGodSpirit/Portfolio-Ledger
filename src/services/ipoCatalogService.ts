import { doc, getDocFromServer } from "firebase/firestore";
import { db } from "../config/firebase";

export type CatalogIpo = {
  id: string;
  name: string;
  closeDate: string | null;
  allotmentDate: string | null;
  listingDate: string | null;
  priceMin: number | null;
  priceMax: number | null;
  lotSize: number | null;
  gmp: number | null;
  listingGainPercent: number | null;
  marketIpoId?: string;
};

type CachedCatalog = { fetchedAt: number; rows: CatalogIpo[] };
const cacheKey = "portfolio-ledger-ipo-catalog-2026-v1";
const freshnessMs = 6 * 60 * 60 * 1000;
let catalogCache: CachedCatalog | undefined;
let catalogRequest: Promise<CatalogIpo[]> | undefined;

const readSavedCatalog = (): CachedCatalog | undefined => {
  try {
    const stored = JSON.parse(localStorage.getItem(cacheKey) ?? "null");
    if (Number.isFinite(stored?.fetchedAt) && Array.isArray(stored?.rows) && stored.rows.length) return stored;
  } catch {
    // The picker can use Firestore when browser storage is unavailable.
  }
};

export const getIpoCatalog = () => {
  const saved = catalogCache ??= readSavedCatalog();
  const age = saved ? Date.now() - saved.fetchedAt : Infinity;
  if (saved && age >= 0 && age < freshnessMs) return Promise.resolve(saved.rows);

  catalogRequest ??= getDocFromServer(doc(db, "market_ipos_meta", "ipo-catalog-2026")).then((snapshot) => {
    const rows: unknown = snapshot.data()?.rows;
    if (!Array.isArray(rows) || !rows.length) throw new Error("IPO catalog unavailable.");
    catalogCache = { fetchedAt: Date.now(), rows };
    try {
      localStorage.setItem(cacheKey, JSON.stringify(catalogCache));
    } catch {
      // Keep the catalog in memory for this tab when browser storage is full or blocked.
    }
    return rows as CatalogIpo[];
  }).catch((error) => {
    if (saved) return saved.rows;
    throw error;
  }).finally(() => {
    catalogRequest = undefined;
  });
  return catalogRequest;
};
