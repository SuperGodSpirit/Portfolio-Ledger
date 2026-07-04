import { collection, doc, getDoc, getDocs, query } from "firebase/firestore";
import { db } from "../config/firebase";
import type { MarketIpo, MarketIpoFetchMetadata } from "../types/market-ipo";

const CACHE_KEY = "market_ipos_cache";
const CACHE_META_KEY = "market_ipos_meta_cache";
const CACHE_TIME_KEY = "market_ipos_cache_time";
const CACHE_DURATION_MS = 1000 * 60 * 60; // 1 hour

export const getMarketIpos = async (forceRefresh = false): Promise<MarketIpo[]> => {
  const now = Date.now();
  
  // Check cache first
  if (!forceRefresh) {
    const cachedTime = sessionStorage.getItem(CACHE_TIME_KEY);
    const cachedData = sessionStorage.getItem(CACHE_KEY);
    if (cachedTime && cachedData && (now - parseInt(cachedTime, 10) < CACHE_DURATION_MS)) {
      try {
        return JSON.parse(cachedData) as MarketIpo[];
      } catch (e) {
        console.warn("Failed to parse cached IPOs", e);
      }
    }
  }

  // Fetch from Firebase if no cache or expired
  const q = query(
    collection(db, "market_ipos")
  );
  
  const snapshot = await getDocs(q);
  const ipos: MarketIpo[] = [];
  snapshot.forEach((doc) => {
    ipos.push(doc.data() as MarketIpo);
  });
  
  // Save to cache
  sessionStorage.setItem(CACHE_KEY, JSON.stringify(ipos));
  sessionStorage.setItem(CACHE_TIME_KEY, now.toString());

  return ipos;
};

export const getMarketIpoMetadata = async (forceRefresh = false): Promise<MarketIpoFetchMetadata | null> => {
  const now = Date.now();
  
  // Check cache first
  if (!forceRefresh) {
    const cachedTime = sessionStorage.getItem(CACHE_TIME_KEY);
    const cachedMeta = sessionStorage.getItem(CACHE_META_KEY);
    if (cachedTime && cachedMeta && (now - parseInt(cachedTime, 10) < CACHE_DURATION_MS)) {
      try {
        return JSON.parse(cachedMeta) as MarketIpoFetchMetadata;
      } catch (e) {
        console.warn("Failed to parse cached IPO metadata", e);
      }
    }
  }

  // Fetch from Firebase if no cache or expired
  const docRef = doc(db, "market_ipos_meta", "metadata");
  const snapshot = await getDoc(docRef);
  
  if (snapshot.exists()) {
    const meta = snapshot.data() as MarketIpoFetchMetadata;
    sessionStorage.setItem(CACHE_META_KEY, JSON.stringify(meta));
    return meta;
  }
  return null;
};
