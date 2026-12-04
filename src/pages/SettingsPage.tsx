import { useEffect, useState } from "react";
import DashboardLayout from "../layouts/DashboardLayout";
import DisplayNameForm from "../components/auth/DisplayNameForm";
import AppVersion from "../components/ui/AppVersion";
import { useAuth } from "../context/AuthContext";
import { useInAppNotifications } from "../hooks/useInAppNotifications";
import { updateNotificationPreferences, requestNotificationPermission } from "../services/notificationService";
import type { NotificationPreferences } from "../types/user";
import { Bell, BellOff } from "lucide-react";

const SettingsPage = () => {
  const { ledgerUser } = useAuth();
  const { pushPreferences } = useInAppNotifications();
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    enabled: true,
    ipoAlerts: true,
    settlementAlerts: true,
    adminAlerts: true,
  });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    if (pushPreferences) setPreferences(pushPreferences);
  }, [pushPreferences]);

  const handleToggle = (key: keyof NotificationPreferences) => {
    setPreferences((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSave = async () => {
    if (!ledgerUser) return;
    setLoading(true);
    setFeedback(null);
    try {
      const push = preferences.enabled ? requestNotificationPermission(ledgerUser.uid) : Promise.resolve(false);
      const saved = await updateNotificationPreferences(ledgerUser.uid, preferences);
      if (!saved) {
        setFeedback({ error: true, text: "Couldn’t save your preferences. Try again." });
        return;
      }
      const deviceReady = await push;
      setFeedback({ error: false, text: preferences.enabled && !deviceReady
        ? "Preferences saved. Push is unavailable on this device. Alerts still appear in your inbox."
        : preferences.enabled ? "Preferences saved. Push is enabled on this device." : "Push notifications are off. Your inbox is still available." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout title="Settings" subtitle="Manage your preferences" phoneTitle="Settings" headerRight={<AppVersion />}>
      <div className="flex flex-col h-full max-w-4xl mx-auto space-y-6">
        <div className="max-sm:hidden">
          <h1 className="text-3xl font-bold text-gray-900">Settings</h1>
          <p className="mt-2 text-sm text-gray-600">Manage your account and application preferences.</p>
        </div>

        {ledgerUser && (
          <section className="space-y-4 rounded-xl border border-ledger-line bg-ledger-panel p-5 sm:p-6">
            <h2 className="text-xl font-semibold text-white">Profile</h2>
            <div className="max-w-md">
              <DisplayNameForm key={ledgerUser.uid} uid={ledgerUser.uid} currentName={ledgerUser.name} />
            </div>
          </section>
        )}

        <div className="phone-settings bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-xl font-semibold text-gray-800 flex items-center">
              {preferences.enabled ? <Bell className="w-5 h-5 mr-2 text-indigo-600" /> : <BellOff className="w-5 h-5 mr-2 text-gray-400" />}
              Push Notifications
            </h2>
            <p className="text-sm text-gray-500 mt-1">Receive alerts directly to your device.</p>
          </div>

          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-medium text-gray-900">Enable Notifications</h3>
                <p className="text-sm text-gray-500">Master toggle for all push notifications</p>
              </div>
              <button
                type="button"
                className={`${preferences.enabled ? 'bg-indigo-600' : 'bg-gray-200'} relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2`}
                role="switch"
                aria-label="Enable notifications"
                aria-checked={preferences.enabled}
                onClick={() => handleToggle("enabled")}
              >
                <span
                  aria-hidden="true"
                  className={`${preferences.enabled ? 'translate-x-5' : 'translate-x-0'} pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out`}
                />
              </button>
            </div>

            {preferences.enabled && (
              <div className="pl-4 space-y-4 border-l-2 border-gray-100 mt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium text-gray-900">IPO Alerts</h3>
                    <p className="text-sm text-gray-500">Get notified about new IPOs and application deadlines</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="IPO alerts"
                    aria-checked={preferences.ipoAlerts}
                    className={`${preferences.ipoAlerts ? 'bg-indigo-600' : 'bg-gray-200'} relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out`}
                    onClick={() => handleToggle("ipoAlerts")}
                  >
                    <span className={`${preferences.ipoAlerts ? 'translate-x-5' : 'translate-x-0'} pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out`} />
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium text-gray-900">Settlement Alerts</h3>
                    <p className="text-sm text-gray-500">Updates on fund settlements and transfers</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Settlement alerts"
                    aria-checked={preferences.settlementAlerts}
                    className={`${preferences.settlementAlerts ? 'bg-indigo-600' : 'bg-gray-200'} relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out`}
                    onClick={() => handleToggle("settlementAlerts")}
                  >
                    <span className={`${preferences.settlementAlerts ? 'translate-x-5' : 'translate-x-0'} pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out`} />
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium text-gray-900">Admin Alerts</h3>
                    <p className="text-sm text-gray-500">Important system updates and account changes</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Admin alerts"
                    aria-checked={preferences.adminAlerts}
                    className={`${preferences.adminAlerts ? 'bg-indigo-600' : 'bg-gray-200'} relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out`}
                    onClick={() => handleToggle("adminAlerts")}
                  >
                    <span className={`${preferences.adminAlerts ? 'translate-x-5' : 'translate-x-0'} pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out`} />
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 bg-gray-50 p-6">
             {feedback && <p role="status" className={feedback.error ? "text-sm text-red-700" : "text-sm text-gray-600"}>{feedback.text}</p>}
             <button
                onClick={handleSave}
                disabled={loading}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors disabled:opacity-50"
             >
                {loading ? "Saving..." : "Save Settings"}
             </button>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default SettingsPage;
