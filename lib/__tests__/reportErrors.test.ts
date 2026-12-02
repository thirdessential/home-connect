import assert from "node:assert/strict";
import { test } from "node:test";
import { isDuplicateReportError } from "../reportErrors";

test("matches the backend duplicate-report messages", () => {
  assert.equal(isDuplicateReportError("You already have an open report for this item"), true);
  assert.equal(isDuplicateReportError("You already have a report for this item"), true);
});

test("does not match other report errors", () => {
  assert.equal(isDuplicateReportError("You cannot report yourself"), false);
  assert.equal(isDuplicateReportError("You cannot report your own content"), false);
  assert.equal(isDuplicateReportError("POST not found"), false);
  assert.equal(isDuplicateReportError("Failed to submit report. Please try again."), false);
  assert.equal(isDuplicateReportError("HTTP 500"), false);
});
