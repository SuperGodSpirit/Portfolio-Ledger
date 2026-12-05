import { Bell, AlertTriangle, Shield, CheckCircle, Info } from "lucide-react";
import { Link } from "react-router-dom";
import DashboardLayout from "../layouts/DashboardLayout";
import { useInAppNotifications } from "../hooks/useInAppNotifications";
import type { NotificationCategory } from "../types/notification";
import Button from "../components/ui/Button";

interface NotificationsPageProps {
  basePath: string;
}

export default function NotificationsPage({ basePath }: NotificationsPageProps) {
  const { notifications, unreadCount, markAsRead, markAllAsRead, isUnread, isLoading, loadError, readError } = useInAppNotifications();

  const getIcon = (category: NotificationCategory) => {
    switch (category) {
      case "ipoAlerts":
        return <Info className="h-6 w-6 text-blue-400" />;
      case "settlementAlerts":
        return <CheckCircle className="h-6 w-6 text-green-400" />;
      case "adminAlerts":
        return <AlertTriangle className="h-6 w-6 text-amber-400" />;
      default:
        return <Shield className="h-6 w-6 text-ledger-primary" />;
    }
  };

  const formatDateTime = (date: Date) => {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "numeric",
    }).format(date);
  };

  return (
    <DashboardLayout
      title="Notification Center"
      subtitle="Your recent alerts and messages"
      phoneTitle="Inbox"
      basePath={basePath}
      headerRight={
        unreadCount > 0 ? (
          <Button onClick={markAllAsRead} variant="primary">
            Mark all as read
          </Button>
        ) : undefined
      }
    >
      <div className="mb-6 rounded border border-ledger-amber/20 bg-ledger-amber/5 p-4">
        <p className="text-[11px] leading-relaxed text-ledger-amber/90">
          <strong>Important:</strong> Notifications and alerts are provided for convenience only. They do not constitute financial advice, and PaisaFolio accepts no liability for missed deadlines or inaccurate event data.
        </p>
      </div>

      {(loadError || readError) && (
        <p role="status" className="mb-4 text-sm text-ledger-amber">{readError || loadError}</p>
      )}
      <div className="phone-inbox bg-[#151a20] rounded-2xl border border-ledger-line shadow-xl overflow-hidden">
        {isLoading && notifications.length === 0 ? (
          <p role="status" className="p-8 text-center text-sm text-ledger-gray">Loading notifications…</p>
        ) : loadError && notifications.length === 0 ? (
          <p className="p-8 text-center text-sm text-ledger-gray">Refresh the page to try again.</p>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-16 text-ledger-text-secondary max-sm:p-8 max-xl:text-center">
            <div className="h-16 w-16 bg-[#0a0d11] rounded-full flex items-center justify-center border border-ledger-line mb-4">
              <Bell className="h-8 w-8 text-[#8793a3] opacity-50" />
            </div>
            <h3 className="text-xl font-medium text-white mb-2">No notifications yet</h3>
            <p>You're all caught up! New alerts will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-ledger-line">
            {notifications.map((notif) => {
              const unread = isUnread(notif);

              return (
                <div 
                  key={notif.id} 
                  data-unread={unread}
                  className={`flex gap-3 p-4 transition-colors hover:bg-white/[0.02] sm:gap-6 sm:p-6 ${
                    unread ? 'bg-white/[0.01]' : ''
                  }`}
                >
                  <div className="flex-shrink-0 mt-1">
                    {getIcon(notif.category)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="mb-1 flex items-start justify-between gap-4 max-sm:flex-col max-sm:gap-1">
                      <h4 className={`text-lg font-medium xl:truncate ${unread ? 'text-white' : 'text-gray-300'}`}>
                        {notif.title}
                      </h4>
                      <span className="text-sm text-ledger-text-secondary max-xl:shrink-0 xl:whitespace-nowrap">
                        {notif.sentAt ? formatDateTime(notif.sentAt.toDate()) : "Just now"}
                      </span>
                    </div>
                    <p className={`text-sm leading-relaxed ${unread ? 'text-gray-300' : 'text-ledger-text-secondary'}`}>
                      {notif.body}
                    </p>
                    {(notif.link || unread) && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                        {notif.link && (
                          <Link to={notif.link} className="text-sm text-ledger-blue hover:underline">
                            View report
                          </Link>
                        )}
                        {unread && (
                          <>
                            <span className="rounded border border-ledger-primary/30 bg-ledger-primary/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ledger-primary">
                              New
                            </span>
                            <Button type="button" variant="secondary" onClick={() => void markAsRead(notif)}
                              aria-label={`Mark as read: ${notif.title}`}>
                              Mark as read
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
