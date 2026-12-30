import assert from "node:assert/strict";
import test from "node:test";
import {
  readLayout,
  mergeLayout,
  syncLayout,
  portable,
} from "../src/core/serverLayout.js";

const layout = (...urls) =>
  readLayout({
    version: 1,
    servers: urls.map((url) => ({ url })),
    folders: [],
  });

test("a first import combines servers without transferring credentials or DM routing", () => {
  const given = readLayout({
    version: 1,
    servers: [{ url: "chat.example", session_token: "secret" }],
    folders: [],
  });
  assert.deepEqual(
    mergeLayout(given, layout("here.example")),
    layout("chat.example", "here.example"),
  );
  assert.throws(() => layout("dms.originchats.com"));
  assert.throws(() => layout("someone@host"));
});

test("an unapproved address pauses sync and never replaces local state", async () => {
  let local = layout("a");
  const sync = syncLayout({
    local: () => local,
    enabled: () => true,
    shareable: portable,
    apply: (value) => {
      local = value;
    },
    importLocal: async () => true,
    confirm: async () => false,
    load: async () => ({ exists: true, revision: "new", value: layout("b") }),
    save: async () => assert.fail("unexpected write"),
    failed: (e) => assert.fail(e),
    mark: () => {},
  });
  await sync.refresh();
  assert.deepEqual(local, layout("a"));
});
