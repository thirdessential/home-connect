import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NOT_AVAILABLE,
  businessTypeTag,
  clean,
  logoImage,
  deliveryLabel,
  dialable,
  galleryImages,
  isVerified,
  locationBadge,
  locationTag,
  mapsUrl,
  mergeReview,
  primaryPhone,
  ratingSummary,
  registrationTag,
  sharePayload,
  socialLinks,
  normalizeSocialInput,
  splitNumbers,
  valueOrNA,
  whatsappNumber,
} from "../businessProfile";

test("missing / blank values collapse to Not available", () => {
  for (const v of [null, undefined, "", "   ", "null", "undefined", {}]) assert.equal(valueOrNA(v), NOT_AVAILABLE);
  assert.equal(clean("  Tower B "), "Tower B");
  assert.equal(valueOrNA(0), "0");
});

test("phones: dialable needs a real number; business line wins over owner mobile", () => {
  assert.equal(dialable("+91 98114 22019"), "+919811422019");
  assert.equal(dialable("n/a"), null);
  assert.equal(dialable("12"), null);
  assert.equal(primaryPhone({ businessPhone: "0120418920", phone: "9811422019" }), "0120418920");
  assert.equal(primaryPhone({ businessPhone: " ", phone: "9811422019" }), "9811422019");
  assert.equal(primaryPhone({}), null);
  assert.deepEqual(splitNumbers("+91 98114 22088 · 0120-418920"), ["+91 98114 22088", "0120-418920"]);
  assert.deepEqual(splitNumbers("none"), []);
  assert.equal(whatsappNumber("98114 22019"), "919811422019");
  assert.equal(whatsappNumber("+91 98114 22019"), "919811422019");
  assert.equal(whatsappNumber("09811422019"), "919811422019");
  assert.equal(whatsappNumber("x"), null);
});

test("gallery: dedupes, drops blanks, falls back to photos[]", () => {
  assert.deepEqual(galleryImages({ images: ["/a.jpg", " ", "/a.jpg", "/b.jpg", null] }), ["/a.jpg", "/b.jpg"]);
  assert.deepEqual(galleryImages({ photos: [{ photo_url: "/p.jpg" }, "/q.jpg"] }), ["/p.jpg", "/q.jpg"]);
  assert.deepEqual(galleryImages(null), []);
});

test("tags only come from backend values", () => {
  const b = { locationType: "within_society", operatingLocation: "HOME", registrationType: "fssai", verificationStatus: { status: "approved" } };
  assert.equal(locationBadge(b), "Within Society");
  assert.equal(locationTag(b), "Inside Society");
  assert.equal(locationTag({ ...b, buildingBlock: "Tower B" }), "Inside Society · Tower B");
  assert.equal(businessTypeTag(b), "Home-Based");
  assert.equal(registrationTag(b), "FSSAI Registered");
  assert.equal(isVerified(b), true);

  const empty = {};
  assert.equal(locationBadge(empty), null);
  assert.equal(locationTag(empty), null);
  assert.equal(businessTypeTag(empty), null);
  assert.equal(registrationTag(empty), null);
  assert.equal(registrationTag({ registrationType: "not_registered" }), null);
  assert.equal(isVerified(empty), false);
  assert.equal(isVerified({ verificationStatus: { status: "pending" } }), false);
  assert.equal(isVerified({ verificationStatus: "approved" }), true);
  assert.equal(deliveryLabel({}), null);
  assert.equal(deliveryLabel({ deliveryAvailability: "within_life_republic" }), "Delivers within society");
});

test("rating summary: backend average wins, distribution comes from loaded reviews", () => {
  const reviews = [{ rating: 5 }, { rating: 5 }, { rating: 4 }, { rating: 0 }];
  const s = ratingSummary({ avgRating: 4.8, reviewCount: 34 }, reviews);
  assert.equal(s.average, 4.8);
  assert.equal(s.count, 34);
  assert.equal(s.available, true);
  assert.deepEqual(s.distribution, [2, 1, 0, 0, 0]);
  assert.ok(Math.abs(s.fractions[0] - 2 / 3) < 1e-9);

  const derived = ratingSummary({}, reviews);
  assert.equal(derived.count, 3);
  assert.ok(Math.abs(derived.average - 14 / 3) < 1e-9);

  const legacy = ratingSummary({ rating: { average: "4.5", count: 2 } }, []);
  assert.equal(legacy.average, 4.5);
  assert.equal(legacy.count, 2);

  const none = ratingSummary({ avgRating: 0 }, []);
  assert.equal(none.available, false);
  assert.deepEqual(none.fractions, [0, 0, 0, 0, 0]);
});

