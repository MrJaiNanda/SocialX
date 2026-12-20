import test from "node:test";
import assert from "node:assert/strict";
import { shouldOpenMessagesSidebar } from "../src/utils/messagesNavigation.js";

test("desktop opens the sidebar and smaller screens keep the page link", () => {
  assert.equal(shouldOpenMessagesSidebar(true, {}), true);
  assert.equal(shouldOpenMessagesSidebar(false, {}), false);
});

test("modified clicks retain normal link behavior", () => {
  for (const key of ["ctrlKey", "metaKey", "shiftKey", "altKey"]) {
    assert.equal(shouldOpenMessagesSidebar(true, { [key]: true }), false);
  }
});
