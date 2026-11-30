import assert from "node:assert/strict";
import { test } from "node:test";
import { stableImageCacheKey } from "../imageCacheKey";

const BASE = "https://bucket.s3.ap-south-1.amazonaws.com/posts/abc123.jpg";
const signed = (sig: string, date: string) =>
  `${BASE}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIA%2F20260101%2Fap-south-1%2Fs3%2Faws4_request&X-Amz-Date=${date}&X-Amz-Expires=3600&X-Amz-Signature=${sig}&X-Amz-SignedHeaders=host`;

test("the same file keeps the same key when the signed query rotates", () => {
  const a = stableImageCacheKey(signed("aaaa", "20260101T000000Z"));
  const b = stableImageCacheKey(signed("bbbb", "20260101T003000Z"));
  assert.equal(a, BASE);
  assert.equal(a, b);
});

test("different files never share a key", () => {
  assert.notEqual(
    stableImageCacheKey(`${BASE}?X-Amz-Signature=x`),
    stableImageCacheKey(`${BASE.replace("abc123", "def456")}?X-Amz-Signature=x`),
  );
});

test("non-signing query parameters still distinguish images; only signing ones are dropped", () => {
  assert.equal(stableImageCacheKey("https://api.example.test/img?id=7&X-Amz-Signature=zzz"), "https://api.example.test/img?id=7");
  assert.notEqual(stableImageCacheKey("https://api.example.test/img?id=7"), stableImageCacheKey("https://api.example.test/img?id=8"));
  assert.equal(stableImageCacheKey("https://cdn.test/a.png?Expires=1&Signature=s&Key-Pair-Id=K"), "https://cdn.test/a.png");
});

test("a plain URL is its own key and a fragment is ignored", () => {
  assert.equal(stableImageCacheKey("https://cdn.test/a.png"), "https://cdn.test/a.png");
  assert.equal(stableImageCacheKey("https://cdn.test/a.png#frag"), "https://cdn.test/a.png");
});

test("local, data and invalid sources get no custom key", () => {
  assert.equal(stableImageCacheKey("file:///var/mobile/tmp/x.jpg"), undefined);
  assert.equal(stableImageCacheKey("data:image/png;base64,AAAA"), undefined);
  assert.equal(stableImageCacheKey(""), undefined);
  assert.equal(stableImageCacheKey(undefined), undefined);
  assert.equal(stableImageCacheKey(null), undefined);
});
