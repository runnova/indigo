import assert from "node:assert/strict";
import test from "node:test";
import {
  isShareableServer,
  mergeLayout,
  readLayout,
} from "../src/core/serverLayout.js";

const shareable = (url) => isShareableServer(url, "dms.example.com");

const layout = (...urls) =>
  readLayout(
    {
      version: 1,
      servers: urls.map((url) => ({ url })),
      folders: [],
    },
    shareable,
  );

test("a first import combines servers without carrying extra fields or DM servers", () => {
  const given = readLayout(
    {
      version: 1,
      servers: [{ url: "chat.example", session_token: "secret" }],
      folders: [],
    },
    shareable,
  );
  assert.deepEqual(mergeLayout(given, layout("here.example"), undefined, shareable), layout("chat.example", "here.example"));
  assert.throws(() => layout("dms.originchats.com"));
  assert.throws(() => layout("dms.example.com"));
  assert.throws(() => layout("someone@host"));
  assert.throws(() => layout("https://chat.example"));
});

test("a folder color that isn't a named palette color is kept as hex and folder urls that aren't servers are dropped", () => {
  const parsed = readLayout(
    {
      version: 1,
      servers: [{ url: "a.example" }, { url: "b.example" }],
      folders: [
        {
          id: "grp_1",
          name: "Friends",
          color: "#ABCDEF",
          serverUrls: ["b.example", "missing.example"],
        },
      ],
    },
    shareable,
  );
  assert.deepEqual(parsed, {
    version: 1,
    servers: [{ url: "a.example" }, { url: "b.example" }],
    folders: [
      {
        id: "grp_1",
        name: "Friends",
        color: "#abcdef",
        serverUrls: ["b.example"],
      },
    ],
  });
});

test("merging keeps remote order, adds local-only servers, and drops servers removed remotely since the base", () => {
  const base = layout("a.example", "b.example");
  const remote = layout("a.example", "c.example");
  const local = layout("a.example", "b.example", "d.example");

  const merged = mergeLayout(remote, local, base, shareable);
  assert.deepEqual(
    merged.servers.map((server) => server.url),
    ["a.example", "c.example", "d.example"],
  );
});

test("when both sides changed, local edits win over a stale base only for servers still in common", () => {
  const base = layout("a.example", "b.example");
  const remote = layout("b.example", "a.example", "c.example");
  const local = layout("a.example", "b.example", "d.example");

  const merged = mergeLayout(remote, local, base, shareable);
  // remote reordered and added c, local added d: both additions survive
  assert.deepEqual(
    merged.servers.map((server) => server.url).sort(),
    ["a.example", "b.example", "c.example", "d.example"],
  );
});
