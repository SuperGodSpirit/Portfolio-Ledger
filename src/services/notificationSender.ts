import { auth } from "../config/firebase";
import type { NotificationCategory, TargetType } from "../types/notification";

interface SendNotificationPayload {
  title: string;
  body: string;
  targetType: TargetType;
  targets?: string[];
  notificationCategory?: NotificationCategory;
}

interface NotificationDelivery {
  recipientCount: number;
  successCount: number;
  failureCount: number;
}

const requests = new Map<string, Promise<NotificationDelivery>>();

async function sendNotification(user: NonNullable<typeof auth.currentUser>, payload: SendNotificationPayload): Promise<NotificationDelivery> {
  const token = await user.getIdToken();
  const response = await fetch("/.netlify/functions/sendNotification", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data.recipientCount !== "number") {
    throw new Error(data?.error || "Couldn’t send the notification. Try again.");
  }
  return data;
}

async function dispatchNotification(payload: SendNotificationPayload) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to send notifications.");

  const key = JSON.stringify([user.uid, payload]);
  const existing = requests.get(key);
  if (existing) return existing;
  const request = sendNotification(user, payload);
  requests.set(key, request);
  try {
    return await request;
  } finally {
    requests.delete(key);
  }
}

export const notificationSender = {
  send: dispatchNotification,
  sendToPortfolio: (targets: string[], title: string, body: string, notificationCategory: NotificationCategory = "adminAlerts") =>
    dispatchNotification({ title, body, targetType: "portfolio", targets, notificationCategory }),
  sendToUsers: (targets: string[], title: string, body: string, notificationCategory: NotificationCategory = "adminAlerts") =>
    dispatchNotification({ title, body, targetType: "users", targets, notificationCategory }),
};
