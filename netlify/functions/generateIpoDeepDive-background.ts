import { Handler } from "@netlify/functions";
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { DeepDiveGenerator, DEEP_DIVE_PROVIDER, DEEP_DIVE_MODEL, DEEP_DIVE_PROMPT_VERSION, generateMarketDataHash } from "../../lib/deepDiveGenerator";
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

    const { ipoId } = body;
    if (!ipoId) {
      console.error("Missing ipoId");
      return { statusCode: 400, body: "Missing ipoId" };
    }

    const deepDiveRef = db.collection("ipoDeepDives").doc(ipoId);
    
    // Check existing
    const existingDoc = await deepDiveRef.get();
    if (existingDoc.exists) {
        const data = existingDoc.data();
        if (data?.status === "generating") {
            console.log(`Deep dive for ${ipoId} is already generating.`);
            return { statusCode: 200, body: "Already generating" };
        }
    }

    // Set to generating
    await deepDiveRef.set({ status: "generating" }, { merge: true });

    // 3. Fetch Data for Snapshot
    const ipoDoc = await db.collection("market_ipos").doc(ipoId).get();
    if (!ipoDoc.exists) {
        await deepDiveRef.set({ status: "failed" }, { merge: true });
        console.error("IPO not found");
        return { statusCode: 404, body: "IPO not found" };
    }
    const ipoData = ipoDoc.data() as any;

    const outlookDoc = await db.collection("ipoOutlooks").doc(ipoId).get();
    const outlookData = outlookDoc.exists ? outlookDoc.data() as any : null;

    // Simulate fetched scraped financials (this would typically come from your scraping logic)
    // For now, we rely on market_ipos doc which might have them
    const scrapedFinancials = {
      peRatio: ipoData.peRatio,
      ronw: ipoData.ronw,
      debtToEquity: ipoData.debtToEquity,
      revenue: ipoData.revenueGrowth?.toString(),
      pat: ipoData.profitGrowth?.toString(),
      gmp: ipoData.gmp
    };

    const sourceSnapshot: DeepDiveSourceSnapshot = {
        marketIpo: ipoData,
        aiOutlook: outlookData,
        scrapedFinancials
    };

    const marketDataHash = generateMarketDataHash(sourceSnapshot);

    // 4. Generate
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("GEMINI_API_KEY is not set.");
      await deepDiveRef.set({ status: "failed" }, { merge: true });
      return { statusCode: 500, body: "Config error" };
    }

    const generator = new DeepDiveGenerator(apiKey);
    
    let generatedReport;
    let rawResponse = "";
    let timeMs = 0;

    try {
        const result = await generator.generateDeepDive(sourceSnapshot);
        generatedReport = result.report;
        rawResponse = result.rawResponse;
        timeMs = result.timeMs;
    } catch (error: any) {
        console.error("Deep Dive Generation failed:", error);
        await deepDiveRef.set({ status: "failed", lastError: error.message }, { merge: true });
        
        // Send Failure Notification
        await db.collection("notifications").add({
          targetType: "users",
          targets: [callerUid],
          title: "Deep Dive Failed",
          body: `Your AI Deep Dive report for ${ipoData.name} could not be generated. You can retry from the IPO page.`,
          category: "adminAlerts",
          sentAt: FieldValue.serverTimestamp(),
        }).catch(error => console.error("Failed to save Deep Dive notification", error));

        return { statusCode: 500, body: "Generation failed" };
    }

    // 5. Save History if exists
    if (existingDoc.exists) {
        const existingData = existingDoc.data() as any;
        if (existingData.status === "completed") {
            await db.collection("ipoDeepDiveHistory").add(existingData);
        }
    }

    // 6. Save Latest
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
            marketDataHash,
            generatedByUid: callerUid,
            generatedByName: callerName
        },
        sourceSnapshot,
        rawResponse, // In production you might omit this
        report: generatedReport
    };

    await deepDiveRef.set(deepDiveRecord);

    // 7. Send Notification
    await db.collection("notifications").add({
      targetType: "users",
      targets: [callerUid],
      title: "Deep Dive Ready",
      body: `Your AI Deep Dive report for ${ipoData.name} is ready.`,
      category: "adminAlerts",
      link: `/ipo/${ipoId}/deep-dive`,
      sentAt: FieldValue.serverTimestamp(),
    }).catch(error => console.error("Failed to save Deep Dive notification", error));

    return { statusCode: 200, body: "Completed" };

  } catch (error) {
    console.error("Deep Dive Background Function Error:", error);
    return { statusCode: 500, body: "Internal Server Error" };
  }
};
