import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";

test("chat divider, reaction toggles and grouped activity work in the UI", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/", pretendToBeVisual: true,
  });
  dom.window.matchMedia = () => ({
    matches: true, addEventListener() {}, removeEventListener() {},
  });
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  const previous = new Map();
  const listeners = new Map();
  const socket = {
    connected: true,
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
    },
    off(event, handler) { listeners.get(event)?.delete(handler); },
    emit() {},
  };
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    CustomEvent: dom.window.CustomEvent,
    __chatTestSocket: socket,
    HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({
    server: { middlewareMode: true, hmr: false }, appType: "custom",
    plugins: [{
      name: "chat-activity-test-context", enforce: "pre",
      transform(source, path) {
        if (path.endsWith("/components/ChatDock.jsx")) {
          return source.replace("const { user } = useAuth();", 'const user = useRef({ id: "viewer", username: "viewer" }).current;')
            .replace("const { socket, connected, onlineUserIds } = useSocket();",
              "const socket = globalThis.__chatTestSocket, connected = true, onlineUserIds = new Set();");
        }
        if (path.endsWith("/pages/Notifications.jsx")) {
          return source.replace("const { socket } = useSocket();", "const socket = null;");
        }
      },
    }],
  });
  let cleanup;
  try {
    const { MemoryRouter, Routes, Route } = await import("react-router-dom");
    const { render, fireEvent, screen, within, waitFor, act, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const { default: ChatDock } = await server.ssrLoadModule("/src/components/ChatDock.jsx");
    const { default: Notifications } = await server.ssrLoadModule("/src/pages/Notifications.jsx");
    const { default: api } = await server.ssrLoadModule("/src/api/axios.js");
    const calls = [];
    const now = new Date().toISOString();
    const notifications = ["alex", "sam"].map((name) => ({
      _id: name, type: "like", actor: { _id: name, username: name },
      post: { _id: "post", text: "Post preview" }, createdAt: now, readAt: null,
    }));
    api.get = async (url) => {
      if (url === "/chats/alex") return { data: {
        conversation: { _id: "conversation", peer: { _id: "alex", username: "alex" } },
        messages: [
          { _id: "old", sender: { _id: "viewer" }, text: "Earlier", createdAt: now, readBy: ["viewer"] },
          { _id: "new", sender: { _id: "alex" }, text: "Hello", createdAt: now, readBy: [] },
        ],
      } };
      if (url === "/notifications") return { data: { notifications, unreadCount: 2, page: 1, hasMore: false } };
      return { data: { conversations: [] } };
    };
    let reactions = [];
    api.post = async (url, body) => {
      calls.push({ url, body });
      reactions = reactions.length ? [] : [{ user: "viewer", emoji: body.emoji }];
      return { data: { reactions } };
    };
    api.patch = async (url) => {
      calls.push({ url });
      return { data: { unreadCount: Math.max(0, 2 - calls.filter((call) => call.url.endsWith("/read")).length) } };
    };
    render(React.createElement(MemoryRouter, { initialEntries: ["/chat/alex"] },
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/chat/:username", element: React.createElement(ChatDock, { page: true }) }))));
    await screen.findByText("Hello");
    assert.ok(screen.getByRole("separator", { name: "New messages" }));
    const chooser = screen.getAllByLabelText("Choose reaction")[1];
    fireEvent.click(chooser);
    fireEvent.click(within(chooser.closest("details")).getByRole("button", { name: "React 👍" }));
    await waitFor(() => assert.equal(screen.getByRole("button", { name: "React 👍", pressed: true }).textContent.trim(), "👍 1"));
    assert.equal(calls[0].url, "/chats/alex/messages/new/reaction");
    fireEvent.click(screen.getByRole("button", { name: "React 👍", pressed: true }));
    await waitFor(() => assert.equal(Boolean(screen.queryByRole("button", { name: "React 👍", pressed: true })), false));
    assert.ok(screen.getByRole("separator", { name: "New messages" }));
    act(() => {
      for (const handler of listeners.get("message:reaction") || []) {
        handler({ conversationId: "conversation", messageId: "new", reactions: [{ user: "alex", emoji: "🔥" }] });
      }
    });
    assert.equal(screen.getByRole("button", { name: "React 🔥", pressed: false }).textContent.trim(), "🔥 1");
    api.post = async () => { throw new Error("offline"); };
    fireEvent.click(screen.getByRole("button", { name: "React 🔥", pressed: false }));
    await screen.findByRole("alert");
    assert.equal(screen.getByRole("button", { name: "React 🔥", pressed: false }).textContent.trim(), "🔥 1");
    clean();
    const originalGet = api.get;
    let failChat = true;
    api.get = async (url) => {
      if (url === "/chats/alex" && failChat) {
        throw { response: { data: { message: "Could not load this chat." } } };
      }
      return originalGet(url);
    };
    api.post = async (url) => {
      assert.equal(url, "/chats/alex/messages");
      return { data: { message: {
        _id: "sent", sender: { _id: "viewer" }, text: "Test sent", createdAt: now, readBy: ["viewer"],
      } } };
    };
    render(React.createElement(MemoryRouter, { initialEntries: ["/chat/alex"] },
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/chat/:username", element: React.createElement(ChatDock, { page: true }) }))));
    await screen.findByText("Could not load this chat.");
    fireEvent.change(screen.getByPlaceholderText("Write a message..."), { target: { value: "Test sent" } });
    assert.equal(screen.getByRole("button", { name: "Send" }).disabled, true);
    failChat = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry opening chat" }));
    await waitFor(() => assert.equal(screen.getByRole("button", { name: "Send" }).disabled, false));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Test sent");
    clean();
    api.get = originalGet;
    render(React.createElement(MemoryRouter, null,
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/", element: React.createElement(Notifications) }),
        React.createElement(Route, { path: "/post/:id", element: React.createElement("p", null, "Opened post") }))));
    await screen.findByText(/and 1 other/);
    fireEvent.click(screen.getByRole("button", { name: "liked your post" }));
    await screen.findByText("Opened post");
    assert.ok(calls.some((call) => call.url === "/notifications/alex/read"));
    assert.ok(calls.some((call) => call.url === "/notifications/sam/read"));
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
