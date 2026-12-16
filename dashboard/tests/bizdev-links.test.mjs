// Unit tests for New Biz → Links + files links: the code shared by the dashboard panel and the assistant tools.
// A small in-memory stand-in for the settings table shows exactly which rows are written. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { addBizLink, normalizeUrl, readBizLinks, removeBizLink, updateBizLink } from "../lib/bizdev-links.ts";

/** Just enough of the Supabase client for the settings table. */
function fakeDb(rows) {
  const store = new Map(Object.entries(structuredClone(rows)));
  const writes = [];
  return {
    store, writes,
    from(table) {
      assert.equal(table, "settings", "only the settings table is used");
      return {
        select: () => ({ eq: (_col, key) => ({ maybeSingle: async () => ({ data: store.has(key) ? { value: structuredClone(store.get(key)) } : null, error: null }) }) }),
        upsert: async (row) => { writes.push(row.key); store.set(row.key, structuredClone(row.value)); return { error: null }; },
      };
    },
  };
}
const FILES = [{ id: "f1", project_id: "bizdev", name: "Deck.pdf", drive_file_id: "abc123abc123", url: "https://drive.google.com/file/d/abc123abc123/view", mime: "application/pdf", size: 1000, created_at: "2026-12-16T00:00:00Z" }];
const start = () => fakeDb({
  bizdev_links: [{ label: "Pitch deck", url: "https://example.com/deck" }, { label: "", url: "https://vimeo.com/123" }],
  bizdev_files: FILES, bizdev_files_folder: "folder-xyz", timezone: "America/Chicago",
});

test("web addresses are tidied the way the panel does it", () => {
  assert.equal(normalizeUrl("paragraphfilms.com"), "https://paragraphfilms.com/");
  assert.equal(normalizeUrl(" https://a.com/x?y=1 "), "https://a.com/x?y=1");
  for (const bad of ["", "not a link", "javascript:alert(1)", "ftp://a.com", "localhost"]) assert.equal(normalizeUrl(bad), null, bad);
});

test("adding keeps the existing links and touches nothing but the links row", async () => {
  const db = start();
  const r = await addBizLink(db, "example.org/brief", "  Brief  ");
  assert.deepEqual(r.link, { label: "Brief", url: "https://example.org/brief" });
  assert.deepEqual((await readBizLinks(db)).map((l) => l.url), ["https://example.com/deck", "https://vimeo.com/123", "https://example.org/brief"]);
  assert.deepEqual(db.writes, ["bizdev_links"]);
  assert.deepEqual(db.store.get("bizdev_files"), FILES);
  assert.equal(db.store.get("bizdev_files_folder"), "folder-xyz");
});

test("adding refuses duplicates, non-addresses and a full list, without writing", async () => {
  const db = start();
  assert.match((await addBizLink(db, "https://example.com/deck")).error, /already on the list/);
  assert.match((await addBizLink(db, "nope")).error, /doesn't look like a web address/);
  const full = fakeDb({ bizdev_links: Array.from({ length: 100 }, (_, i) => ({ label: "", url: `https://a.com/${i}` })) });
  assert.match((await addBizLink(full, "https://b.com")).error, /already 100 links/);
  assert.deepEqual([...db.writes, ...full.writes], []);
});

test("the first link starts the list when there is none yet", async () => {
  const db = fakeDb({});
  await addBizLink(db, "https://first.com", "First");
  assert.deepEqual(db.store.get("bizdev_links"), [{ label: "First", url: "https://first.com/" }]);
});

test("editing renames or moves a link in place", async () => {
  const db = start();
  let r = await updateBizLink(db, "https://vimeo.com/123", { label: "Reel" });
  assert.deepEqual(r.links[1], { label: "Reel", url: "https://vimeo.com/123" });
  r = await updateBizLink(db, "https://vimeo.com/123", { url: "vimeo.com/456" });
  assert.deepEqual(r.links.map((l) => l.url), ["https://example.com/deck", "https://vimeo.com/456"]);
  assert.equal(r.links[1].label, "Reel");
  r = await updateBizLink(db, "https://example.com/deck", { label: "" });
  assert.equal(r.links[0].label, "");
  assert.deepEqual(db.store.get("bizdev_files"), FILES);
});

test("editing refuses an unknown link, a bad address or a clash, without writing", async () => {
  const db = start();
  assert.match((await updateBizLink(db, "https://nowhere.com", { label: "x" })).error, /No link/);
  assert.match((await updateBizLink(db, "https://vimeo.com/123", { url: "bad" })).error, /doesn't look like/);
  assert.match((await updateBizLink(db, "https://vimeo.com/123", { url: "https://example.com/deck" })).error, /already on the list/);
  assert.deepEqual(db.writes, []);
});

test("removing (the panel's ×) takes off only that link", async () => {
  const db = start();
  const r = await removeBizLink(db, "https://example.com/deck");
  assert.deepEqual(r.links, [{ label: "", url: "https://vimeo.com/123" }]);
  assert.match((await removeBizLink(db, "https://example.com/deck")).error, /isn't on the list/);
});
