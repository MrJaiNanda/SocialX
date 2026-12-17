import { useEffect, useState } from "react";

export default function NetworkStatusBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    let dismissTimer;
    const handleOffline = () => {
      window.clearTimeout(dismissTimer);
      setShowBackOnline(false);
      setOnline(false);
    };
    const handleOnline = () => {
      setOnline(true);
      setShowBackOnline(true);
      window.clearTimeout(dismissTimer);
      dismissTimer = window.setTimeout(() => setShowBackOnline(false), 3000);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearTimeout(dismissTimer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (!online) {
    return (
      <div role="status" aria-live="polite" className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950 dark:bg-amber-950 dark:text-amber-100">
        You&apos;re offline — changes may not save.
      </div>
    );
  }

  if (!showBackOnline) return null;
  return (
    <div role="status" aria-live="polite" className="bg-emerald-100 px-4 py-2 text-center text-sm font-medium text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
      Back online.
    </div>
  );
}
