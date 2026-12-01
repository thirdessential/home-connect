import assert from "node:assert/strict";
import { test } from "node:test";
import { filterFlats, findFlat, findTower, getTowerFlats, isRawId, pickDefaultFlat, pickDefaultTower, reconcileFlat, resolveEditSelection, toTowerOptions } from "../towerFlats";

const C1A = ["101","102","103","104","105","106","107","108","109","110","205","206","207","208","209","210",
  "301","302","303","304","305","306","307","308","309","310","402","403","404","405","406","407"];
const towerA: any = { _id: "a", name: "C1A", flats: C1A };
const towerB: any = { _id: "b", name: "C1B", flats: ["101", "102", "201A", "0101"] };

test("returns all 32 flats exactly as given", () => {
  assert.deepEqual(getTowerFlats(towerA), C1A);
  assert.equal(getTowerFlats(towerA).length, 32);
});
test("no flats invented when missing/empty/legacy", () => {
  assert.deepEqual(getTowerFlats({ _id: "x", name: "X", totalFlats: 40 } as any), []);
  assert.deepEqual(getTowerFlats({ _id: "x", name: "X", flats: [] } as any), []);
  assert.deepEqual(getTowerFlats(null), []);
});
test("preserves alphanumeric and leading zeros; dedupes; stringifies", () => {
  assert.deepEqual(getTowerFlats(towerB), ["101", "102", "201A", "0101"]);
  assert.deepEqual(getTowerFlats({ flats: [101, "101", " 102 ", "", null] } as any), ["101", "102"]);
});
test("search '20' returns only matching flats of that tower", () => {
  assert.deepEqual(filterFlats(getTowerFlats(towerA), "20"), ["205", "206", "207", "208", "209"]);
});
test("search 205 / 407 / nonexistent / trim / case / clear", () => {
  const a = getTowerFlats(towerA);
  assert.deepEqual(filterFlats(a, "205"), ["205"]);
  assert.deepEqual(filterFlats(a, " 407 "), ["407"]);
  assert.deepEqual(filterFlats(a, "999"), []);
  assert.equal(filterFlats(a, "   ").length, 32);
  assert.deepEqual(filterFlats(getTowerFlats(towerB), "a"), ["201A"]);
  assert.deepEqual(filterFlats(getTowerFlats(towerB), "0101"), ["0101"]);
});
test("same flat in two towers stays per-tower", () => {
  assert.ok(getTowerFlats(towerA).includes("101") && getTowerFlats(towerB).includes("101"));
  assert.deepEqual(filterFlats(getTowerFlats(towerB), "2"), ["102", "201A"]);
});
test("reconcileFlat clears selection invalid for the tower", () => {
  assert.equal(reconcileFlat("407", getTowerFlats(towerB)), null);
  assert.equal(reconcileFlat("101", getTowerFlats(towerB)), "101");
  assert.equal(reconcileFlat(null, C1A), null);
});
test("tower options show real flat counts", () => {
  const opts = toTowerOptions([towerA, towerB, { _id: "c", name: "C2" } as any]);
  assert.equal(opts[0].name, "C1A — 32 flats");
  assert.equal(opts[1].name, "C1B — 4 flats");
  assert.equal(opts[2].name, "C2");
});

// ---- Edit Resident Account (Super Admin defaults) ----
const societyTowers: any[] = [
  { _id: "2317b129-e622-456f-a29c-39efa36a3fa2", name: "A", flats: ["1", "2", "101"] },
  { _id: "e1d0655d-b7c5-40b2-b504-7896515a7665", name: "Tower B", flats: ["001", "201A"] },
  { _id: "fd46ea08-95e6-4a96-87d1-6e596cb0e3d2", name: "C", flats: ["108"] },
];
const RAW = "69ccf8ce63482427779cc7fd";

test("findTower matches by _id or case-insensitive name, never by a raw id that isn't there", () => {
  assert.equal(findTower(societyTowers, "2317b129-e622-456f-a29c-39efa36a3fa2")?.name, "A");
  assert.equal(findTower(societyTowers, " tower b ")?.name, "Tower B");
  assert.equal(findTower(societyTowers, RAW), undefined);
  assert.equal(findTower(societyTowers, ""), undefined);
  assert.equal(findTower(societyTowers, null), undefined);
});

