import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import React from "react";

test("descriptions, captions and transcripts are editable and rendered", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  let cleanup;
  try {
    const { render, fireEvent, screen, waitFor, cleanup: clean } = await import("@testing-library/react");
    cleanup = clean;
    const { default: MediaPicker, MediaAttachment } = await server.ssrLoadModule("/src/components/MediaPicker.jsx");
    const h = React.createElement;
    function Example() {
      const [media, setMedia] = React.useState({ type: "video", url: "https://example.com/video.mp4" });
      return h(React.Fragment, null, h(MediaPicker, { media, onChange: setMedia }), h(MediaAttachment, { media }));
    }
    render(h(Example));
    fireEvent.change(screen.getByLabelText("Description (optional)"), { target: { value: "A person waves" } });
    fireEvent.change(screen.getByLabelText("Transcript (optional)"), { target: { value: "Hello" } });
    assert.ok(screen.getByLabelText("A person waves"));
    assert.ok(screen.getByText("Read transcript"));
    const captions = { size: 50, text: async () => "WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n" };
    fireEvent.change(screen.getByLabelText("Caption file (WebVTT, optional)"), { target: { files: [captions] } });
    await screen.findByText("Captions attached.");
    await waitFor(() => assert.ok(document.querySelector('track[kind="captions"]')));
    fireEvent.click(screen.getByRole("button", { name: "Remove captions" }));
    await waitFor(() => assert.equal(document.querySelector("track"), null));
    fireEvent.change(screen.getByLabelText("Caption file (WebVTT, optional)"), { target: { files: [{ size: 4, text: async () => "bad" }] } });
    await screen.findByRole("alert");
    clean();
    render(h(MediaAttachment, { media: { type: "photo", url: "https://example.com/photo.jpg", description: "A tree" } }));
    assert.ok(screen.getByRole("img", { name: "A tree" }));
    clean();
    const { TagPeoplePicker } = await server.ssrLoadModule("/src/components/PeopleTags.jsx");
    const { default: api } = await server.ssrLoadModule("/src/api/axios.js");
    api.get = async () => ({ data: { users: [{ _id: "alex", username: "alex", displayName: "Alex" }] } });
    function TaggedComposer() {
      const [people, setPeople] = React.useState([]);
      return h(TagPeoplePicker, { people, onChange: setPeople }, (tagAction) =>
        h(MediaPicker, { media: null, onChange: () => {}, compactActions: true, extraActions: tagAction }));
    }
    render(h(TaggedComposer));
    const tag = screen.getByRole("button", { name: "Tag" });
    assert.equal(tag.parentElement.contains(screen.getByRole("button", { name: "Add photo" })), true);
    fireEvent.click(tag);
    assert.equal(tag.getAttribute("aria-expanded"), "true");
    fireEvent.change(screen.getByLabelText("Search people to tag"), { target: { value: "al" } });
    fireEvent.click(await screen.findByRole("button", { name: /Alex.*@alex/ }));
    assert.ok(screen.getByRole("button", { name: "Remove tag for alex" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove tag for alex" }));
    assert.equal(screen.queryByRole("button", { name: "Remove tag for alex" }), null);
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
