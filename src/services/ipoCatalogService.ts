import { doc, getDoc } from "firebase/firestore";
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

let catalogRequest: Promise<CatalogIpo[]> | undefined;

export const getIpoCatalog = () => {
  catalogRequest ??= getDoc(doc(db, "market_ipos_meta", "ipo-catalog-2026")).then((snapshot) => {
    const rows: unknown = snapshot.data()?.rows;
    if (!Array.isArray(rows)) throw new Error("IPO catalog unavailable.");
    return rows as CatalogIpo[];
  }).catch((error) => {
    catalogRequest = undefined;
    throw error;
  });
  return catalogRequest;
};
