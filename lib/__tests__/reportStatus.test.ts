import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedReportTransitions, isFinalReportStatus, reportStatusColor, viewButtonLabel } from "../reportStatus";

test("reviewing still allows resolve/reject/delete", () => {
  assert.deepEqual(allowedReportTransitions("REVIEWING"), ["RESOLVED", "REJECTED", "DELETED"]);
});
test("final states have no actions", () => {
  ["RESOLVED", "REJECTED", "DELETED"].forEach((s) => assert.equal(isFinalReportStatus(s), true));
  assert.equal(isFinalReportStatus("PENDING"), false);
});
test("maps colours and view labels", () => {
  assert.equal(reportStatusColor("REVIEWING"), "#2563EB");
  assert.equal(reportStatusColor("deleted"), reportStatusColor("REJECTED"));
  assert.equal(viewButtonLabel("BUSINESS"), "View Business");
  assert.equal(viewButtonLabel("COMMENT"), null);
});
