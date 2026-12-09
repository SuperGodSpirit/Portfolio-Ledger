import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

export function initializePaisaFolio() {
  const existing = getApps().find(app => app.name === "[DEFAULT]");
  if (existing) return existing;
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/^['"]|['"]$/g, "").replace(/\\n/g, "\n");
  if (projectId && clientEmail && privateKey) {
    return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  return initializeApp(projectId ? { projectId } : undefined);
}

export async function readPaisaFolioCaller(authorization?: string) {
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return null;
  return getAuth(initializePaisaFolio()).verifyIdToken(token, true).catch(() => null);
}

export function paisafolioDataStore() {
  if (process.env.NETLIFY_DEV !== "true") return getFirestore(initializePaisaFolio());
  const host = process.env.PAISAFOLIO_INVESTOR_DEV_FIRESTORE ?? "127.0.0.1:8827";
  if (!/^127\.0\.0\.1:\d+$/.test(host)) throw new Error("Invalid local Firestore emulator address.");
  const name = "investor-dev";
  const existing = getApps().find(app => app.name === name);
  if (existing) return getFirestore(existing);
  const db = getFirestore(initializeApp({ projectId: "demo-paisafolio-investor" }, name));
  db.settings({ host, ssl: false });
  return db;
}
