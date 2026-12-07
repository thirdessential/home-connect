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

test("reportActionKeys: Contact Reporter first, then status-valid actions; final reports get none", async () => {
  const { reportActionKeys } = await import("../reportStatus");
  assert.deepEqual(reportActionKeys("PENDING", "POST", true), ["CONTACT", "REVIEWING", "RESOLVED", "REJECTED", "DELETE"]);
  assert.deepEqual(reportActionKeys("REVIEWING", "POST", true), ["CONTACT", "RESOLVED", "REJECTED", "DELETE"]);
  assert.deepEqual(reportActionKeys("PENDING", "USER", true), ["CONTACT", "REVIEWING", "RESOLVED", "REJECTED"]);
  assert.deepEqual(reportActionKeys("PENDING", "POST", false), ["CONTACT", "REVIEWING", "RESOLVED", "REJECTED"]);
  for (const s of ["RESOLVED", "REJECTED", "DELETED"]) assert.deepEqual(reportActionKeys(s, "POST", true), []);
});
