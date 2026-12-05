import { Handler } from "@netlify/functions";
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { DeepDiveGenerator, DEEP_DIVE_PROVIDER, DEEP_DIVE_MODEL, DEEP_DIVE_PROMPT_VERSION, generateMarketDataHash } from "../../lib/deepDiveGenerator";
import { deepDiveMessages, describeDeepDiveError } from "../../src/utils/deepDiveErrors";
import type { DeepDiveSourceSnapshot, IpoDeepDive } from "../../src/types/ipo-deep-dive";

let isInitialized = false;

const initializeFirebase = () => {
  if (!isInitialized && getApps().length === 0) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    
    let privateKey = process.env.FIREBASE_PRIVATE_KEY;
    if (privateKey) {
      privateKey = privateKey.replace(/^"|"$/g, '').replace(/^'|'$/g, '');
      privateKey = privateKey.replace(/\\n/g, '\n');
    }

    if (!projectId || !clientEmail || !privateKey) {
      console.warn("Missing Firebase Admin environment variables.");
      initializeApp();
    } else {
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
      });
    }
    isInitialized = true;
  }
};

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  try {
    initializeFirebase();
    const db = getFirestore();
    const auth = getAuth();

    // 1. Verify Authentication
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      console.error("Unauthorized: Missing Bearer Token");
      return { statusCode: 401, body: "Unauthorized" };
    }

    const idToken = authHeader.split("Bearer ")[1];
    let decodedToken;
    try {
      decodedToken = await auth.verifyIdToken(idToken, true);
    } catch (error) {
      console.error("Unauthorized: Invalid Token", error);
      return { statusCode: 401, body: "Unauthorized" };
    }

    const callerUid = decodedToken.uid;

    // 2. Verify active admin access
    const userDoc = await db.collection("users").doc(callerUid).get();
    if (!userDoc.exists) {
      console.error("Forbidden: User not found");
      return { statusCode: 403, body: "Forbidden" };
    }
    
    const caller = userDoc.data();
    const callerRole = caller?.role;
    if (caller?.status !== "active" || (callerRole !== "owner" && callerRole !== "manager")) {
      console.error("Forbidden: Insufficient permissions");
      return { statusCode: 403, body: "Forbidden" };
    }
    const callerName = caller.name || caller.displayName || "Unknown User";

    let body;
    try {
      body = JSON.parse(event.body || "{}");
    } catch (e) {
      console.error("Invalid JSON body");
      return { statusCode: 400, body: "Invalid JSON body" };
    }

    const ipoId = body?.ipoId;
    if (typeof ipoId !== "string" || !ipoId || ipoId.includes("/")) {
      return { statusCode: 400, body: "Invalid IPO ID" };
    }

    const [ipoDoc, outlookDoc] = await Promise.all([
      db.collection("market_ipos").doc(ipoId).get(),
      db.collection("ipoOutlooks").doc(ipoId).get(),
    ]);
    if (!ipoDoc.exists) return { statusCode: 404, body: "IPO not found" };

    const ipoData = ipoDoc.data() as DeepDiveSourceSnapshot["marketIpo"];
    const deepDiveRef = db.collection("ipoDeepDives").doc(ipoId);
    const existingDoc = await db.runTransaction(async transaction => {
      const current = await transaction.get(deepDiveRef);
      if (current.data()?.status === "generating") return null;
      transaction.set(deepDiveRef, { status: "generating", lastError: FieldValue.delete() }, { merge: true });
      return current;
    });
    if (!existingDoc) return { statusCode: 200, body: "Already generating" };

    try {
      const sourceSnapshot: DeepDiveSourceSnapshot = {
        marketIpo: ipoData,
        aiOutlook: (outlookDoc.data() as DeepDiveSourceSnapshot["aiOutlook"] | undefined) ?? null,
        scrapedFinancials: Object.fromEntries(Object.entries({
          peRatio: ipoData.peRatio,
          ronw: ipoData.ronw,
          debtToEquity: ipoData.debtToEquity,
          revenue: ipoData.revenueGrowth?.toString(),
          pat: ipoData.profitGrowth?.toString(),
          gmp: ipoData.gmp,
        }).filter(([, value]) => value !== undefined)),
      };

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) throw new Error(deepDiveMessages.configuration);
      const { report, rawResponse, timeMs, searchGrounding } = await new DeepDiveGenerator(apiKey).generateDeepDive(sourceSnapshot);
      const deepDiveRecord: IpoDeepDive = {
        ipoId,
        status: "completed",
        metadata: {
          generatedAt: Date.now(),
          generationTimeMs: timeMs,
          generatorVersion: 1,
          promptVersion: DEEP_DIVE_PROMPT_VERSION,
          provider: DEEP_DIVE_PROVIDER,
          model: DEEP_DIVE_MODEL,
          searchGrounding,
          marketDataHash: generateMarketDataHash(sourceSnapshot),
          generatedByUid: callerUid,
          generatedByName: callerName,
        },
        sourceSnapshot,
        rawResponse,
        report,
      };

      const previous = existingDoc.data();
      const batch = db.batch();
      if (previous?.report && previous.metadata) {
        const { lastError, ...reportToArchive } = previous;
        batch.set(db.collection("ipoDeepDiveHistory").doc(), { ...reportToArchive, status: "completed" });
      }
      batch.set(deepDiveRef, deepDiveRecord);
      await batch.commit();

      await db.collection("notifications").add({
        targetType: "users",
        targets: [callerUid],
        title: "Deep Dive Ready",
        body: "Your AI Deep Dive report for " + ipoData.name + " is ready.",
        category: "adminAlerts",
        link: "/ipo/" + ipoId + "/deep-dive",
        sentAt: FieldValue.serverTimestamp(),
      }).catch(error => console.error("Failed to save Deep Dive notification", error));
      return { statusCode: 200, body: "Completed" };
    } catch (error) {
      const message = describeDeepDiveError(error instanceof Error ? error.message : undefined);
      console.error("Deep Dive Generation failed:", message);
      await deepDiveRef.set({ status: "failed", lastError: message }, { merge: true });
      await db.collection("notifications").add({
        targetType: "users",
        targets: [callerUid],
        title: "Deep Dive Failed",
        body: "Your AI Deep Dive report for " + ipoData.name + " could not be generated. " + message,
        category: "adminAlerts",
        sentAt: FieldValue.serverTimestamp(),
      }).catch(error => console.error("Failed to save Deep Dive notification", error));
      return { statusCode: 500, body: "Generation failed" };
    }

  } catch (error) {
    console.error("Deep Dive Background Function Error:", error);
    return { statusCode: 500, body: "Internal Server Error" };
  }
};
