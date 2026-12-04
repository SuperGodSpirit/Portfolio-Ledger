import { Handler } from "@netlify/functions";
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

let isInitialized = false;

const initializeFirebase = () => {
  if (!isInitialized && getApps().length === 0) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    
    // Safely parse the private key, handling quotes and literal newlines that might occur from Netlify's UI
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

const reply = (statusCode: number, body: object) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const categories = ["ipoAlerts", "settlementAlerts", "adminAlerts"] as const;
type Category = typeof categories[number];
type TargetType = "broadcast" | "users" | "role" | "portfolio";

function parseNotification(body: string | null) {
  const input = JSON.parse(body || "{}");
  if (!input || typeof input !== "object") return null;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const message = typeof input.body === "string" ? input.body.trim() : "";
  const targetType: TargetType = input.targetType;
  const category: Category = input.notificationCategory ?? "adminAlerts";
  if (!title || !message || !["broadcast", "users", "role", "portfolio"].includes(targetType) || !categories.includes(category)) return null;

  let targets: string[] = [];
  if (targetType !== "broadcast") {
    if (!Array.isArray(input.targets) || !input.targets.every((target: unknown) => typeof target === "string" && target.trim())) return null;
    targets = [...new Set<string>(input.targets.map((target: string) => targetType === "role" ? target.trim().toLowerCase() : target.trim()))];
    if (targets.length === 0 || (targetType === "role" && targets.some(role => !["owner", "manager", "viewer", "guest"].includes(role)))) return null;
  }
  return { title, body: message, targetType, category, targets };
}

function portfolioIds(data: FirebaseFirestore.DocumentData): string[] {
  if (Array.isArray(data.portfolios)) return data.portfolios;
  return [
    ...(data.portfolioAlpha === true || data.PortfolioAlpha === true ? ["portfolioAlpha"] : []),
    ...(data.portfolioBeta === true || data.PortfolioBeta === true ? ["portfolioBeta"] : []),
  ];
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, { error: "Method not allowed." });

  const token = (event.headers.authorization || event.headers.Authorization)?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply(401, { error: "Sign in to send a notification." });

  try {
    initializeFirebase();
    const auth = getAuth();
    let callerUid: string;
    try {
      callerUid = (await auth.verifyIdToken(token, true)).uid;
    } catch {
      return reply(401, { error: "Your session has expired. Sign in again." });
    }

    const db = getFirestore();
    const users = db.collection("users");
    const caller = (await users.doc(callerUid).get()).data();
    if (caller?.status !== "active" || (caller.role !== "owner" && caller.role !== "manager")) {
      return reply(403, { error: "Only active owners and managers can send notifications." });
    }

    let notification: ReturnType<typeof parseNotification>;
    try {
      notification = parseNotification(event.body);
    } catch {
      notification = null;
    }
    if (!notification) return reply(400, { error: "Enter a title, message, and valid notification targets." });

    const { title, body, targetType, targets, category } = notification;
    const outbox = db.collection("notifications");
    const recent = outbox.where("sentByUid", "==", callerUid).where("sentAt", ">", Timestamp.fromMillis(Date.now() - 60000)).limit(5);
    const [active, legacyActive] = await Promise.all([
      users.where("status", "==", "active").get(),
      users.where("active", "==", true).get(),
    ]);
    const matching = new Map(active.docs.map(user => [user.id, user.data()]));
    for (const user of legacyActive.docs) {
      const data = user.data();
      if (data.status === undefined || data.status === "") matching.set(user.id, data);
    }

    const recipients = [...matching].filter(([uid, data]) => {
      if (targetType === "broadcast") return true;
      if (targetType === "users") return targets.includes(uid);
      if (targetType === "role") return typeof data.role === "string" && targets.includes(data.role.toLowerCase());
      return portfolioIds(data).some(portfolio => targets.includes(portfolio));
    });
    if (recipients.length === 0) return reply(400, { error: "No active accounts match those targets." });

    // A single device token receives at most one push, even if it appears more than once.
    const pushTokens = new Map<string, Set<string>>();
    for (const [uid, data] of recipients) {
      if (data.notifications?.enabled === false || data.notifications?.[category] === false || !Array.isArray(data.notificationTokens)) continue;
      for (const token of data.notificationTokens) {
        if (typeof token !== "string" || !token) continue;
        const tokenOwners = pushTokens.get(token) ?? new Set<string>();
        tokenOwners.add(uid);
        pushTokens.set(token, tokenOwners);
      }
    }

    const record = outbox.doc();
    const accepted = await db.runTransaction(async transaction => {
      if ((await transaction.get(recent)).size >= 5) return false;
      transaction.create(record, {
        title, body, category, targetType,
        targets: targetType === "broadcast" ? null : targets,
        sentByUid: callerUid,
        sentByName: typeof caller.name === "string" ? caller.name : caller.role,
        sentAt: FieldValue.serverTimestamp(),
        recipientCount: recipients.length,
        successCount: 0,
        failureCount: 0,
        status: pushTokens.size ? "sending" : "success",
      });
      return true;
    });
    if (!accepted) return reply(429, { error: "You can send five notifications per minute. Try again shortly." });

    let successCount = 0;
    let failureCount = 0;
    const deadTokens = new Map<string, Set<string>>();
    const tokens = [...pushTokens.keys()];
    const siteUrl = process.env.URL;
    for (let i = 0; i < tokens.length; i += 500) {
      const chunk = tokens.slice(i, i + 500);
      try {
        const response = await getMessaging().sendEachForMulticast({
          tokens: chunk,
          notification: { title, body },
          webpush: {
            notification: { title, body, icon: "/pwa-192x192.png" },
            ...(siteUrl?.startsWith("https://") ? { fcmOptions: { link: siteUrl } } : {}),
          },
        });
        successCount += response.successCount;
        failureCount += response.failureCount;
        response.responses.forEach((item, index) => {
          if (item.error?.code !== "messaging/invalid-registration-token" &&
              item.error?.code !== "messaging/registration-token-not-registered") return;
          const invalidToken = chunk[index];
          for (const uid of pushTokens.get(invalidToken) ?? []) {
            const invalid = deadTokens.get(uid) ?? new Set<string>();
            invalid.add(invalidToken);
            deadTokens.set(uid, invalid);
          }
        });
      } catch (error) {
        console.error("Notification push batch failed", error);
        failureCount += chunk.length;
      }
    }

    const status = failureCount === 0 ? "success" : successCount === 0 ? "failed" : "partial";
    await Promise.all([
      ...(tokens.length ? [record.update({ successCount, failureCount, status }).catch(error => console.error("Failed to save push results", error))] : []),
      ...[...deadTokens].map(([uid, invalid]) => users.doc(uid)
        .update({ notificationTokens: FieldValue.arrayRemove(...invalid) })
        .catch(error => console.error("Failed to remove invalid push tokens", error))),
    ]);

    return reply(200, { recipientCount: recipients.length, successCount, failureCount, status });
  } catch (error) {
    console.error("Failed to send notification", error);
    return reply(500, { error: "Couldn’t save the notification. Try again." });
  }
};
