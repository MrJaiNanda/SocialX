import { createContext, useContext, useEffect, useState } from "react";

const InstallContext = createContext(null);

export function InstallProvider({ children }) {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() =>
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true);

  useEffect(() => {
    const handlePrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      try { localStorage.setItem("socialx_install_notice_dismissed", "1"); } catch {}
    };
    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return "unavailable";
    try {
      await installPrompt.prompt();
      return (await installPrompt.userChoice).outcome;
    } finally {
      setInstallPrompt(null);
    }
  };

  return <InstallContext.Provider value={{ installPrompt, isInstalled, install }}>{children}</InstallContext.Provider>;
}

export const useInstall = () => useContext(InstallContext);
