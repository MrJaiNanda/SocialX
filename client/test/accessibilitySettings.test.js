import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";

test("accessibility settings apply, persist, synchronize and reset", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  let cleanup;
  try {
    const { render, fireEvent, screen, cleanup: clean, act } = await import("@testing-library/react");
    cleanup = clean;
    const { AccessibilityProvider } = await server.ssrLoadModule("/src/context/AccessibilityContext.jsx");
    const { default: AccessibilitySettings } = await server.ssrLoadModule("/src/components/AccessibilitySettings.jsx");
    const app = React.createElement(AccessibilityProvider, null, React.createElement(AccessibilitySettings));
    render(app);
    fireEvent.change(screen.getByLabelText("Text size"), { target: { value: "125" } });
    fireEvent.click(screen.getByLabelText("Higher contrast"));
    fireEvent.click(screen.getByLabelText("Reduce motion"));
    fireEvent.click(screen.getByLabelText("Underline links"));
    assert.equal(document.documentElement.dataset.textSize, "125");
    assert.equal(document.documentElement.dataset.contrast, "high");
    assert.equal(document.documentElement.dataset.motion, "reduced");
    assert.equal(document.documentElement.dataset.underlineLinks, "true");
    clean();
    render(app);
    assert.equal(screen.getByLabelText("Text size").value, "125");
    act(() => window.dispatchEvent(new window.StorageEvent("storage", { key: "socialx_accessibility",
      newValue: JSON.stringify({ textSize: "150", contrast: "standard" }) })));
    assert.equal(document.documentElement.dataset.textSize, "150");
    fireEvent.click(screen.getByRole("button", { name: "Reset accessibility settings" }));
    assert.equal(document.documentElement.dataset.textSize, "100");
    assert.equal(document.documentElement.dataset.contrast, "standard");
    assert.equal(JSON.parse(localStorage.getItem("socialx_accessibility")).motion, "system");
  } finally {
    cleanup?.();
    await server.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
