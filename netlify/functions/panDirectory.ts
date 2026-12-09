import type { Handler } from "@netlify/functions";
import { getFirestore } from "firebase-admin/firestore";
import { initializePaisaFolio, paisafolioDataStore, readPaisaFolioCaller } from "../../lib/paisafolioBackend";
import { getPanCard, listPanCards, panDirectoryKey, PanDirectoryError, savePanCard } from "../../lib/panDirectory";
import { isActiveLedgerProfile, normalizeUserRole } from "../../src/types/user";

const reply = (statusCode: number, body: object) => ({
  statusCode, body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

export const handler: Handler = async event => {
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") return reply(405, { error: "Method not allowed." });
  try {
    const caller = await readPaisaFolioCaller(event.headers.authorization || event.headers.Authorization);
    if (!caller) return reply(401, { error: "Sign in to open the PAN directory." });
    const profile = (await getFirestore(initializePaisaFolio()).doc(`users/${caller.uid}`).get()).data();
    const role = normalizeUserRole(profile?.role);
    if (!isActiveLedgerProfile(profile) || (role !== "owner" && role !== "manager")) {
      return reply(403, { error: "Only active owners and managers can open the PAN directory." });
    }
    const db = paisafolioDataStore();
    const key = panDirectoryKey(process.env.PAN_DIRECTORY_ENCRYPTION_KEY);
    if (event.httpMethod === "GET") {
      const id = event.queryStringParameters?.id;
      return reply(200, id ? { details: await getPanCard(db, key, id) } : { cards: await listPanCards(db) });
    }
    if (!event.body || Buffer.byteLength(event.body) > 4096) return reply(400, { error: "Invalid PAN details." });
    let input: unknown;
    try { input = JSON.parse(event.body); } catch { return reply(400, { error: "Invalid PAN details." }); }
    return reply(200, await savePanCard(db, key, caller.uid, input));
  } catch (error) {
    if (error instanceof PanDirectoryError) return reply(error.status, { error: error.message });
    console.error("PAN directory request failed", error instanceof Error ? error.name : "unknown error");
    return reply(500, { error: "Couldn’t open or update the PAN directory." });
  }
};
