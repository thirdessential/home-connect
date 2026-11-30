import assert from "node:assert/strict";
import { test } from "node:test";
import { createTapGuard } from "../tapGuard";

test("the first tap passes and a quick second tap is ignored", () => {
  let t = 1000;
  const allow = createTapGuard(700, () => t);
  assert.equal(allow(), true);
  t += 50;
  assert.equal(allow(), false);
  t += 100;
  assert.equal(allow(), false);
});

test("taps pass again once the window has elapsed", () => {
  let t = 1000;
  const allow = createTapGuard(700, () => t);
  assert.equal(allow(), true);
  t += 700;
  assert.equal(allow(), true);
});

test("an ignored tap does not extend the window", () => {
  let t = 0;
  const allow = createTapGuard(700, () => t);
  assert.equal(allow(), true); // t=0
  t = 600;
  assert.equal(allow(), false); // ignored, window still ends at 700
  t = 701;
  assert.equal(allow(), true);
});

test("each guard is independent", () => {
  const t = 5000;
  const a = createTapGuard(700, () => t);
  const b = createTapGuard(700, () => t);
  assert.equal(a(), true);
  assert.equal(b(), true);
});
