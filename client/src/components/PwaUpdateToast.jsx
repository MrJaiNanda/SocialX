import { useEffect, useRef, useState } from "react";

export default function PwaUpdateToast() {
  const [waitingWorker, setWaitingWorker] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const reloadOnControllerChange = useRef(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;
    let mounted = true;
    let registration;
    let updateFoundHandler;
    let installingWorker;
    let workerStateHandler;

    const showWaitingWorker = () => {
      if (mounted && registration?.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(registration.waiting);
      }
    };

    const handleControllerChange = () => {
      if (reloadOnControllerChange.current) window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
    navigator.serviceWorker.ready
      .then((readyRegistration) => {
        if (!mounted) return;
        registration = readyRegistration;
        showWaitingWorker();
        updateFoundHandler = () => {
          installingWorker = registration.installing;
          if (!installingWorker) return;
          workerStateHandler = showWaitingWorker;
          installingWorker.addEventListener("statechange", workerStateHandler);
        };
        registration.addEventListener("updatefound", updateFoundHandler);
        return registration.update();
      })
      .catch((error) => {
        console.error("Could not check for SocialX updates:", error);
      });

    return () => {
      mounted = false;
      registration?.removeEventListener("updatefound", updateFoundHandler);
      installingWorker?.removeEventListener("statechange", workerStateHandler);
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    };
  }, []);

  const applyUpdate = () => {
    if (!waitingWorker) return;
    reloadOnControllerChange.current = true;
    setRefreshing(true);
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  if (!waitingWorker) return null;
  return (
    <div role="status" aria-live="polite" className="mx-auto my-2 flex w-[min(32rem,calc(100vw-2rem))] items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-ink shadow-lg">
      <span className="min-w-0 flex-1">New update available.</span>
      <button
        type="button"
        onClick={applyUpdate}
        disabled={refreshing}
        className="shrink-0 rounded-full bg-brand-fill px-3 py-1.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        {refreshing ? "Refreshing..." : "Refresh"}
      </button>
    </div>
  );
}
