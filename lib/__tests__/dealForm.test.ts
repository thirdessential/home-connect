import assert from "node:assert/strict";
import { test } from "node:test";
import {
  numericSocietyId,
  DEAL_CREATION_NOTE,
  DEAL_UNITS,
  addDaysYmd,
  buildCreateDealPayload,
  cutoffText,
  dealDiscountPercent,
  firstInvalidDealField,
  formatYmd,
  initialDealFormValues,
  isYmd,
  istToday,
  minDeadlineYmd,
  minDeliveryYmd,
  newClientRequestId,
  sanitizeIntInput,
  sanitizeMoneyInput,
  stepOfDealField,
  validateDealForm,
  validateDealStep,
  visibleDealErrors,
  type DealFormValues,
} from "../dealForm";

const TODAY = "2026-12-03";

const valid = (over: Partial<DealFormValues> = {}): DealFormValues => ({
  ...initialDealFormValues(),
  title: "Premium Basmati Rice",
  description: "25 kg sacks, direct from the mill.",
  marketPrice: "120.00",
  dealPrice: "100",
  unit: "Box",
  minGoal: "20",
  maxUnits: "50",
  orderDeadlineDate: "2026-12-10",
  estimatedDeliveryDate: "2026-12-15",
  ...over,
});

test("the upfront note is the exact required text", () => {
  assert.equal(
    DEAL_CREATION_NOTE,
    "Market Price, Deal Price, and Minimum Goal cannot be edited after publishing. The Estimated Delivery Date can only be extended through the dedicated delivery extension process, with a recorded reason and participant notification.",
  );
});

test("units are exactly the contract list", () => {
  assert.deepEqual([...DEAL_UNITS], ["Box", "Dozen", "Gram", "Kg", "Liter", "ml", "Pair", "Pieces", "Plate", "Set", "Others"]);
});

test("a fully valid form has no errors", () => {
  assert.deepEqual(validateDealForm(valid(), { today: TODAY }), {});
});

test("istToday converts the instant to the Indian calendar day", () => {
  // 20:00 UTC on 3 Dec is already 4 Dec 01:30 in IST.
  assert.equal(istToday(new Date("2026-12-03T20:00:00Z")), "2026-12-04");
  assert.equal(istToday(new Date("2026-12-03T10:00:00Z")), "2026-12-03");
});

