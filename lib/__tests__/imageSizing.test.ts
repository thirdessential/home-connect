import assert from "node:assert/strict";
import { test } from "node:test";
import { SKIP_CROP_JPEG_QUALITY, SKIP_CROP_MAX_DIMENSION, longestSideResize } from "../imageSizing";

test("skip-crop images are capped at 1600px longest side at JPEG quality 0.8", () => {
  assert.equal(SKIP_CROP_MAX_DIMENSION, 1600);
  assert.equal(SKIP_CROP_JPEG_QUALITY, 0.8);
});

test("a landscape original is resized by width, a portrait one by height (aspect preserved)", () => {
  assert.deepEqual(longestSideResize(4000, 3000), { width: 1600 });
  assert.deepEqual(longestSideResize(3000, 4000), { height: 1600 });
  assert.deepEqual(longestSideResize(4000, 4000), { width: 1600 });
});

test("an image that already fits is never upscaled", () => {
  assert.equal(longestSideResize(1600, 900), null);
  assert.equal(longestSideResize(800, 600), null);
});

test("unknown or invalid dimensions produce no resize action", () => {
  assert.equal(longestSideResize(0, 0), null);
  assert.equal(longestSideResize(NaN, 100), null);
  assert.equal(longestSideResize(-5, 4000), null);
});
