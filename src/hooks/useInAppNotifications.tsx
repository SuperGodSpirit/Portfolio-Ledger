import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { collection, doc, documentId, limit, onSnapshot, orderBy, query, runTransaction, setDoc, Timestamp, where, type QueryConstraint } from "firebase/firestore";
import { db } from "../config/firebase";
import { useAuth } from "../context/AuthContext";
import { getAssignedPortfolioIds } from "../services/userService";
import type { NotificationHistoryItem } from "../types/notification";
import { normalizeUserRole, type NotificationPreferences } from "../types/user";

const inboxLimit = 100;
type InboxNotification = NotificationHistoryItem & { id: string };

function readTime(value: unknown) {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : null;
}

function getNotification(id: string, data: Record<string, unknown>): InboxNotification | null {
  const sentAt = data.sentAt instanceof Timestamp ? data.sentAt : data.createdAt;
  if (typeof data.title !== "string" || !(sentAt instanceof Timestamp)) return null;
  const body = typeof data.body === "string" ? data.body : typeof data.message === "string" ? data.message : "";
  const category = data.category === "ipoAlerts" || data.category === "settlementAlerts" ? data.category : "adminAlerts";
  const link = typeof data.link === "string" && /^\/ipo\/[^/]+\/deep-dive$/.test(data.link) ? data.link : undefined;
  return { ...data, id, title: data.title, body, category, sentAt, link } as InboxNotification;
}

type InboxState = {
  notifications: InboxNotification[];
  unreadCount: number;
  isUnread: (notification: InboxNotification) => boolean;
  markAsRead: (notification: InboxNotification) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  isLoading: boolean;
  loadError: string | null;
  readError: string | null;
  pushPreferences: NotificationPreferences | undefined;
};

const InboxContext = createContext<InboxState | null>(null);

export function NotificationInboxProvider({ children }: { children: ReactNode }) {
  const { firebaseUser } = useAuth();
  return <InboxSession key={firebaseUser?.uid ?? "signed-out"} uid={firebaseUser?.uid}>{children}</InboxSession>;
}

