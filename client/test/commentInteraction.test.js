import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";

test("comments open, close and reopen with replies and composer", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    localStorage: dom.window.localStorage,
    HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({
    server: { middlewareMode: true, hmr: false }, appType: "custom",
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
    const { MemoryRouter, Routes, Route } = await import("react-router-dom");
    const { default: PostCard } = await server.ssrLoadModule("/src/components/PostCard.jsx");
    const { render, fireEvent, screen, waitFor, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const { default: api } = await server.ssrLoadModule("/src/api/axios.js");
    const requests = [];
    api.get = async (url) => ({ data: url === "/users/search"
      ? { users: [{ _id: "alex-id", username: "alex", displayName: "Alex" }] }
      : { conversations: [{ _id: "chat", peer: { username: "alex" } }] } });
    api.post = async (url, body) => {
      requests.push({ url, body });
      return { data: { comments: [] } };
    };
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
    assert.equal(screen.getAllByRole("button", { name: "Add photo" }).length, 1);
    assert.equal(screen.getAllByRole("button", { name: "Add video" }).length, 1);
    assert.ok(screen.getByRole("button", { name: "Record voice note" }));
    const photoAction = screen.getByRole("button", { name: "Add photo" });
    assert.equal(photoAction.parentElement.contains(screen.getByRole("button", { name: "Record voice note" })), true);
    assert.equal(screen.queryByText("Record voice note"), null);
    fireEvent.click(toggle);
    assert.equal(screen.queryByPlaceholderText("Write a reply..."), null);
    fireEvent.click(toggle);
    assert.ok(screen.getByPlaceholderText("Write a reply..."));
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    assert.ok(screen.getByText("Replying to other"));
    fireEvent.change(screen.getByPlaceholderText("Write a reply..."), { target: { value: "Thread reply" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => assert.equal(requests.length, 1));
    assert.equal(requests[0].body.get("parentId"), "reply");
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    assert.match(screen.getByLabelText("Post link").value, /#\/post\/example$/);
    fireEvent.click(screen.getByRole("button", { name: "Send in chat" }));
    await screen.findByRole("button", { name: "Send to alex" });
    fireEvent.click(screen.getByRole("button", { name: "Send to alex" }));
    await screen.findByText("Shared with alex.");
    assert.equal(requests[1].url, "/chats/alex/messages");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    clean();
    const { default: MessageUserButton } = await server.ssrLoadModule("/src/components/MessageUserButton.jsx");
    render(React.createElement(MemoryRouter, null,
      React.createElement(Routes, null,
        React.createElement(Route, { path: "/", element: React.createElement(MessageUserButton, { username: "alex" }) }),
        React.createElement(Route, { path: "/chat/:username", element: React.createElement("p", null, "Chat page") })
      )));
    fireEvent.click(screen.getByRole("link", { name: "Message" }));
    assert.ok(screen.getByText("Chat page"));
    clean();
    const { MentionTextarea, TagPeoplePicker, TaggedPeople } = await server.ssrLoadModule("/src/components/PeopleTags.jsx");
    function TagExample() {
      const [text, setText] = React.useState("");
      const [people, setPeople] = React.useState([]);
      return React.createElement(React.Fragment, null,
        React.createElement(MentionTextarea, { value: text, onChange: setText, placeholder: "Post text" }),
        React.createElement(TagPeoplePicker, { people, onChange: setPeople }),
        React.createElement(TaggedPeople, { people }));
    }
    render(React.createElement(MemoryRouter, null, React.createElement(TagExample)));
    fireEvent.change(screen.getByPlaceholderText("Post text"), { target: { value: "Hello @al" } });
    fireEvent.click(await screen.findByRole("button", { name: /Alex @alex/ }));
    assert.equal(screen.getByPlaceholderText("Post text").value, "Hello @alex ");
    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    fireEvent.change(screen.getByPlaceholderText("Search people to tag"), { target: { value: "alex" } });
    fireEvent.click(await screen.findByRole("button", { name: /Alex @alex/ }));
    assert.ok(screen.getByRole("link", { name: "@alex" }));
    clean();
    const { default: PostForm } = await server.ssrLoadModule("/src/components/PostForm.jsx");
    const { AuthProvider } = await server.ssrLoadModule("/src/context/AuthContext.jsx");
    let created;
    render(React.createElement(AuthProvider, null,
      React.createElement(PostForm, { onPostCreated: (post) => { created = post; } })));
    fireEvent.change(screen.getByPlaceholderText("What's happening?"), { target: { value: "Hello @alex" } });
    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    fireEvent.blur(screen.getByPlaceholderText("What's happening?"), {
      relatedTarget: screen.getByPlaceholderText("Search people to tag"),
    });
    fireEvent.change(screen.getByPlaceholderText("Search people to tag"), { target: { value: "alex" } });
    fireEvent.click(await screen.findByRole("button", { name: /Alex @alex/ }));
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => assert.equal(requests.at(-1).url, "/posts"));
    assert.equal(requests.at(-1).body.get("text").trim(), "Hello @alex");
    assert.deepEqual(JSON.parse(requests.at(-1).body.get("taggedUsers")), ["alex-id"]);
    clean();
    const { default: BookmarkCollections } = await server.ssrLoadModule("/src/components/BookmarkCollections.jsx");
    const { default: CollectionPicker } = await server.ssrLoadModule("/src/components/CollectionPicker.jsx");
    let collections = [{ _id: "collection", name: "Reading", count: 0, containsPost: false }];
    const collectionCalls = [];
    api.get = async (url) => ({ data: url.endsWith("/posts")
      ? { posts: [], page: 1, hasMore: false } : { collections } });
    api.post = async (url, body) => {
      const collection = { _id: "new", name: body.name, count: 0, containsPost: false };
      collections = [...collections, collection];
      return { data: { collection } };
    };
    api.patch = async (url, body) => {
      collections = collections.map((item) => item._id === "collection" ? { ...item, name: body.name } : item);
    };
    api.put = async (url) => { collectionCalls.push(["put", url]); };
    api.delete = async (url) => {
      collectionCalls.push(["delete", url]);
      if (url.endsWith("/collection")) collections = collections.filter((item) => item._id !== "collection");
    };
    render(React.createElement(MemoryRouter, null, React.createElement(BookmarkCollections)));
    await screen.findByText("Reading");
    fireEvent.change(screen.getByLabelText("Collection name"), { target: { value: "Ideas" } });
    fireEvent.click(screen.getByRole("button", { name: "Create collection" }));
    await screen.findByText("Ideas");
    fireEvent.click(screen.getAllByRole("button", { name: "Rename" })[0]);
    fireEvent.change(screen.getByLabelText("Collection name"), { target: { value: "Articles" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await screen.findByText("Articles");
    fireEvent.click(screen.getByRole("button", { name: /Articles/ }));
    await screen.findByText("No posts in this collection yet.");
    fireEvent.click(screen.getByRole("button", { name: /All collections/ }));
    await screen.findByText("Articles");
    const confirm = window.confirm;
    window.confirm = () => true;
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
    await waitFor(() => assert.equal(Boolean(screen.queryByText("Articles")), false));
    window.confirm = confirm;
    collections = [...collections, { _id: "collection", name: "Articles", count: 0, containsPost: false }];
    collectionCalls.length = 0;
    clean();
    render(React.createElement(CollectionPicker, { postId: "post", onClose() {} }));
    fireEvent.click(await screen.findByRole("button", { name: /Articles/ }));
    await screen.findByRole("button", { name: /Articles.*Added/ });
    fireEvent.click(screen.getByRole("button", { name: /Articles.*Added/ }));
    await waitFor(() => assert.equal(collectionCalls.length, 2));
    assert.deepEqual(collectionCalls.map(([method]) => method), ["put", "delete"]);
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
