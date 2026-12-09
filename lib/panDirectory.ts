import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { PanDetails } from "../src/types/panDirectory";

export class PanDirectoryError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function panDirectoryKey(value?: string): Buffer {
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new PanDirectoryError("The PAN directory encryption key is unavailable.", 503);
  }
  return Buffer.from(value, "base64");
}

function parseDetails(raw: unknown): PanDetails {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new PanDirectoryError("Invalid PAN details.");
  const record = raw as Record<string, unknown>;
  const field = (name: keyof PanDetails, maximum: number) => {
    const value = record[name];
    if (typeof value !== "string" || value.trim().length > maximum) throw new PanDirectoryError(`Enter a valid ${name}.`);
    return value.trim();
  };
  const alias = field("alias", 80);
  const pan = field("pan", 10).toUpperCase();
  const email = field("email", 254);
  const phone = field("phone", 32);
  const broker = field("broker", 80);
  if (!alias) throw new PanDirectoryError("Enter an alias.");
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) throw new PanDirectoryError("Enter a 10-character PAN number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PanDirectoryError("Enter a valid email address.");
  if (phone && (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))) {
    throw new PanDirectoryError("Enter a valid phone number.");
  }
  return { alias, pan, email, phone, broker };
}

type StoredPan = {
  alias: string;
  broker: string;
  maskedPan: string;
  fingerprint?: string;
  envelope: { iv: string; tag: string; ciphertext: string };
};

function panFingerprint(key: Buffer, pan: string) {
  return createHmac("sha256", key).update("pan-directory-index:").update(pan).digest("hex");
}

function seal(id: string, key: Buffer, value: PanDetails): StoredPan {
  const { alias, broker, pan, email, phone } = value;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`pan-directory:${id}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ pan, email, phone }), "utf8"), cipher.final()]);
  return { alias, broker, maskedPan: `••••••${pan.slice(-4)}`,
    envelope: { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") } };
}

function open(id: string, key: Buffer, record: StoredPan): PanDetails {
  const { envelope, alias, broker } = record;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
  decipher.setAAD(Buffer.from(`pan-directory:${id}`));
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const details = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()]).toString("utf8"));
  return { alias, broker, pan: details.pan, email: details.email, phone: details.phone };
}

function recordId(id: string) {
  if (!/^[a-zA-Z0-9_-]{16,64}$/.test(id)) throw new PanDirectoryError("Invalid PAN record.");
  return id;
}

export async function listPanCards(db: Firestore) {
  const snapshot = await db.collection("pan_directory").orderBy("alias").select("alias", "broker", "maskedPan").get();
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

export async function getPanCard(db: Firestore, key: Buffer, id: string) {
  const snapshot = await db.collection("pan_directory").doc(recordId(id)).get();
  if (!snapshot.exists) throw new PanDirectoryError("PAN record not found.", 404);
  return open(id, key, snapshot.data() as StoredPan);
}

export async function savePanCard(db: Firestore, key: Buffer, uid: string, input: unknown) {
  const record = parseDetails(input);
  const { id, edit } = input as { id: string; edit: boolean };
  if (typeof id !== "string" || typeof edit !== "boolean") throw new PanDirectoryError("Invalid PAN record.");
  const cards = db.collection("pan_directory");
  const keys = db.collection("pan_directory_keys");
  const ref = cards.doc(recordId(id));
  const value = seal(id, key, record);
  const fingerprint = panFingerprint(key, record.pan);
  const keyRef = keys.doc(fingerprint);
  const fields = { ...value, fingerprint, updatedAt: new Date().toISOString(), updatedBy: uid };
  await db.runTransaction(async tx => {
    const current = await tx.get(ref);
    const prior = current.data() as StoredPan | undefined;
    if (edit && !prior) throw new PanDirectoryError("PAN record not found.", 404);
    if (!edit && prior) {
      const previous = open(id, key, prior);
      if (Object.keys(record).some(field => record[field as keyof PanDetails] !== previous[field as keyof PanDetails])) {
        throw new PanDirectoryError("This PAN record already exists. Reload the list to edit it.", 409);
      }
      return;
    }

    const owner = (await tx.get(keyRef)).data();
    const duplicate = () => new PanDirectoryError("This PAN is already in the directory. Use the existing saved card.", 409);
    if (owner && owner.cardId !== id) throw duplicate();
    if (!owner) {
      const lookalikes = await tx.get(cards.where("maskedPan", "==", value.maskedPan));
      if (lookalikes.docs.some(doc => doc.id !== id
        && open(doc.id, key, doc.data() as StoredPan).pan === record.pan)) throw duplicate();
    }

    const oldKey = prior?.fingerprint && prior.fingerprint !== fingerprint
      ? await tx.get(keys.doc(prior.fingerprint))
      : undefined;
    if (oldKey?.data()?.cardId === id) tx.delete(oldKey.ref);
    tx.set(keyRef, { cardId: id });
    if (prior) tx.update(ref, fields);
    else tx.create(ref, { ...fields, createdAt: fields.updatedAt, createdBy: uid });
  });
  return { id };
}
