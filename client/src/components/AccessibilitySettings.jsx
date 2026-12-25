import { useAccessibility } from "../context/AccessibilityContext.jsx";

export default function AccessibilitySettings() {
  const { preferences, updatePreference, resetPreferences } = useAccessibility();
  return <section aria-labelledby="accessibility-heading" className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6">
    <h2 id="accessibility-heading" className="text-lg font-bold text-ink">Accessibility</h2>
    <p className="mt-1 text-sm text-subtext">Adjust how SocialX looks and moves on this device. Changes apply immediately.</p>
    <div className="mt-4 space-y-5">
      <div>
        <label htmlFor="accessibility-text-size" className="block font-semibold text-ink">Text size</label>
        <select id="accessibility-text-size" value={preferences.textSize}
          onChange={(event) => updatePreference("textSize", event.target.value)}
          className="mt-2 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-ink sm:w-auto">
          <option value="100">Default (100%)</option>
          <option value="112">Larger (112.5%)</option>
          <option value="125">Large (125%)</option>
          <option value="150">Extra large (150%)</option>
        </select>
      </div>
      <div>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <input type="checkbox" checked={preferences.contrast === "high"}
            onChange={(event) => updatePreference("contrast", event.target.checked ? "high" : "standard")}
            className="h-5 w-5 accent-brand" /> Higher contrast
        </label>
        <p className="text-sm text-subtext">Increase the distinction between text, controls and backgrounds.</p>
      </div>
      <div>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <input type="checkbox" checked={preferences.motion === "reduced"}
            onChange={(event) => updatePreference("motion", event.target.checked ? "reduced" : "system")}
            className="h-5 w-5 accent-brand" /> Reduce motion
        </label>
        <p className="text-sm text-subtext">Minimize animations and scrolling effects. When off, SocialX follows your device preference.</p>
      </div>
      <div>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <input type="checkbox" checked={preferences.underlineLinks}
            onChange={(event) => updatePreference("underlineLinks", event.target.checked)}
            className="h-5 w-5 accent-brand" /> Underline links
        </label>
      </div>
      <div>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <input type="checkbox" checked={preferences.largeTargets}
            onChange={(event) => updatePreference("largeTargets", event.target.checked)}
            className="h-5 w-5 accent-brand" /> Larger controls
        </label>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <input type="checkbox" checked={preferences.focusHighlight}
            onChange={(event) => updatePreference("focusHighlight", event.target.checked)}
            className="h-5 w-5 accent-brand" /> Stronger keyboard focus outline
        </label>
      </div>
      <button type="button" onClick={resetPreferences}
        className="min-h-11 rounded-full border border-border px-4 font-semibold text-brand hover:bg-muted">Reset accessibility settings</button>
      <p className="text-sm text-subtext">Keyboard navigation and screen-reader support are always available. Light and dark mode are under Appearance.</p>
    </div>
  </section>;
}
