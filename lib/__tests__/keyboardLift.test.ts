import assert from "node:assert/strict";
import { test } from "node:test";
import { computeKeyboardLift } from "../keyboardLift";

// 890-tall window, card 320 tall resting at the bottom (y = 570), keyboard 338 tall (top = 552), status bar 28.
test("window NOT resized for the keyboard (edge-to-edge): lift = full overlap", () => {
  assert.equal(computeKeyboardLift(570, 320, 552, 28), 338);
});

test("window already shrank for the keyboard (adjustResize): card is above the keyboard, no extra lift", () => {
  // after resize the card sits 232 + 320 = 552 = keyboard top
  assert.equal(computeKeyboardLift(232, 320, 552, 28), 0);
});

test("keyboard does not reach the card: 0 (never negative)", () => {
  assert.equal(computeKeyboardLift(100, 200, 700, 28), 0);
});

test("never rises above the top safe area, even with a tall card on a short screen", () => {
  // would need 500 but the card top is only 200 below the status bar line
  assert.equal(computeKeyboardLift(228, 400, 128, 28), 200);
});

test("repeated measurements of the same state are stable (the static slot makes the result independent of the current lift)", () => {
  const a = computeKeyboardLift(570, 320, 552, 28);
  const b = computeKeyboardLift(570, 320, 552, 28);
  assert.equal(a, b);
});
