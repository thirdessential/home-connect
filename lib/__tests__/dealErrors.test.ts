import assert from "node:assert/strict";
import { test } from "node:test";
import {
  INSUFFICIENT_STOCK_MESSAGE,
  dealErrorMessage,
  isInsufficientStock,
  isNoDeliveryAddress,
  parseDealError,
  serverFieldErrors,
  shouldResyncDeal,
} from "../dealErrors";

const httpError = (status: number, body: Record<string, unknown>, message = "msg") => Object.assign(new Error(message), { status, body });

test("INSUFFICIENT_STOCK maps to the fixed buyer-facing message and carries remainingUnits", () => {
  const err = httpError(409, { errorCode: "INSUFFICIENT_STOCK", remainingUnits: 3 }, "Not enough stock");
  assert.equal(isInsufficientStock(err), true);
  assert.equal(parseDealError(err).remainingUnits, 3);
  assert.equal(
    dealErrorMessage(err),
    "Sorry! The remaining units have just been ordered by another buyer. Please update your quantity or try again when stock becomes available.",
  );
  assert.equal(dealErrorMessage(err), INSUFFICIENT_STOCK_MESSAGE);
  assert.equal(shouldResyncDeal(err), true);
});

test("remainingUnits of zero is preserved; garbage is ignored", () => {
  assert.equal(parseDealError(httpError(409, { errorCode: "INSUFFICIENT_STOCK", remainingUnits: 0 })).remainingUnits, 0);
  assert.equal(parseDealError(httpError(409, { errorCode: "INSUFFICIENT_STOCK", remainingUnits: "x" })).remainingUnits, undefined);
});

test("NO_DELIVERY_ADDRESS and other codes", () => {
  const err = httpError(400, { errorCode: "NO_DELIVERY_ADDRESS" });
  assert.equal(isNoDeliveryAddress(err), true);
  assert.match(dealErrorMessage(err), /tower and flat/);
  assert.equal(dealErrorMessage(httpError(400, { errorCode: "SELF_ORDER" })), "You can't order your own deal.");
  assert.equal(dealErrorMessage(httpError(403, { errorCode: "FORBIDDEN" }, "Not allowed")), "Not allowed");
  assert.equal(dealErrorMessage(httpError(503, { errorCode: "LOCK_TIMEOUT" })), "The server is busy right now. Please try again in a moment.");
});

test("transport errors keep their friendly message and code", () => {
  const err = Object.assign(new Error("No connection. Please check your internet and try again."), { code: "OFFLINE" });
  const parsed = parseDealError(err);
  assert.equal(parsed.transportCode, "OFFLINE");
  assert.equal(parsed.message, "No connection. Please check your internet and try again.");
  assert.equal(shouldResyncDeal(err), false);
});

test("unknown throwables fall back safely", () => {
  assert.equal(parseDealError(undefined).message, "Something went wrong. Please try again.");
  assert.equal(parseDealError("boom", "Custom").message, "Custom");
});

test("server field errors are read from maps and arrays", () => {
  assert.deepEqual(serverFieldErrors({ errors: { title: "Too long", dealPrice: ["Must be lower"] } }), { title: "Too long", dealPrice: "Must be lower" });
  assert.deepEqual(serverFieldErrors({ errors: [{ field: "minGoal", message: "Too high" }, { path: "unit", msg: "Bad" }] }), { minGoal: "Too high", unit: "Bad" });
  assert.deepEqual(serverFieldErrors(null), {});
  assert.deepEqual(serverFieldErrors({ errors: "nope" }), {});
});

test("404 / 409 and closed-window codes trigger a silent re-sync", () => {
  assert.equal(shouldResyncDeal(httpError(404, {})), true);
  assert.equal(shouldResyncDeal(httpError(409, {})), true);
  assert.equal(shouldResyncDeal(httpError(400, { errorCode: "DEADLINE_PASSED" })), true);
  assert.equal(shouldResyncDeal(httpError(400, { errorCode: "VALIDATION" })), false);
});

test("serverFieldErrors reads the single-field {field,message} shape", () => {
  assert.deepEqual(serverFieldErrors({ errorCode: "VALIDATION", field: "title", message: "Too long" }), { title: "Too long" });
});
