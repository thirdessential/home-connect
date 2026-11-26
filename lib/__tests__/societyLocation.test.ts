import test from "node:test";
import assert from "node:assert/strict";
import { distanceKm, formatDistance, formatPlace, hasCoords, isFresh, withDistances, withTimeout } from "../societyLocation";

test("formatPlace dedupes and skips blanks", () => {
  assert.equal(formatPlace({ name: "Baner", street: "Baner", city: "Pune", region: "MH", postalCode: "411045" }), "Baner, Pune, MH, 411045");
  assert.equal(formatPlace({}), null);
  assert.equal(formatPlace(null), null);
});

test("hasCoords rejects null/NaN/strings", () => {
  assert.equal(hasCoords({ latitude: 18.5, longitude: 73.8 }), true);
  assert.equal(hasCoords({ latitude: NaN, longitude: 1 }), false);
  assert.equal(hasCoords(null), false);
  assert.equal(hasCoords({ latitude: "1" as any, longitude: 1 }), false);
});

test("distanceKm ~ known distance and zero", () => {
  const pune = { latitude: 18.5204, longitude: 73.8567 };
  const mumbai = { latitude: 19.076, longitude: 72.8777 };
  const d = distanceKm(pune, mumbai);
  assert.ok(d > 115 && d < 125, String(d));
  assert.equal(distanceKm(pune, pune), 0);
});

test("formatDistance", () => {
  assert.equal(formatDistance(0.4), "400 m away");
  assert.equal(formatDistance(2.34), "2.3 km away");
  assert.equal(formatDistance(42.6), "43 km away");
});

test("withDistances sorts located first, keeps unlocated in order, drops nothing", () => {
  const o = { latitude: 18.5, longitude: 73.8 };
  const items = [
    { n: "a" },
    { n: "far", latitude: 19.0, longitude: 73.8 },
    { n: "b", latitude: null, longitude: null },
    { n: "near", latitude: 18.51, longitude: 73.8 },
  ];
  const out = withDistances(items as any, o);
  assert.deepEqual(out.map((x: any) => x.n), ["near", "far", "a", "b"]);
  assert.equal(out.length, 4);
  assert.equal(withDistances(items as any, null), items);
});

test("isFresh", () => {
  assert.equal(isFresh(1000, 500, 1400), true);
  assert.equal(isFresh(1000, 500, 1600), false);
  assert.equal(isFresh(null, 500), false);
});

test("withTimeout rejects a hung promise and passes a fast one", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 20, "gps timeout"), /gps timeout/);
  assert.equal(await withTimeout(Promise.resolve(5), 50), 5);
});
