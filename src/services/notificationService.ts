import { arrayRemove, arrayUnion, doc, updateDoc } from "firebase/firestore";
import { deleteToken, getToken } from "firebase/messaging";
import { auth, db, messaging } from "../config/firebase";
import type { NotificationPreferences } from "../types/user";

const registrationKey = "portfolio-ledger-push-registration";
let registration: { uid: string; pending: Promise<boolean> } | null = null;

function getStoredRegistration() {
  const stored = localStorage.getItem(registrationKey);
  if (!stored) return null;
  try {
    const value = JSON.parse(stored);
    return typeof value?.uid === "string" && typeof value?.token === "string" ? value as { uid: string; token: string } : null;
  } catch {
    return null;
  }
}

async function registerPushDevice(uid: string) {
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey || auth.currentUser?.uid !== uid) return false;
  const msg = await messaging();
  if (!msg) return false;
  const previous = getStoredRegistration();

  // A browser token belongs to the active account on this device. Rotate any token
  // inherited from another account or an older version without account tracking.
  if (previous?.uid !== uid) await deleteToken(msg);
  const token = await getToken(msg, { vapidKey });
  if (!token || auth.currentUser?.uid !== uid) return false;

  const user = doc(db, "users", uid);
  if (previous?.uid === uid && previous.token !== token) {
    await updateDoc(user, { notificationTokens: arrayRemove(previous.token) });
  }
  await updateDoc(user, { notificationTokens: arrayUnion(token) });
  localStorage.setItem(registrationKey, JSON.stringify({ uid, token }));
  return true;
}

export async function syncPushDevice(uid: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  if (registration?.uid === uid) return registration.pending;
  if (registration) await registration.pending;
  if (auth.currentUser?.uid !== uid) return false;
  const pending = registerPushDevice(uid).catch(error => {
    console.error("Couldn’t register notification device", error);
    return false;
  });
  registration = { uid, pending };
  try {
    return await pending;
  } finally {
    if (registration?.pending === pending) registration = null;
  }
}

export async function requestNotificationPermission(uid: string) {
  if (!("Notification" in window) || Notification.permission === "denied" || !import.meta.env.VITE_FIREBASE_VAPID_KEY) return false;
  try {
    if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") return false;
    return await syncPushDevice(uid);
  } catch (error) {
    console.error("Couldn’t enable device notifications", error);
    return false;
  }
}

export async function unregisterPushDevice(uid: string) {
  await registration?.pending;
  const stored = getStoredRegistration();
  if (stored?.uid !== uid || auth.currentUser?.uid !== uid) return;
  const msg = await messaging();
  const results = await Promise.allSettled([
    updateDoc(doc(db, "users", uid), { notificationTokens: arrayRemove(stored.token) }),
    ...(msg ? [deleteToken(msg)] : []),
  ]);
  if (results.some(result => result.status === "fulfilled")) localStorage.removeItem(registrationKey);
  for (const result of results) {
    if (result.status === "rejected") console.warn("Couldn’t unregister notification device", result.reason);
  }
}

export async function updateNotificationPreferences(uid: string, preferences: NotificationPreferences) {
  try {
    await updateDoc(doc(db, "users", uid), { notifications: preferences });
    return true;
  } catch (error) {
    console.error("Couldn’t save notification preferences", error);
    return false;
  }
}
