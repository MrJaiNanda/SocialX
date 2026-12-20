import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import React from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

test("an open comment panel renders replies and the attachment picker", async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    plugins: [{
      name: "comment-panel-test-state",
      enforce: "pre",
      transform(source, path) {
        if (!path.endsWith("/components/PostCard.jsx")) return null;
        return source
          .replace("const { user } = useAuth();", 'const user = { id: "viewer", username: "viewer" };')
          .replace("const [showComments, setShowComments] = useState(false);",
            "const [showComments, setShowComments] = useState(true);");
      },
    }],
  });
  try {
    const { default: PostCard } = await server.ssrLoadModule("/src/components/PostCard.jsx");
    const post = {
      _id: "example", author: { _id: "author", username: "author" },
      text: "Example post", createdAt: new Date().toISOString(), likes: [],
      comments: [{ _id: "reply", user: { _id: "other", username: "other" }, text: "Example reply" }],
    };
    const html = renderToString(React.createElement(MemoryRouter, null,
      React.createElement(PostCard, { post })));
    assert.match(html, /Example reply/);
    assert.match(html, /Write a reply/);
    assert.match(html, /aria-expanded="true"/);
  } finally {
    await server.close();
  }
});
