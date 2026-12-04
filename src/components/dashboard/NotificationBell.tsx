import { useState, useRef, useEffect, useId } from "react";
import { Bell, AlertTriangle, Shield, CheckCircle, Info, ChevronDown, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useInAppNotifications } from "../../hooks/useInAppNotifications";
import type { NotificationCategory } from "../../types/notification";

interface NotificationBellProps {
  basePath: string;
  insideMenu?: boolean;
  onNavigate?: () => void;
}

export default function NotificationBell({ basePath, insideMenu = false, onNavigate }: NotificationBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { notifications, unreadCount, markAllAsRead, isLoading, loadError, readError } = useInAppNotifications();
  const preview = notifications.slice(0, 5);
  const mobilePreviewId = useId();
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (insideMenu) return;
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [insideMenu]);

  const getIcon = (category: NotificationCategory) => {
    switch (category) {
      case "ipoAlerts":
        return <Info className="h-5 w-5 text-blue-400" />;
      case "settlementAlerts":
        return <CheckCircle className="h-5 w-5 text-green-400" />;
      case "adminAlerts":
        return <AlertTriangle className="h-5 w-5 text-amber-400" />;
      default:
        return <Shield className="h-5 w-5 text-ledger-primary" />;
    }
  };

  const handleMarkAllAsRead = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await markAllAsRead();
  };

  const getTimeAgo = (date: Date) => {
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    let interval = seconds / 31536000;
    if (interval > 1) return Math.floor(interval) + "y ago";
    interval = seconds / 2592000;
    if (interval > 1) return Math.floor(interval) + "mo ago";
    interval = seconds / 86400;
    if (interval > 1) return Math.floor(interval) + "d ago";
    interval = seconds / 3600;
    if (interval > 1) return Math.floor(interval) + "h ago";
    interval = seconds / 60;
    if (interval > 1) return Math.floor(interval) + "m ago";
    return Math.floor(seconds) + "s ago";
  };

  if (insideMenu) {
    return (
      <div className="phone-inbox-preview">
        <button type="button" className="phone-menu-link"
          aria-label={unreadCount ? `Notifications preview (${unreadCount} unread)` : "Notifications preview"}
          aria-controls={mobilePreviewId} aria-expanded={isOpen} onClick={() => setIsOpen(open => !open)}>
          <Bell size={19} aria-hidden="true" />
          <span>Notifications preview</span>
          {unreadCount > 0 && <small>{unreadCount}</small>}
          <ChevronDown size={16} aria-hidden="true" className={isOpen ? "rotate-180" : undefined} />
        </button>
        <div id={mobilePreviewId} className="phone-inbox-preview-content" hidden={!isOpen}>
          {(loadError || readError) && (
            <p role="status" className="text-ledger-amber">{readError || loadError}</p>
          )}
          {preview.length ? (
            <ul>
              {preview.slice(0, 3).map((item) => (
                <li key={item.id}>
                  <span>{item.title}</span>
                  <small>{getTimeAgo(item.sentAt.toDate())}</small>
                </li>
              ))}
            </ul>
          ) : !loadError && (
            <p role="status">{isLoading ? "Loading notifications…" : "You’re all caught up."}</p>
          )}
          <div className="phone-inbox-preview-actions">
            <Link to={`${basePath}/notifications`} onClick={onNavigate}>
              View All Notifications <ChevronRight size={14} aria-hidden="true" />
            </Link>
            {unreadCount > 0 && <button type="button" onClick={handleMarkAllAsRead}>Mark all as read</button>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="xl:relative" ref={dropdownRef}>
      <button
        type="button"
        aria-label={unreadCount ? `Notifications (${unreadCount} unread)` : "Notifications"}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
        className="relative p-2 text-ledger-text-secondary hover:text-white transition-colors rounded-full hover:bg-white/5"
      >
        <Bell className="h-6 w-6" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-[#0d1117]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 mt-2 w-96 overflow-hidden rounded-xl border border-ledger-line bg-[#151a20] shadow-2xl shadow-black/50 max-xl:right-4 max-xl:top-full max-xl:flex max-xl:max-h-[calc(100dvh-6rem)] max-xl:max-w-[calc(100%-2rem)] max-xl:flex-col">
          <div className="flex items-center justify-between max-xl:shrink-0 max-xl:flex-wrap max-xl:gap-2 border-b border-ledger-line bg-white/[0.02] p-4">
            <h3 className="font-semibold text-white">Notifications</h3>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="text-xs text-ledger-primary hover:text-ledger-primary/80 transition-colors font-medium"
              >
                Mark all as read
              </button>
            )}
          </div>

          {(loadError || readError) && (
            <p role="status" className="px-4 py-2 text-xs text-ledger-amber">{readError || loadError}</p>
          )}
          <div className="max-h-[60vh] overflow-y-auto custom-scrollbar max-xl:min-h-0 max-xl:[overflow-wrap:anywhere]">
            {isLoading && preview.length === 0 ? (
              <p role="status" className="p-4 text-center text-sm text-ledger-gray">Loading notifications…</p>
            ) : preview.length === 0 ? (
              <div className="p-8 text-center text-ledger-text-secondary flex flex-col items-center">
                <Bell className="h-8 w-8 mb-3 opacity-20" />
                <p className="text-sm">{loadError ? "Open the inbox to try again." : "You're all caught up!"}</p>
              </div>
            ) : (
              <div className="divide-y divide-ledger-line/50">
                {preview.map((notif) => (
                  <div key={notif.id} className="p-4 hover:bg-white/[0.02] transition-colors flex gap-4">
                    <div className="mt-1 flex-shrink-0">
                      {getIcon(notif.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-white mb-0.5 truncate">
                        {notif.title}
                      </p>
                      <p className="text-sm text-ledger-text-secondary line-clamp-2 leading-snug">
                        {notif.body}
                      </p>
                      <p className="text-xs text-ledger-text-secondary/60 mt-2">
                        {notif.sentAt ? getTimeAgo(notif.sentAt.toDate()) : "Just now"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-ledger-line bg-white/[0.02] p-3 max-xl:shrink-0">
            <Link
              to={`${basePath}/notifications`}
              onClick={() => { setIsOpen(false); onNavigate?.(); }}
              className="block w-full text-center text-sm text-ledger-primary hover:text-white transition-colors font-medium py-1"
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
