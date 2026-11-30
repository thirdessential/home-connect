import assert from "node:assert/strict";
import { test } from "node:test";
import { eventCardBadge, eventCardState, eventProgress, MIN_VISIBLE_PROGRESS_PCT } from "../eventCardUi";

// The card renders these labels uppercased (textTransform), so compare the uppercased text.
const view = (item: Parameters<typeof eventCardState>[0], fallback?: string) => {
  const s = eventCardState(item, fallback);
  return { label: s.cta.label.toUpperCase(), kind: s.kind, disabled: s.cta.disabled, active: s.active };
};

test("open + joinable -> JOIN EVENT, green primary button, green icons", () => {
  assert.deepEqual(view({ eventPhase: "upcoming", registrationStatus: "OPEN" }), { label: "JOIN EVENT", kind: "join", disabled: false, active: true });
});

test("no capacity falls back to the RSVP label, still a green primary button", () => {
  assert.deepEqual(view({ eventPhase: "upcoming", registrationStatus: "OPEN" }, "RSVP"), { label: "RSVP", kind: "join", disabled: false, active: true });
});

test("already joined (upcoming) -> JOINED, enabled so the details screen can leave, green icons", () => {
  assert.deepEqual(view({ eventPhase: "upcoming", isJoined: true, registrationStatus: "JOINED" }), { label: "JOINED", kind: "joined", disabled: false, active: true });
});

test("organizer's own open event -> YOUR EVENT, never a Join button, green icons", () => {
  const s = view({ eventPhase: "upcoming", isOwner: true, registrationStatus: "OPEN" });
  assert.deepEqual(s, { label: "YOUR EVENT", kind: "organizer", disabled: false, active: true });
  // Even if the server also marks them joined, the organizer state wins.
  assert.equal(view({ eventPhase: "upcoming", isOwner: true, isJoined: true }).kind, "organizer");
});

test("completed event -> EVENT COMPLETED locked + muted icons; organizer keeps YOUR EVENT (disabled, muted)", () => {
  assert.deepEqual(view({ eventPhase: "completed", registrationStatus: "COMPLETED" }), { label: "EVENT COMPLETED", kind: "locked", disabled: true, active: false });
  assert.deepEqual(view({ eventPhase: "completed", isOwner: true, registrationStatus: "COMPLETED" }), { label: "YOUR EVENT", kind: "organizer", disabled: true, active: false });
  // A stale OPEN registration cannot re-enable a completed event.
  assert.deepEqual(view({ eventPhase: "completed", registrationStatus: "OPEN" }), { label: "EVENT COMPLETED", kind: "locked", disabled: true, active: false });
});

test("joined participant on a completed event keeps JOINED but disabled and muted", () => {
  assert.deepEqual(view({ eventPhase: "completed", isJoined: true }), { label: "JOINED", kind: "joined", disabled: true, active: false });
});

test("ongoing event is locked and muted", () => {
  assert.deepEqual(view({ eventPhase: "ongoing", registrationStatus: "STARTED" }), { label: "EVENT IN PROGRESS", kind: "locked", disabled: true, active: false });
});

test("full / closed / cancelled upcoming events are locked with muted icons", () => {
  assert.deepEqual(view({ eventPhase: "upcoming", registrationStatus: "FULL" }), { label: "HOUSEFULL", kind: "locked", disabled: true, active: false });
  assert.deepEqual(view({ eventPhase: "upcoming", registrationStatus: "CLOSED" }), { label: "REGISTRATION CLOSED", kind: "locked", disabled: true, active: false });
  assert.deepEqual(view({ eventPhase: "upcoming", registrationStatus: "CANCELLED" }), { label: "EVENT CANCELLED", kind: "locked", disabled: true, active: false });
});

test("cancelled phase is never green even if the registration status is stale", () => {
  assert.equal(eventCardState({ eventPhase: "cancelled", registrationStatus: "OPEN" }).active, false);
});

test("older server without a phase keeps the registration-driven behaviour", () => {
  assert.deepEqual(view({ registrationStatus: "OPEN" }), { label: "JOIN EVENT", kind: "join", disabled: false, active: true });
  assert.deepEqual(view({ registrationStatus: "FULL" }), { label: "HOUSEFULL", kind: "locked", disabled: true, active: false });
});

