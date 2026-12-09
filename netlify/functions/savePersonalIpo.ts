import { createHash } from "node:crypto";
import type { Handler } from "@netlify/functions";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  parsePersonalIpoWrite,
  PersonalIpoWriteError,
  preparePersonalApplication,
  preparePersonalResults,
  readPersonalApplication,
} from "../../lib/personalIpoWrites";
import type { PersonalIpoRecord, PersonalIpoVersion } from "../../src/types/personal-ipo";
import { isActiveLedgerProfile, normalizeUserRole } from "../../src/types/user";

const reply = (statusCode: number, data: object, headers: Record<string, string> = {}) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  body: JSON.stringify(data),
});

function initializeFirebase() {
  if (getApps().length) return;
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
  if (projectId && clientEmail && privateKey) {
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  } else {
    initializeApp(projectId ? { projectId } : undefined);
  }
}

const matchesVersion = (current: PersonalIpoVersion | undefined, sent: PersonalIpoVersion) =>
  current == null ? sent === null :
    sent !== null && current.seconds === sent.seconds && current.nanoseconds === sent.nanoseconds;

async function savePersonalIpo(db: Firestore, uid: string, email: string | undefined, body: unknown) {
  const request = parsePersonalIpoWrite(body);
  const ipoRef = db.collection("personal_ipos").doc(request.id);
  const userRef = db.collection("users").doc(uid);
  const auditRef = db.collection("audit_logs").doc();

  await db.runTransaction(async (transaction) => {
    const caller = (await transaction.get(userRef)).data();
    const role = normalizeUserRole(caller?.role);
    if (!isActiveLedgerProfile(caller) || !role || role === "guest") {
      throw new PersonalIpoWriteError("Only active ledger users can save a personal IPO.", 403);
    }

    const snapshot = await transaction.get(ipoRef);
    const previous = snapshot.data() as (PersonalIpoRecord & { creationFingerprint?: string }) | undefined;
    const userName = typeof caller?.name === "string" && caller.name.trim() ? caller.name.trim() : "Investor";
    const ledgerUid = request.operation === "create" ? request.viewerId ?? uid : previous?.userId;
    if (!ledgerUid) {
      throw new PersonalIpoWriteError("The personal IPO was not found or is unavailable.", 404);
    }
    const delegated = ledgerUid !== uid;
    if (delegated && role !== "owner" && role !== "manager") {
      throw new PersonalIpoWriteError("The personal IPO was not found or is unavailable.", 404);
    }
    let ledgerName = userName;
    let ledgerEmail = email;
    if (delegated && request.operation === "create") {
      const account = (await transaction.get(db.collection("users").doc(ledgerUid))).data();
      const accountRole = normalizeUserRole(account?.role);
      if (!accountRole || accountRole === "guest" || account?.status === "rejected") {
        throw new PersonalIpoWriteError("The account’s personal ledger is not available for editing.", 404);
      }
      ledgerName = typeof account?.name === "string" && account.name.trim() ? account.name.trim() : "Investor";
      ledgerEmail = typeof account?.email === "string" ? account.email : undefined;
    }
    let description: string;

    if (request.operation === "create") {
      const application = readPersonalApplication(request.application);
      const creationFingerprint = createHash("sha256").update(JSON.stringify(application)).digest("hex");
      if (previous) {
        if (previous.userId === ledgerUid && previous.creationFingerprint === creationFingerprint) return;
        throw new PersonalIpoWriteError("This application reference is already in use. Reopen the form before trying again.", 409);
      }
      const fields = preparePersonalApplication(application);
      transaction.create(ipoRef, {
        ...fields, creationFingerprint, userId: ledgerUid, userName: ledgerName, ...(ledgerEmail ? { userEmail: ledgerEmail } : {}),
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      description = delegated
        ? `Recorded personal IPO for ${ledgerName}: ${fields.ipoName}`
        : `Recorded personal IPO: ${fields.ipoName}`;
    } else {
      if (!previous) {
        throw new PersonalIpoWriteError("The personal IPO was not found or is unavailable.", 404);
      }
      if (!matchesVersion(previous.updatedAt, request.version)) {
        throw new PersonalIpoWriteError("This IPO changed while you were editing. Refresh the ledger and reopen the record.", 409);
      }
      if (request.operation === "delete") {
        transaction.delete(ipoRef);
        description = delegated
          ? `Deleted personal IPO for ${previous.userName || "account holder"}: ${previous.ipoName}`
          : `Deleted personal IPO: ${previous.ipoName}`;
      } else {
        const current = { ...previous, applications: previous.applications ?? [] };
        const fields = request.operation === "application"
          ? preparePersonalApplication(readPersonalApplication(request.application, current), current)
          : preparePersonalResults(request.results, current);
        transaction.update(ipoRef, { ...fields, updatedAt: FieldValue.serverTimestamp() });
        description = delegated
          ? `Updated personal IPO for ${previous.userName || "account holder"}: ${fields.ipoName} (Status: ${fields.status})`
          : `Updated personal IPO: ${fields.ipoName} (Status: ${fields.status})`;
      }
    }

    transaction.create(auditRef, {
      eventType: "personal_ipo", entityType: "personal_ipo", entityId: ipoRef.id,
      ...(delegated && { targetUserUid: ledgerUid }),
      userUid: uid, userName, description, timestamp: FieldValue.serverTimestamp(),
    });
  });
  return { id: ipoRef.id };
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return reply(405, { error: "Method not allowed." }, { Allow: "POST" });
  }
  const token = (event.headers.authorization || event.headers.Authorization)?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply(401, { error: "Sign in to save a personal IPO." });

  try {
    initializeFirebase();
    const caller = await getAuth().verifyIdToken(token, true).catch(() => null);
    if (!caller) return reply(401, { error: "Your session is no longer valid. Sign in again." });

    const body = event.body ?? "";
    if (Buffer.byteLength(body) > 512 * 1024) return reply(413, { error: "This personal IPO record is too large." });
    let input: unknown;
    try {
      input = JSON.parse(body);
    } catch {
      return reply(400, { error: "Invalid personal IPO request." });
    }
    return reply(200, await savePersonalIpo(getFirestore(), caller.uid, caller.email, input));
  } catch (error) {
    if (error instanceof PersonalIpoWriteError) return reply(error.status, { error: error.message });
    console.error("Personal IPO save failed", error);
    return reply(500, { error: "Couldn’t save the personal IPO. Try again." });
  }
};
