import { useEffect, useState } from "react";
import { useInstall } from "../context/InstallContext.jsx";

const dismissedKey = "socialx_install_notice_dismissed";

function readDismissed() {
  try { return localStorage.getItem(dismissedKey) === "1"; }
  catch { return false; }
}

export default function DesktopInstallNotice() {
  const { installPrompt, isInstalled, install } = useInstall();
  const [desktop, setDesktop] = useState(false);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [help, setHelp] = useState(false);
  const [error, setError] = useState("");
  const agent = window.navigator.userAgent;
  const edge = /Edg\//i.test(agent);
  const safari = /Safari\//i.test(agent) && !/Chrome|Chromium|Edg\//i.test(agent);
  const supportedBrowser = /Chrome\/|Chromium\/|Edg\//i.test(agent) || safari;

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => {
      const mobile = /android|iphone|ipad|ipod|mobile/i.test(window.navigator.userAgent) ||
        (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
      setDesktop(query.matches && !mobile);
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(dismissedKey, "1"); } catch {}
  };

  const handleInstall = async () => {
    if (!installPrompt) { setHelp(true); return; }
    setError("");
    try {
      const outcome = await install();
      if (outcome === "accepted" || outcome === "dismissed") dismiss();
    } catch { setError("Could not open the install prompt. Try the browser menu."); setHelp(true); }
  };

  if (!desktop || dismissed || isInstalled || (!installPrompt && !supportedBrowser)) return null;

  return (
    <aside aria-label="Install SocialX" className="fixed bottom-5 left-5 z-[60] w-80 rounded-2xl border border-border bg-surface p-4 shadow-xl">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-ink">Install SocialX</h2>
          <p className="mt-1 text-sm text-subtext">Open SocialX in its own window from your desktop.</p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss install suggestion"
          className="rounded-full px-2 text-lg text-subtext hover:bg-muted">×</button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => void handleInstall()}
          className="rounded-full bg-brand-fill px-4 py-2 text-sm font-semibold text-white">
          {installPrompt ? "Install app" : "How to install"}
        </button>
        <button type="button" onClick={dismiss} className="text-sm text-subtext">Not now</button>
      </div>
      {help && <p className="mt-3 text-sm text-subtext">
        {edge ? "Open the browser menu, then Apps → Install this site as an app."
          : safari ? "In Safari on Mac, choose File → Add to Dock."
            : "Open the browser menu, then Cast, save, and share → Install page as app."}
      </p>}
      {error && <p role="alert" className="mt-2 text-sm text-accent">{error}</p>}
    </aside>
  );
}