test("upcoming + open registration -> green OPEN", () => {
  assert.deepEqual(eventCardBadge({ eventPhase: "upcoming", registrationStatus: "OPEN" }), { label: "OPEN", tone: "brand" });
  assert.deepEqual(eventCardBadge({ eventPhase: "upcoming", registrationStatus: "JOINED" }), { label: "OPEN", tone: "brand" });
  assert.deepEqual(eventCardBadge({ eventPhase: "upcoming" }), { label: "OPEN", tone: "brand" });
});

test("completed / ongoing / cancelled phases win over a stale registration status", () => {
  assert.deepEqual(eventCardBadge({ eventPhase: "completed", registrationStatus: "OPEN" }), { label: "COMPLETED", tone: "neutral" });
  assert.deepEqual(eventCardBadge({ eventPhase: "ongoing", registrationStatus: "OPEN" }), { label: "ONGOING", tone: "warning" });
  assert.deepEqual(eventCardBadge({ eventPhase: "cancelled", registrationStatus: "OPEN" }), { label: "CANCELLED", tone: "danger" });
});

test("upcoming but full or closed is not shown as OPEN", () => {
  assert.deepEqual(eventCardBadge({ eventPhase: "upcoming", registrationStatus: "FULL" }), { label: "HOUSEFULL", tone: "neutral" });
  assert.deepEqual(eventCardBadge({ eventPhase: "upcoming", registrationStatus: "CLOSED" }), { label: "CLOSED", tone: "neutral" });
});

test("older server without a phase keeps its behaviour: pill only for an explicit OPEN/JOINED", () => {
  assert.equal(eventCardBadge({}), null);
  assert.equal(eventCardBadge({ registrationStatus: "STARTED" }), null);
  assert.deepEqual(eventCardBadge({ registrationStatus: "OPEN" }), { label: "OPEN", tone: "brand" });
  assert.deepEqual(eventCardBadge({ registrationStatus: "FULL" }), { label: "HOUSEFULL", tone: "neutral" });
});

test("progress: spots filled, bar width and unlock count from real numbers", () => {
  const p = eventProgress({ joined: 3, capacity: 4, minParticipants: 4 });
  assert.deepEqual([p.show, p.joined, p.fillPct, p.stillNeeded], [true, 3, 75, 1]);
});

test("progress: an empty event still shows a minimum visible bar", () => {
  const p = eventProgress({ joined: 0, capacity: 24, minParticipants: 2 });
  assert.equal(p.fillPct, MIN_VISIBLE_PROGRESS_PCT);
  assert.equal(p.stillNeeded, 2);
});

test("progress: never negative, never above 100%, never counts past capacity", () => {
  assert.deepEqual(
    (({ joined, fillPct, stillNeeded }) => ({ joined, fillPct, stillNeeded }))(eventProgress({ joined: -5, capacity: 10, minParticipants: 3 })),
    { joined: 0, fillPct: MIN_VISIBLE_PROGRESS_PCT, stillNeeded: 3 },
  );
  const over = eventProgress({ joined: 15, capacity: 10, minParticipants: 4 });
  assert.deepEqual([over.joined, over.fillPct, over.stillNeeded], [10, 100, 0]);
});

test("progress: missing / NaN / zero capacity hides the block", () => {
  for (const item of [{}, { capacity: 0, joined: 4 }, { capacity: NaN, joined: 2 }, { capacity: -3 }]) {
    const p = eventProgress(item as any);
    assert.equal(p.show, false);
    assert.equal(p.fillPct, 0);
  }
  assert.equal(eventProgress({ joined: NaN, capacity: 8, minParticipants: undefined }).joined, 0);
});

test("unlock hint disappears once the minimum is reached", () => {
  assert.equal(eventProgress({ joined: 5, capacity: 10, minParticipants: 5 }).stillNeeded, 0);
  assert.equal(eventProgress({ joined: 7, capacity: 10, minParticipants: 5 }).stillNeeded, 0);
});