test("isRawId flags Mongo / uuid ids so they are never displayed", () => {
  assert.equal(isRawId(RAW), true);
  assert.equal(isRawId("2317b129-e622-456f-a29c-39efa36a3fa2"), true);
  assert.equal(isRawId("Tower A"), false);
  assert.equal(isRawId(undefined), false);
});

test("pickDefaultTower finds the real 'Tower A' / 'A' record, or nothing", () => {
  assert.equal(pickDefaultTower(societyTowers)?._id, "2317b129-e622-456f-a29c-39efa36a3fa2");
  assert.equal(pickDefaultTower([{ _id: "x", name: "Tower A" }, { _id: "y", name: "B" }] as any)?._id, "x");
  assert.equal(pickDefaultTower([{ _id: "y", name: "B" }] as any), undefined);
  assert.equal(pickDefaultTower([]), undefined);
});

test("findFlat / pickDefaultFlat: leading zeros are the same flat, tower's own spelling wins", () => {
  assert.equal(findFlat(["1", "2"], "001"), "1");
  assert.equal(findFlat(["001", "201A"], "1"), "001");
  assert.equal(findFlat(["201A"], "201a"), "201A");
  assert.equal(findFlat(["1", "2"], "9"), undefined);
  assert.equal(pickDefaultFlat(["001", "002"]), "001");
  assert.equal(pickDefaultFlat(["1", "2"]), "1");
  assert.equal(pickDefaultFlat(["2", "3"]), undefined);
});

test("Super Admin with a raw legacy tower id defaults to Tower A and keeps the flat if the tower has it", () => {
  assert.deepEqual(resolveEditSelection(societyTowers, RAW, "1", true), { towerId: "2317b129-e622-456f-a29c-39efa36a3fa2", flatNo: "1" });
});

test("Super Admin with nothing valid gets Tower A + 001 (numeric twin) from the real records", () => {
  assert.deepEqual(resolveEditSelection(societyTowers, undefined, undefined, true), { towerId: "2317b129-e622-456f-a29c-39efa36a3fa2", flatNo: "1" });
  assert.deepEqual(resolveEditSelection(societyTowers, RAW, "999", true), { towerId: "2317b129-e622-456f-a29c-39efa36a3fa2", flatNo: "1" });
});

test("existing valid selections are never overwritten by the defaults", () => {
  assert.deepEqual(resolveEditSelection(societyTowers, "Tower B", "201A", true), { towerId: "e1d0655d-b7c5-40b2-b504-7896515a7665", flatNo: "201A" });
  assert.deepEqual(resolveEditSelection(societyTowers, "C", "108", true), { towerId: "fd46ea08-95e6-4a96-87d1-6e596cb0e3d2", flatNo: "108" });
  // valid tower, invalid flat -> only the flat falls back to 001
  assert.deepEqual(resolveEditSelection(societyTowers, "Tower B", "5", true), { towerId: "e1d0655d-b7c5-40b2-b504-7896515a7665", flatNo: "001" });
});

test("no 'Tower A' / '001' in the data: nothing is invented", () => {
  const noA: any[] = [{ _id: "q", name: "Z", flats: ["7"] }];
  assert.deepEqual(resolveEditSelection(noA, RAW, "1", true), { towerId: null, flatNo: null });
  assert.deepEqual(resolveEditSelection(noA, "Z", "9", true), { towerId: "q", flatNo: null });
});

test("without defaults (Resident / Business) the stored values pass through untouched", () => {
  assert.deepEqual(resolveEditSelection(societyTowers, RAW, "1", false), { towerId: null, flatNo: "1" });
  assert.deepEqual(resolveEditSelection(societyTowers, "A", "777", false), { towerId: "2317b129-e622-456f-a29c-39efa36a3fa2", flatNo: "777" });
  assert.deepEqual(resolveEditSelection([], undefined, undefined, false), { towerId: null, flatNo: null });
});
