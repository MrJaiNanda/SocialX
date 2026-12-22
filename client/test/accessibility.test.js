import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";
import { handleTabListKeyDown, preferredScrollBehavior } from "../src/utils/accessibility.js";

test("keyboard tabs, dialog focus, and reduced-motion preferences", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  let cleanup;
  try {
    const { render, fireEvent, screen, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const { default: ModalDialog } = await server.ssrLoadModule("/src/components/ModalDialog.jsx");
    let closed = 0;
    const h = React.createElement;
    function Example() {
      const [open, setOpen] = React.useState(false);
      const [selected, setSelected] = React.useState(0);
      return h(React.Fragment, null,
        h("div", { role: "tablist", onKeyDown: handleTabListKeyDown },
          [0, 1, 2].map((n) => h("button", { key: n, role: "tab", tabIndex: selected === n ? 0 : -1,
            "aria-selected": selected === n, onClick: () => setSelected(n) }, `Tab ${n}`))),
        h("button", { onClick: () => setOpen(true) }, "Open dialog"),
        open && h(ModalDialog, { labelledBy: "dialog-title", onClose: () => { closed++; setOpen(false); } },
          h("h2", { id: "dialog-title" }, "Example"), h("button", null, "First"), h("button", null, "Last")));
    }
    render(h(Example));
    screen.getByRole("tab", { name: "Tab 0" }).focus();
    fireEvent.keyDown(document.activeElement, { key: "ArrowLeft" });
    assert.equal(document.activeElement.textContent, "Tab 2");
    assert.equal(document.activeElement.getAttribute("aria-selected"), "true");
    fireEvent.keyDown(document.activeElement, { key: "Home" });
    assert.equal(document.activeElement.textContent, "Tab 0");
    fireEvent.keyDown(document.activeElement, { key: "End" });
    assert.equal(document.activeElement.textContent, "Tab 2");
    const opener = screen.getByRole("button", { name: "Open dialog" });
    opener.focus();
    fireEvent.click(opener);
    assert.equal(document.activeElement.textContent, "First");
    fireEvent.keyDown(document.activeElement, { key: "Tab", shiftKey: true });
    assert.equal(document.activeElement.textContent, "Last");
    fireEvent.keyDown(document.activeElement, { key: "Tab" });
    assert.equal(document.activeElement.textContent, "First");
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    assert.equal(closed, 1);
    assert.equal(document.activeElement === opener, true);
    assert.equal(screen.queryByRole("dialog"), null);
    window.matchMedia = () => ({ matches: true });
    assert.equal(preferredScrollBehavior(), "auto");
    window.matchMedia = () => ({ matches: false });
    assert.equal(preferredScrollBehavior(), "smooth");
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
