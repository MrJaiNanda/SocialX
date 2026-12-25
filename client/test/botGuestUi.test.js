import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";

test("bot badge is visible only for automated accounts and auth gate opens for guests", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://example.test/",
  });
  const previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    localStorage: dom.window.localStorage,
    HTMLElement: dom.window.HTMLElement,
    CustomEvent: dom.window.CustomEvent,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  let cleanup;
  try {
    const { render, screen, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const { default: BotBadge } = await server.ssrLoadModule("/src/components/BotBadge.jsx");

    const { rerender } = render(React.createElement(BotBadge, { isBot: false, botLabel: "" }));
    assert.equal(screen.queryByLabelText("Automated SocialX account"), null);

    rerender(React.createElement(BotBadge, { isBot: true, botLabel: "Automated · Tech News" }));
    assert.ok(screen.getByLabelText("Automated SocialX account"));
    assert.ok(screen.getByText("Automated · Tech News"));

    let gateDetail = null;
    dom.window.addEventListener("socialx-auth-gate", (event) => {
      gateDetail = event.detail;
    });
    const { requireAuthAction } = await server.ssrLoadModule("/src/utils/authGate.js");
    window.socialxUser = false;
    requireAuthAction("like posts");
    assert.equal(gateDetail.actionLabel, "like posts");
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