test("mergeReview puts the new review first and never duplicates an id", () => {
  const a = { _id: "1", rating: 5 };
  const b = { _id: "2", rating: 3 };
  assert.deepEqual(mergeReview([a], b), [b, a]);
  assert.deepEqual(mergeReview([a, b], { _id: "1", rating: 1 }), [{ _id: "1", rating: 1 }, b]);
  assert.deepEqual(mergeReview(undefined, a), [a]);
});

test("social links are classified by host; unsafe schemes are dropped", () => {
  const s = socialLinks({ socialMediaUrl: "https://instagram.com/kh, facebook.com/kh www.kh.in" });
  assert.equal(s.instagram, "https://instagram.com/kh");
  assert.equal(s.facebook, "https://facebook.com/kh");
  assert.equal(s.website, "https://www.kh.in");
  assert.deepEqual(socialLinks({ socialMediaUrl: "javascript:alert(1)" }), { instagram: null, facebook: null, youtube: null, website: null });
  assert.deepEqual(socialLinks({}), { instagram: null, facebook: null, youtube: null, website: null });
});

test("maps: coordinates > saved link > address > nothing", () => {
  assert.equal(mapsUrl({ latitude: 28.5, longitude: 77.3 }, "directions"), "https://www.google.com/maps/dir/?api=1&destination=28.5,77.3");
  assert.equal(mapsUrl({ latitude: 28.5, longitude: 77.3 }, "place"), "https://www.google.com/maps/search/?api=1&query=28.5,77.3");
  assert.equal(mapsUrl({ latitude: 0, longitude: 0, googleMapsLocation: "https://maps.app.goo.gl/abc" }, "place"), "https://maps.app.goo.gl/abc");
  assert.equal(
    mapsUrl({ completeAddress: "Flat 1, Tower B" }, "directions"),
    "https://www.google.com/maps/search/?api=1&query=Flat%201%2C%20Tower%20B",
  );
  assert.equal(mapsUrl({ latitude: null, longitude: null, googleMapsLocation: "javascript:x" }, "place"), null);
});

test("share link uses the myterraceapp.com business URL", () => {
  const p = sharePayload({ _id: "42", title: "Kashmir Harvest & Dry Fruits", category: "Gourmet" });
  assert.ok(p);
  assert.equal(p!.title, "Kashmir Harvest & Dry Fruits");
  assert.ok(p!.message.endsWith("https://myterraceapp.com/business/kashmir-harvest-and-dry-fruits-42"));
  assert.equal(sharePayload({ title: "x" }), null);
});

// Directory "Local Businesses" card: the logo, never a gallery photo; nothing usable -> null (card shows initials).
test("logoImage prefers the resolved profilePhotoUrl, falls back to logo_url, else null", () => {
  assert.equal(logoImage({ profilePhotoUrl: "https://cdn/x.png", logo_url: "key.png", images: ["https://cdn/photo.jpg"] }), "https://cdn/x.png");
  assert.equal(logoImage({ profilePhotoUrl: "  ", logo_url: "/uploads/logo.png" }), "/uploads/logo.png");
  assert.equal(logoImage({ images: ["https://cdn/photo.jpg"] }), null);
  assert.equal(logoImage({ profilePhotoUrl: null, logo_url: "" }), null);
  assert.equal(logoImage(null), null);
  assert.equal(logoImage(undefined), null);
});

test("socialLinks: dedicated fields win, legacy value fills the gaps, youtube is classified", () => {
  const s = socialLinks({ instagramUrl: "https://instagram.com/a", youtube_url: "youtube.com/@a", socialMediaUrl: "https://youtu.be/x https://instagram.com/old https://a.in" });
  assert.equal(s.instagram, "https://instagram.com/a");
  assert.equal(s.youtube, "https://youtube.com/@a");
  assert.equal(s.website, "https://a.in");
  assert.equal(s.facebook, null);
});

test("normalizeSocialInput: empty clears, http(s) kept, bare host gets https, other schemes rejected", () => {
  assert.equal(normalizeSocialInput("  "), null);
  assert.equal(normalizeSocialInput("https://x.com/a"), "https://x.com/a");
  assert.equal(normalizeSocialInput("x.com/a"), "https://x.com/a");
  assert.equal(normalizeSocialInput("javascript:alert(1)"), undefined);
  assert.equal(normalizeSocialInput("ftp://x.com"), undefined);
  assert.equal(normalizeSocialInput("not a url"), undefined);
});