test("calendar helpers", () => {
  assert.equal(addDaysYmd("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysYmd("2026-03-01", -1), "2026-02-28");
  assert.equal(isYmd("2026-02-30"), false);
  assert.equal(isYmd("2026-12-03"), true);
  assert.equal(formatYmd("2026-12-20"), "20 Dec 2026");
  assert.equal(formatYmd(""), "");
});

test("cut-off text names the end of the deadline day in IST", () => {
  assert.equal(cutoffText("2026-12-20"), "Orders close at the end of 20 Dec 2026 (11:59 PM IST)");
  assert.equal(cutoffText(""), "");
});

test("title and description are required and length-bound", () => {
  const e = validateDealStep(1, valid({ title: "  ", description: "" }), { today: TODAY });
  assert.ok(e.title && e.description);
  assert.ok(validateDealStep(1, valid({ title: "x".repeat(101) }))?.title);
  assert.equal(validateDealStep(1, valid({ title: "x".repeat(100) })).title, undefined);
  assert.ok(validateDealStep(1, valid({ description: "x".repeat(1001) })).description);
  assert.equal(validateDealStep(1, valid({ description: "x".repeat(1000) })).description, undefined);
});

test("prices must be positive decimals and the deal price strictly below market", () => {
  assert.ok(validateDealStep(1, valid({ marketPrice: "0" })).marketPrice);
  assert.ok(validateDealStep(1, valid({ marketPrice: "12.345" })).marketPrice);
  assert.ok(validateDealStep(1, valid({ dealPrice: "0" })).dealPrice);
  assert.ok(validateDealStep(1, valid({ dealPrice: "120" })).dealPrice);
  assert.ok(validateDealStep(1, valid({ dealPrice: "130" })).dealPrice);
  assert.equal(validateDealStep(1, valid({ dealPrice: "119.99" })).dealPrice, undefined);
  assert.equal(dealDiscountPercent({ marketPrice: "120", dealPrice: "100" }), 16.67);
});

test("unit is required; Others needs a custom unit", () => {
  assert.ok(validateDealStep(1, valid({ unit: null })).unit);
  assert.ok(validateDealStep(1, valid({ unit: "Barrel" })).unit);
  assert.ok(validateDealStep(1, valid({ unit: "Others", customUnit: "  " })).customUnit);
  assert.equal(validateDealStep(1, valid({ unit: "Others", customUnit: "Crate" })).customUnit, undefined);
  assert.equal(validateDealStep(1, valid({ unit: "Box", customUnit: "" })).customUnit, undefined);
});

test("up to five images", () => {
  assert.equal(validateDealStep(1, valid({ images: ["1", "2", "3", "4", "5"] })).images, undefined);
  assert.ok(validateDealStep(1, valid({ images: ["1", "2", "3", "4", "5", "6"] })).images);
});

test("staff must choose a society", () => {
  assert.ok(validateDealStep(1, valid({ societyId: null }), { requireSociety: true }).societyId);
  assert.equal(validateDealStep(1, valid({ societyId: "3" }), { requireSociety: true }).societyId, undefined);
  assert.equal(validateDealStep(1, valid({ societyId: null })).societyId, undefined);
});

test("minimum goal 1-20 and maximum orders 1-50, whole numbers, cap >= goal", () => {
  const step2 = (over: Partial<DealFormValues>) => validateDealStep(2, valid(over), { today: TODAY });
  assert.ok(step2({ minGoal: "0" }).minGoal);
  assert.ok(step2({ minGoal: "21" }).minGoal);
  assert.ok(step2({ minGoal: "2.5" }).minGoal);
  assert.ok(step2({ minGoal: "" }).minGoal);
  assert.equal(step2({ minGoal: "1" }).minGoal, undefined);
  assert.equal(step2({ minGoal: "20" }).minGoal, undefined);
  assert.ok(step2({ maxUnits: "0" }).maxUnits);
  assert.ok(step2({ maxUnits: "51" }).maxUnits);
  assert.ok(step2({ minGoal: "20", maxUnits: "19" }).maxUnits);
  assert.equal(step2({ minGoal: "20", maxUnits: "20" }).maxUnits, undefined);
  assert.equal(step2({ minGoal: "5", maxUnits: "50" }).maxUnits, undefined);
});

test("order deadline must be tomorrow or later (IST)", () => {
  const step2 = (over: Partial<DealFormValues>) => validateDealStep(2, valid(over), { today: TODAY });
  assert.ok(step2({ orderDeadlineDate: "2026-12-03" }).orderDeadlineDate); // today
  assert.ok(step2({ orderDeadlineDate: "2026-12-02" }).orderDeadlineDate); // past
  assert.equal(step2({ orderDeadlineDate: "2026-12-04", estimatedDeliveryDate: "2026-12-05" }).orderDeadlineDate, undefined);
  assert.ok(step2({ orderDeadlineDate: "" }).orderDeadlineDate);
  assert.equal(minDeadlineYmd(TODAY), "2026-12-04");
});

test("delivery must be strictly after the deadline and in the future", () => {
  const step2 = (over: Partial<DealFormValues>) => validateDealStep(2, valid(over), { today: TODAY });
  assert.ok(step2({ orderDeadlineDate: "2026-12-10", estimatedDeliveryDate: "2026-12-10" }).estimatedDeliveryDate);
  assert.ok(step2({ orderDeadlineDate: "2026-12-10", estimatedDeliveryDate: "2026-12-09" }).estimatedDeliveryDate);
  assert.equal(step2({ orderDeadlineDate: "2026-12-10", estimatedDeliveryDate: "2026-12-11" }).estimatedDeliveryDate, undefined);
  assert.ok(step2({ orderDeadlineDate: "", estimatedDeliveryDate: "2026-12-03" }).estimatedDeliveryDate);
  assert.equal(minDeliveryYmd("2026-12-10", TODAY), "2026-12-11");
  assert.equal(minDeliveryYmd("", TODAY), "2026-12-04");
  assert.equal(minDeliveryYmd("2026-12-01", TODAY), "2026-12-04");
});

test("an invalid form flags every bad field at once and finds the first in screen order", () => {
  const errors = validateDealForm(initialDealFormValues(), { today: TODAY });
  for (const f of ["title", "description", "marketPrice", "dealPrice", "unit", "minGoal", "maxUnits", "orderDeadlineDate", "estimatedDeliveryDate"] as const) {
    assert.ok(errors[f], f);
  }
  assert.equal(firstInvalidDealField(1, errors), "title");
  assert.equal(firstInvalidDealField(2, errors), "minGoal");
  assert.equal(stepOfDealField("maxUnits"), 2);
  assert.equal(stepOfDealField("customUnit"), 1);
});

test("a flagged field clears the moment it becomes valid", () => {
  const live = { title: "Enter an item title" };
  assert.deepEqual(visibleDealErrors(["title", "description"], live), { title: "Enter an item title" });
  assert.deepEqual(visibleDealErrors(["title"], {}), {});
});

test("input sanitizers keep digits and at most two decimals", () => {
  assert.equal(sanitizeMoneyInput("12..5x"), "12.5");
  assert.equal(sanitizeMoneyInput("1.2345"), "1.23");
  assert.equal(sanitizeMoneyInput("abc"), "");
  assert.equal(sanitizeMoneyInput("100"), "100");
  assert.equal(sanitizeIntInput("2a0", 2), "20");
  assert.equal(sanitizeIntInput("123456", 3), "123");
});

test("payload normalises prices, trims text and carries the request id; locked fields are never sent", () => {
  const p = buildCreateDealPayload(
    valid({ title: "  Rice  ", unit: "Others", customUnit: " Crate ", marketPrice: "120", moneyBackGuarantee: true, societyId: "7" }),
    ["k1", "k2"],
    "req-1",
    { includeSociety: true },
  );
  assert.deepEqual(p, {
    title: "Rice",
    description: "25 kg sacks, direct from the mill.",
    marketPrice: "120.00",
    dealPrice: "100.00",
    unit: "Others",
    customUnit: "Crate",
    images: ["k1", "k2"],
    minGoal: 20,
    maxUnits: 50,
    orderDeadlineDate: "2026-12-10",
    estimatedDeliveryDate: "2026-12-15",
    trust: { moneyBackGuarantee: true, openBoxDelivery: false, freeSamples: false },
    societyId: 7,
    clientRequestId: "req-1",
  });
  for (const forbidden of ["status", "role", "discountPercent", "doorstepDelivery", "cashOnDelivery"]) assert.equal(forbidden in p, false);
  assert.equal("societyId" in buildCreateDealPayload(valid({ societyId: "7" }), [], "r"), false);
  assert.equal("customUnit" in buildCreateDealPayload(valid(), [], "r"), false);
});

test("clientRequestId is a v4-shaped uuid and differs between sessions", () => {
  const a = newClientRequestId();
  const b = newClientRequestId();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});

test("numericSocietyId accepts SQL ids and numeric strings, rejects mongo ids", () => {
  assert.equal(numericSocietyId({ id: 12, _id: "abc" }), "12");
  assert.equal(numericSocietyId({ _id: "7" }), "7");
  assert.equal(numericSocietyId({ _id: "64b9f0c2e4b0a1d2c3e4f5a6" }), null);
  assert.equal(numericSocietyId(null), null);
});

test("price limits: MRP up to ₹1,00,000 and deal price up to ₹50,000 pass; above them is blocked", async () => {
  const { livePriceErrors, MARKET_MAX_MESSAGE, DEAL_MAX_MESSAGE } = await import("../dealForm");
  assert.deepEqual(livePriceErrors({ marketPrice: "100000", dealPrice: "50000" }), {});
  assert.equal(livePriceErrors({ marketPrice: "100000.01", dealPrice: "" }).marketPrice, MARKET_MAX_MESSAGE);
  assert.equal(livePriceErrors({ marketPrice: "99999999999", dealPrice: "" }).marketPrice, MARKET_MAX_MESSAGE);
  assert.equal(livePriceErrors({ marketPrice: "100000", dealPrice: "50000.01" }).dealPrice, DEAL_MAX_MESSAGE);
  assert.match(livePriceErrors({ marketPrice: "-5", dealPrice: "abc" }).marketPrice ?? "", /valid price/);
  assert.match(livePriceErrors({ marketPrice: "-5", dealPrice: "abc" }).dealPrice ?? "", /valid price/);
  assert.match(livePriceErrors({ marketPrice: "100", dealPrice: "100" }).dealPrice ?? "", /less than market/);
});
