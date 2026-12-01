import assert from "node:assert/strict";
import { test } from "node:test";
import { categoriesOfType, categoryNameOf } from "../serviceCategories";

// Shape of GET /api/daily-service/categories `services`.
const services: any[] = [
  { id: "daily-help", name: "Daily Help & Home Services", categories: [{ id: "maid", name: "House Help / Maid" }, { id: "ac-technician", name: "AC Technician" }] },
  { id: "professional-services", name: "Professional Services", categories: [{ id: "doctors", name: "Doctor" }, { id: "6b0ecb9f999a8d3eeadbb7e7", name: "Yoga Instructor" }] },
];

test("categoriesOfType returns only the selected parent's categories", () => {
  assert.deepEqual(categoriesOfType(services, "daily-help").map((c) => c.name), ["House Help / Maid", "AC Technician"]);
  assert.deepEqual(categoriesOfType(services, "professional-services").map((c) => c.name), ["Doctor", "Yoga Instructor"]);
});

test("categoriesOfType: unknown / missing type gives no categories (nothing leaks from the old lists)", () => {
  assert.deepEqual(categoriesOfType(services, "nope"), []);
  assert.deepEqual(categoriesOfType(services, undefined), []);
  assert.deepEqual(categoriesOfType([], "daily-help"), []);
});

test("categoryNameOf resolves a stored slug or 24-char id to its current name", () => {
  assert.equal(categoryNameOf(services, "daily-help", "maid"), "House Help / Maid");
  assert.equal(categoryNameOf(services, "professional-services", "6b0ecb9f999a8d3eeadbb7e7"), "Yoga Instructor");
  assert.equal(categoryNameOf(services, undefined, "doctors"), "Doctor");
});

test("categoryNameOf is scoped to the service type and returns undefined for removed categories", () => {
  assert.equal(categoryNameOf(services, "daily-help", "doctors"), undefined);
  assert.equal(categoryNameOf(services, "daily-help", "tutoring"), undefined);
  assert.equal(categoryNameOf(services, "daily-help", null), undefined);
});
