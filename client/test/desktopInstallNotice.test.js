import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";

test("desktop install notice supports help, installation, dismissal and mobile exclusion", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://example.test/SocialX/", pretendToBeVisual: true,
  });
  Object.defineProperty(dom.window.navigator, "userAgent", { configurable: true, value: "Chrome/130.0 Safari/537.36" });
  let desktop = true;
  let standalone = false;
  const changes = new Map();
  dom.window.matchMedia = (query) => ({
    matches: query.includes("standalone") ? standalone : desktop,
    addEventListener: (_, handler) => changes.set(query, handler),
    removeEventListener: () => changes.delete(query),
  });
  const previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  let cleanup;
  try {
    const { render, screen, fireEvent, act, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const { InstallProvider } = await server.ssrLoadModule("/src/context/InstallContext.jsx");
    const { default: Notice } = await server.ssrLoadModule("/src/components/DesktopInstallNotice.jsx");
    const mount = () => render(React.createElement(InstallProvider, null, React.createElement(Notice)));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "How to install" }));
    assert.ok(screen.getByText(/Cast, save, and share/));
    let prompted = 0;
    const event = new dom.window.Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => { prompted++; };
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    act(() => { dom.window.dispatchEvent(event); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Install app" })); });
    assert.equal(prompted, 1);
    assert.equal(Boolean(screen.queryByRole("complementary", { name: "Install SocialX" })), false);
    clean();
    localStorage.clear();
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    clean();
    mount();
    assert.equal(Boolean(screen.queryByRole("button", { name: "How to install" })), false);
    clean();
    localStorage.clear();
    desktop = false;
    mount();
    assert.equal(Boolean(screen.queryByRole("button", { name: "How to install" })), false);
    clean();
    desktop = true;
    standalone = true;
    mount();
    assert.equal(Boolean(screen.queryByRole("button", { name: "How to install" })), false);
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
