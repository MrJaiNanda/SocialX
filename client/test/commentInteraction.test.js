import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

test("comments open, close and reopen with replies and composer", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({
    server: { middlewareMode: true }, appType: "custom",
    plugins: [{
      name: "comment-test-user", enforce: "pre",
      transform(source, path) {
        if (path.endsWith("/components/PostCard.jsx")) {
          return source.replace("const { user } = useAuth();",
            'const user = { id: "viewer", username: "viewer" };');
        }
      },
    }],
  });
  let cleanup;
  try {
    const { default: PostCard } = await server.ssrLoadModule("/src/components/PostCard.jsx");
    const { render, fireEvent, screen, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const post = {
      _id: "example", author: { _id: "author", username: "author" },
      text: "Example post", createdAt: new Date().toISOString(), likes: [],
      comments: [{ _id: "reply", user: { _id: "other", username: "other" }, text: "Example reply" }],
    };
    render(React.createElement(MemoryRouter, null, React.createElement(PostCard, { post })));
    const toggle = screen.getByRole("button", { expanded: false, name: /💬/ });
    assert.equal(screen.queryByPlaceholderText("Write a reply..."), null);
    fireEvent.click(toggle);
    assert.equal(toggle.getAttribute("aria-expanded"), "true");
    assert.ok(screen.getByText("Example reply"));
    assert.ok(screen.getByPlaceholderText("Write a reply..."));
    fireEvent.click(toggle);
    assert.equal(screen.queryByPlaceholderText("Write a reply..."), null);
    fireEvent.click(toggle);
    assert.ok(screen.getByPlaceholderText("Write a reply..."));
    clean();
    const { default: MessageUserButton } = await server.ssrLoadModule("/src/components/MessageUserButton.jsx");
    render(React.createElement(MemoryRouter, null,
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/", element: React.createElement(MessageUserButton, { username: "alex" }) }),
        React.createElement(Route, { path: "/chat/:username", element: React.createElement("p", null, "Chat page") })
      )));
    fireEvent.click(screen.getByRole("link", { name: "Message" }));
    assert.ok(screen.getByText("Chat page"));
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
