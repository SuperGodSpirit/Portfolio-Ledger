import type { Handler } from "@netlify/functions";
import { getFirestore } from "firebase-admin/firestore";
import { InvestorError, readInvestorLedger, writeInvestorLedger } from "../../lib/investorLedger";
import { initializePaisaFolio, paisafolioDataStore, readPaisaFolioCaller } from "../../lib/paisafolioBackend";

const reply = (statusCode: number, body: object) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

export const handler: Handler = async event => {
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") return reply(405, { error: "Method not allowed." });
  try {
    const caller = await readPaisaFolioCaller(event.headers.authorization || event.headers.Authorization);
    if (!caller) return reply(401, { error: "Sign in to view investor records." });
    const profiles = getFirestore(initializePaisaFolio());
    const db = paisafolioDataStore();
    if (event.httpMethod === "GET") {
      const query = event.queryStringParameters;
      return reply(200, await readInvestorLedger(db, caller.uid, query?.action, query?.id, profiles));
    }
    if (!event.body || Buffer.byteLength(event.body) > 64 * 1024) return reply(400, { error: "Invalid investor request." });
    let input: unknown;
    try { input = JSON.parse(event.body); } catch { return reply(400, { error: "Invalid investor request." }); }
    return reply(200, await writeInvestorLedger(db, caller.uid, input, profiles));
  } catch (error) {
    if (error instanceof InvestorError) return reply(error.status, { error: error.message });
    console.error("Investor ledger request failed", error);
    return reply(500, { error: "Couldn’t load or update the investor ledger." });
  }
};
