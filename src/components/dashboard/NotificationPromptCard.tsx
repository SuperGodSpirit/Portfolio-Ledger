import React, { useState, useEffect } from "react";
import { Bell } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useInAppNotifications } from "../../hooks/useInAppNotifications";
import { requestNotificationPermission } from "../../services/notificationService";

const NotificationPromptCard: React.FC = () => {
  const { ledgerUser } = useAuth();
  const { pushPreferences } = useInAppNotifications();
  const [isVisible, setIsVisible] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setIsVisible(Boolean(ledgerUser && import.meta.env.VITE_FIREBASE_VAPID_KEY && "Notification" in window &&
      Notification.permission === "default" && pushPreferences?.enabled !== false));
  }, [ledgerUser, pushPreferences?.enabled]);

  const handleEnable = async () => {
    if (!ledgerUser) return;
    setLoading(true);
    const granted = await requestNotificationPermission(ledgerUser.uid);
    setLoading(false);
    if (granted) {
      setIsVisible(false);
    } else {
      setFeedback("Push is unavailable on this device. Alerts still appear in your inbox.");
    }
  };

  if (!isVisible) return null;

  return (
    <div className="phone-notification-prompt bg-gradient-to-r from-indigo-50 to-blue-50 border border-indigo-100 rounded-xl p-6 shadow-sm mb-6 flex flex-col sm:flex-row items-center justify-between gap-4">
      <div className="flex items-start gap-4">
        <div className="bg-indigo-100 p-3 rounded-full flex-shrink-0">
          <Bell className="w-6 h-6 text-indigo-600" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-gray-900">Enable Notifications</h3>
          <p className="text-sm text-gray-600 mt-1">
            Get IPO alerts, settlement reminders, and account updates directly to your device.
          </p>
          {feedback && <p role="status" className="mt-2 text-sm text-gray-600">{feedback}</p>}
        </div>
      </div>
      <button
        onClick={handleEnable}
        disabled={loading}
        className="whitespace-nowrap px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
      >
        {loading ? "Enabling..." : "Enable Notifications"}
      </button>
    </div>
  );
};

export default NotificationPromptCard;