function InboxSession({ uid, children }: { uid?: string; children: ReactNode }) {
  const [audience, setAudience] = useState<{ role: string; portfolios: string[] } | null>(null);
  const [inbox, setInbox] = useState<{ audienceKey: string | null; items: InboxNotification[] }>({ audienceKey: null, items: [] });
  const [pushPreferences, setPushPreferences] = useState<NotificationPreferences>();
  const [lastRead, setLastRead] = useState<number | null>(null);
  const [pendingRead, setPendingRead] = useState<number | null>(null);
  const [profileLoading, setProfileLoading] = useState(Boolean(uid));
  const [inboxLoading, setInboxLoading] = useState(Boolean(uid));
  const [profileError, setProfileError] = useState(false);
  const [inboxError, setInboxError] = useState(false);
  const [individualReads, setIndividualReads] = useState<Set<string>>(() => new Set());
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [readError, setReadError] = useState<string | null>(null);
  const audienceKey = audience ? JSON.stringify(audience) : null;

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, "users", uid), (snapshot) => {
      const data = snapshot.data();
      const role = normalizeUserRole(data?.role);
      const active = data?.status === "active" || (!data?.status && data?.active === true);
      setAudience(data && role && role !== "guest" && active
        ? { role, portfolios: [...new Set(getAssignedPortfolioIds(data))].sort() }
        : null);
      const preferences = data?.notifications;
      setPushPreferences(current => {
        if (!preferences) return undefined;
        const next = {
          enabled: preferences.enabled !== false,
          ipoAlerts: preferences.ipoAlerts !== false,
          settlementAlerts: preferences.settlementAlerts !== false,
          adminAlerts: preferences.adminAlerts !== false,
        };
        return current?.enabled === next.enabled && current.ipoAlerts === next.ipoAlerts &&
          current.settlementAlerts === next.settlementAlerts && current.adminAlerts === next.adminAlerts ? current : next;
      });
      setLastRead(readTime(data?.lastReadNotificationAt));
      setProfileLoading(false);
      setProfileError(false);
    }, (error) => {
      console.error("Failed to load notification access", error);
      setAudience(null);
      setProfileLoading(false);
      setProfileError(true);
    });
  }, [uid]);

  useEffect(() => {
    if (!uid || !audienceKey) {
      setInbox({ audienceKey: null, items: [] });
      setInboxLoading(false);
      setInboxError(false);
      return;
    }

    const { role, portfolios } = JSON.parse(audienceKey) as NonNullable<typeof audience>;
    const direct = [where("targetType", "==", "users"), where("targets", "array-contains", uid)];
    const roleTargets = [role, role[0].toUpperCase() + role.slice(1), role.toUpperCase()];
    const queries: { filters: QueryConstraint[]; date: "sentAt" | "createdAt" }[] = [
      { filters: [where("targetType", "==", "broadcast")], date: "sentAt" },
      { filters: direct, date: "sentAt" },
      { filters: [where("targetType", "==", "role"), where("targets", "array-contains-any", roleTargets)], date: "sentAt" },
      // Older Deep Dive notifications only have createdAt.
      { filters: direct, date: "createdAt" },
    ];
    for (let i = 0; i < portfolios.length; i += 30) {
      queries.push({
        filters: [where("targetType", "==", "portfolio"), where("targets", "array-contains-any", portfolios.slice(i, i + 30))],
        date: "sentAt",
      });
    }

    const source = collection(db, "notifications");
    const pending = new Set(queries.keys());
    const results = new Map<number, InboxNotification[]>();
    const errors = new Set<number>();
    setInboxLoading(true);
    setInboxError(false);
    setInbox({ audienceKey, items: [] });

    const publish = (index: number) => {
      pending.delete(index);
      const unique = new Map([...results.values()].flatMap(items => items.map(item => [item.id, item] as const)));
      setInbox({ audienceKey, items: [...unique.values()].sort((a, b) => b.sentAt.toMillis() - a.sentAt.toMillis()).slice(0, inboxLimit) });
      setInboxLoading(pending.size > 0);
      setInboxError(errors.size > 0);
    };

    const stops = queries.map(({ filters, date }, index) =>
      onSnapshot(query(source, ...filters, orderBy(date, "desc"), limit(inboxLimit)), (snapshot) => {
        const items = snapshot.docs.flatMap(item => {
          const notification = getNotification(item.id, item.data());
          return notification ? [notification] : [];
        });
        results.set(index, items);
        publish(index);
      }, (error) => {
        console.error("Failed to load notification inbox", error);
        results.delete(index);
        errors.add(index);
        publish(index);
      })
    );
    return () => stops.forEach(stop => stop());
  }, [uid, audienceKey]);

  const readThrough = Math.max(lastRead ?? -Infinity, pendingRead ?? -Infinity);
  const visibleNotifications = audienceKey && inbox.audienceKey === audienceKey ? inbox.items : [];
  const trackedIds = JSON.stringify(visibleNotifications
    .filter(item => item.sentAt.toDate().getTime() > (lastRead ?? -Infinity))
    .map(item => item.id).sort());

  useEffect(() => {
    const ids = JSON.parse(trackedIds) as string[];
    if (!uid || ids.length === 0) {
      setIndividualReads(new Set());
      return;
    }

    const source = collection(db, "users", uid, "notificationReads");
    const snapshots = new Map<number, string[]>();
    const subscriptions: (() => void)[] = [];
    for (let index = 0; index < ids.length; index += 30) {
      subscriptions.push(onSnapshot(query(source, where(documentId(), "in", ids.slice(index, index + 30))), snapshot => {
        snapshots.set(index, snapshot.docs.map(item => item.id));
        if (snapshots.size === Math.ceil(ids.length / 30)) {
          setIndividualReads(new Set([...snapshots.values()].flat()));
        }
      }, error => {
        console.error("Failed to load individual notification read status", error);
        setReadError("Couldn’t load individual read status. Refresh to try again.");
      }));
    }
    return () => subscriptions.forEach(stop => stop());
  }, [uid, trackedIds]);

  const isUnread = (notification: InboxNotification) =>
    notification.sentAt.toDate().getTime() > readThrough &&
    !individualReads.has(notification.id) && !pendingIds.has(notification.id);

  const markAsRead = async (notification: InboxNotification) => {
    if (!uid || !isUnread(notification)) return;

    const { id, sentAt } = notification;
    setPendingIds(current => new Set(current).add(id));
    setReadError(null);
    try {
      await setDoc(doc(db, "users", uid, "notificationReads", id), { sentAt });
      setIndividualReads(current => new Set(current).add(id));
    } catch (error) {
      console.error("Failed to mark notification as read", error);
      setReadError("Couldn’t mark the notification as read. Try again.");
    } finally {
      setPendingIds(current => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const markAllAsRead = async () => {
    const latest = visibleNotifications[0]?.sentAt.toDate().getTime();
    if (!uid || latest === undefined || latest <= readThrough) return;

    setPendingRead(latest);
    setReadError(null);
    try {
      const userRef = doc(db, "users", uid);
      await runTransaction(db, async transaction => {
        const user = await transaction.get(userRef);
        if ((readTime(user.data()?.lastReadNotificationAt) ?? -Infinity) < latest) {
          transaction.update(userRef, { lastReadNotificationAt: new Date(latest).toISOString() });
        }
      });
      setLastRead(current => Math.max(current ?? -Infinity, latest));
    } catch (error) {
      console.error("Failed to mark notifications as read", error);
      setReadError("Couldn’t mark notifications as read. Try again.");
    } finally {
      setPendingRead(current => current === latest ? null : current);
    }
  };

  return (
    <InboxContext.Provider value={{
      notifications: visibleNotifications,
      unreadCount: visibleNotifications.filter(isUnread).length,
      isUnread,
      markAsRead,
      markAllAsRead,
      isLoading: profileLoading || inboxLoading,
      loadError: profileError || inboxError ? "Some notifications couldn’t be loaded." : null,
      readError,
      pushPreferences,
    }}>
      {children}
    </InboxContext.Provider>
  );
}

export function useInAppNotifications() {
  const inbox = useContext(InboxContext);
  if (!inbox) throw new Error("Notification inbox provider is missing.");
  return inbox;
}
