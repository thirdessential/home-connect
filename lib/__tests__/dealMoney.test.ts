import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parsePriceCents,
  centsToString,
  discountPercent,
  formatMoney,
  formatPercent,
  groupIndian,
  orderTotalCents,
  parseCents,
  previewOrder,
  savingsCents,
} from "../dealMoney";

test("parseCents reads whole, one-decimal and two-decimal amounts exactly", () => {
  assert.equal(parseCents("120"), 12000);
  assert.equal(parseCents("120.5"), 12050);
  assert.equal(parseCents("120.05"), 12005);
  assert.equal(parseCents("0.1"), 10);
  assert.equal(parseCents(99.99), 9999);
});

test("parseCents rejects empty, negative, 3-decimal, text and oversized values", () => {
  for (const bad of ["", " ", "-1", "1.234", "abc", "1,000", ".5", "1.", "9999999999999", null, undefined]) {
    assert.equal(parseCents(bad as never), null, String(bad));
  }
  assert.equal(parseCents(Number.NaN), null);
});

test("cents math has no floating point drift", () => {
  // 0.1 + 0.2 style errors must never appear: 3 x 19.99 = 59.97
  assert.equal(centsToString(orderTotalCents(parseCents("19.99")!, 3)), "59.97");
  assert.equal(centsToString(orderTotalCents(parseCents("0.10")!, 3)), "0.30");
  assert.equal(orderTotalCents(100, 0), 0);
  assert.equal(orderTotalCents(100, -2), 0);
  assert.equal(orderTotalCents(100, 1.5), 0);
});

test("savings = (market - unit) x qty and never negative", () => {
  assert.equal(savingsCents(12000, 10000, 2), 4000);
  assert.equal(savingsCents(10000, 12000, 2), 0);
});

test("previewOrder returns display strings from cents", () => {
  assert.deepEqual(previewOrder("100.00", "120.00", 2), { totalCents: 20000, savingsCents: 4000, total: "200.00", savings: "40.00" });
  assert.equal(previewOrder("x", "120.00", 2), null);
});

test("discount percent = ((market - deal) / market) x 100, two decimals, from cents", () => {
  assert.equal(discountPercent("120.00", "100.00"), 16.67);
  assert.equal(discountPercent("100", "80"), 20);
  assert.equal(discountPercent("100", "99.99"), 0.01);
  assert.equal(discountPercent("3", "2"), 33.33);
});

test("discount percent is null unless both prices are valid and deal < market", () => {
  assert.equal(discountPercent("100", "100"), null);
  assert.equal(discountPercent("100", "120"), null);
  assert.equal(discountPercent("", "10"), null);
  assert.equal(discountPercent("100", "0"), null);
  assert.equal(discountPercent("abc", "10"), null);
});

test("formatPercent trims trailing zeros", () => {
  assert.equal(formatPercent(16.67), "16.67%");
  assert.equal(formatPercent(20), "20%");
  assert.equal(formatPercent(12.5), "12.5%");
  assert.equal(formatPercent(null), "");
});

test("formatMoney uses Indian grouping and drops .00 unless fixed", () => {
  assert.equal(groupIndian("1234567"), "12,34,567");
  assert.equal(groupIndian("999"), "999");
  assert.equal(formatMoney("120.00"), "₹120");
  assert.equal(formatMoney("120.50"), "₹120.50");
  assert.equal(formatMoney("120", { fixed: true }), "₹120.00");
  assert.equal(formatMoney("1234567.00"), "₹12,34,567");
  assert.equal(formatMoney(12050, { cents: true }), "₹120.50");
  assert.equal(formatMoney("nope"), "—");
  assert.equal(formatMoney(null), "—");
});

test("parsePriceCents enforces the seller ceiling while parseCents still displays large order totals", () => {
  assert.equal(parsePriceCents("999999.99"), 99_999_999);
  assert.equal(parsePriceCents("1000000"), null);
  assert.equal(parseCents("49999999.50"), 4_999_999_950);
});
