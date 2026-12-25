import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";

const AccessibilityContext = createContext(null);
const STORAGE_KEY = "socialx_accessibility";
export const DEFAULT_ACCESSIBILITY = { textSize: "100", contrast: "standard", motion: "system", underlineLinks: false, largeTargets: false, focusHighlight: false };

export function normalizeAccessibility(value) {
  return {
    textSize: ["100", "112", "125", "150"].includes(value?.textSize) ? value.textSize : "100",
    contrast: value?.contrast === "high" ? "high" : "standard",
    motion: value?.motion === "reduced" ? "reduced" : "system",
    underlineLinks: value?.underlineLinks === true,
    largeTargets: value?.largeTargets === true,
    focusHighlight: value?.focusHighlight === true,
  };
}

function readPreferences() {
  try { return normalizeAccessibility(JSON.parse(localStorage.getItem(STORAGE_KEY))); }
  catch { return { ...DEFAULT_ACCESSIBILITY }; }
}

export function AccessibilityProvider({ children }) {
  const [preferences, setPreferences] = useState(readPreferences);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.textSize = preferences.textSize;
    root.dataset.contrast = preferences.contrast;
    root.dataset.motion = preferences.motion;
    root.dataset.underlineLinks = String(preferences.underlineLinks);
    root.dataset.largeTargets = String(preferences.largeTargets);
    root.dataset.focusHighlight = String(preferences.focusHighlight);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences)); } catch { /* Storage may be unavailable. */ }
  }, [preferences]);

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY) return;
      try { setPreferences(normalizeAccessibility(JSON.parse(event.newValue))); }
      catch { setPreferences({ ...DEFAULT_ACCESSIBILITY }); }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const updatePreference = (key, value) => setPreferences((current) => normalizeAccessibility({ ...current, [key]: value }));
  const resetPreferences = () => setPreferences({ ...DEFAULT_ACCESSIBILITY });
  return <AccessibilityContext.Provider value={{ preferences, updatePreference, resetPreferences }}>
    {children}
  </AccessibilityContext.Provider>;
}

export function useAccessibility() {
  const context = useContext(AccessibilityContext);
  if (!context) throw new Error("useAccessibility must be used within AccessibilityProvider");
  return context;
}
