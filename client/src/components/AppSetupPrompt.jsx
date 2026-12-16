import { useEffect, useState } from "react";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";

const decodeVapidKey = (key) => {
  const padded = key + "=".repeat((4 - (key.length % 4)) % 4);
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

export default function AppSetupPrompt() {
  const { user } = useAuth();
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [iosDevice, setIosDevice] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState("default");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    setIsInstalled(standalone);
    const iosDevice = /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
      (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
    setIosDevice(iosDevice);
    if ("Notification" in window) setNotificationPermission(Notification.permission);

    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!user || !("serviceWorker" in navigator) || !("PushManager" in window)) return undefined;

    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (active) setNotificationsEnabled(Boolean(subscription));
      })
      .catch((subscriptionError) => {
        console.error("Could not check SocialX push subscription:", subscriptionError);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const handleInstall = async () => {
    if (!installPrompt) {
      setShowIosHelp((visible) => !visible);
      return;
    }

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallPrompt(null);
  };

  const handleEnableNotifications = async () => {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setError("Push notifications are not supported by this browser.");
      return;
    }

    setWorking(true);
    setError("");
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission !== "granted") return;

      const { data } = await api.get("/notifications/push/config");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(data.publicKey),
      });
      await api.post("/notifications/push/subscription", subscription.toJSON());
      setNotificationsEnabled(true);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        requestError.message ||
        "Could not enable push notifications."
      );
    } finally {
      setWorking(false);
    }
  };

  const handleDisableNotifications = async () => {
    setWorking(true);
    setError("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api.delete("/notifications/push/subscription", {
          data: subscription.toJSON(),
        });
        await subscription.unsubscribe();
      }
      setNotificationsEnabled(false);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not disable push notifications.");
    } finally {
      setWorking(false);
    }
  };

  if (!user) return null;
  const canInstall = Boolean(installPrompt) || iosDevice;
  const notificationsRequireInstall = iosDevice && !isInstalled;
  const canNotify = "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    !notificationsRequireInstall;
  if ((!canInstall || isInstalled) && !canNotify) return null;

  return (
    <section className="mb-4 rounded-2xl border border-brand/20 bg-gradient-to-br from-brand-light to-surface p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-bold text-ink">SocialX, wherever you are</h2>
          <p className="mt-1 text-sm text-subtext">
            Install the app and get updates from people you follow.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          {canInstall && !isInstalled && (
            <button
              type="button"
              onClick={handleInstall}
              className="min-h-10 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              {installPrompt ? "Install app" : "How to install"}
            </button>
          )}
          {canNotify && (
            <button
              type="button"
              onClick={notificationsEnabled ? handleDisableNotifications : handleEnableNotifications}
              disabled={working || notificationPermission === "denied"}
              className="min-h-10 rounded-full border border-brand px-4 text-sm font-semibold text-brand hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
            >
              {working
                ? "Please wait..."
                : notificationsEnabled
                  ? "Notifications on"
                  : notificationPermission === "denied"
                    ? "Allow in browser settings"
                    : "Enable notifications"}
            </button>
          )}
        </div>
      </div>
      {showIosHelp && iosDevice && (
        <p className="mt-3 text-sm text-subtext">
          In Safari, tap Share, then <strong>Add to Home Screen</strong>. Open SocialX from its new home-screen icon to receive notifications.
        </p>
      )}
      {notificationsRequireInstall && (
        <p className="mt-3 text-sm text-subtext">
          Install SocialX to your iPhone or iPad home screen first, then enable notifications from the installed app.
        </p>
      )}
      {notificationPermission === "denied" && (
        <p className="mt-3 text-sm text-subtext">
          Notifications are blocked for this site. Allow them in your browser’s site settings to turn them on.
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-accent">{error}</p>}
    </section>
  );
}
