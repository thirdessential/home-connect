import assert from "node:assert/strict";
import test from "node:test";
import { buildShareUrl, parseShareLink, slugify, safeCutIndex, splitLinks, toSafeUrl } from "../links";

test("detects https, http and www links, several per text, keeping text intact", () => {
  const t = "See https://a.com/x, http://b.org and www.c.io/p.\nBye";
  const parts = splitLinks(t);
  assert.equal(parts.map((p) => p.text).join(""), t);
  assert.deepEqual(parts.filter((p) => p.url).map((p) => p.url), ["https://a.com/x", "http://b.org", "https://www.c.io/p"]);
});
test("blocks unsafe schemes", () => {
  for (const u of ["javascript:alert(1)", "file:///etc/passwd", "intent://x#Intent;end", "data:text/html,x", "homeconnect://x"]) assert.equal(toSafeUrl(u), null);
  assert.equal(splitLinks("javascript:alert(1)").some((p) => p.url), false);
});
test("share urls use the official domain and content id", () => {
  assert.equal(buildShareUrl("event", 42), "https://myterraceapp.com/event/42");
  assert.equal(buildShareUrl("post", "abc"), "https://myterraceapp.com/post/abc");
  assert.equal(buildShareUrl("poll", null), null);
});
test("truncation never cuts inside a url", () => {
  const t = "hello https://example.com/very/long/path tail";
  assert.equal(t.slice(0, safeCutIndex(t, 15)), "hello https://example.com/very/long/path");
});
test("title slugs, legacy and slug links resolve to the same id", () => {
  assert.equal(slugify("Weekend Art Workshop! ☕ & Café"), "weekend-art-workshop-and-cafe");
  assert.equal(buildShareUrl("event", 123, "Weekend Art Workshop"), "https://myterraceapp.com/event/weekend-art-workshop-123");
  assert.deepEqual(parseShareLink("/event/weekend-art-workshop-123"), { kind: "event", id: "123" });
  assert.deepEqual(parseShareLink("/event/123"), { kind: "event", id: "123" });
  assert.deepEqual(parseShareLink("/deal/x-65f0c1a2b3c4d5e6f7a8b9c0"), { kind: "deal", id: "65f0c1a2b3c4d5e6f7a8b9c0" });
  assert.equal(parseShareLink("/other/1"), null);
});
