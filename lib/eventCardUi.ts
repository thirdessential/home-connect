// Pure presentation helpers for the Home event card. The server owns every rule
// (phase, registration, capacity); this only turns those fields into a status pill
// and safe progress numbers. Nothing here decides whether someone can join.

import { isPhaseInteractive, phaseUi, type EventPhase, type PhaseTone } from "./eventPhase";
import { eventCardCta, type RegistrationUi } from "./eventRegistration";

export type EventCardBadge = { label: string; tone: PhaseTone };

/**
 * Status pill for a card. An ongoing/completed/cancelled phase wins. While the event
 * is still upcoming the registration state decides: OPEN (green) unless the server
 * says FULL or CLOSED. Without a phase (older server) only an explicit OPEN/JOINED
 * registration shows a pill, so those cards look exactly as before.
 */
export const eventCardBadge = (item: {
  eventPhase?: EventPhase;
  registrationStatus?: string | null;
}): EventCardBadge | null => {
  const ui = phaseUi(item.eventPhase);
  if (ui && ui.label !== "UPCOMING") return { label: ui.label, tone: ui.tone };
  if (item.registrationStatus === "FULL") return { label: "HOUSEFULL", tone: "neutral" };
  if (item.registrationStatus === "CLOSED") return { label: "CLOSED", tone: "neutral" };
  if (ui || item.registrationStatus === "OPEN" || item.registrationStatus === "JOINED") {
    return { label: "OPEN", tone: "brand" };
  }
  return null;
};

/** join = green primary button; joined / organizer = quiet grey; locked = disabled (completed, full, closed, ...). */
export type EventCtaKind = "join" | "joined" | "organizer" | "locked";

export type EventCardState = {
  cta: RegistrationUi & { isOrganizer: boolean };
  kind: EventCtaKind;
  /** Open and not locked out: the date/time/location icons and progress bar render green, otherwise muted slate. */
  active: boolean;
};

/**
 * Which button and which accent a card gets. Reuses eventCardCta (server-driven
 * registration + phase rules), so the organizer never gets a Join button and an
 * ongoing/completed event is always locked; this adds no participation rules.
 */
export const eventCardState = (
  item: { isOwner?: boolean; isJoined?: boolean; registrationStatus?: string | null; eventPhase?: EventPhase },
  fallbackLabel = "Join Event",
): EventCardState => {
  const cta = eventCardCta(item, fallbackLabel);
  const kind: EventCtaKind = cta.isOrganizer ? "organizer" : item.isJoined ? "joined" : cta.disabled ? "locked" : "join";
  return { cta, kind, active: isPhaseInteractive(item.eventPhase) && !cta.disabled };
};

// Even at 0/24 the bar should read as "a progress bar", not an empty line — a small
// minimum fill communicates that without changing the real numbers. Same value the
// Event Details screen uses.
export const MIN_VISIBLE_PROGRESS_PCT = 3;

const toCount = (n: unknown): number => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
};

export type EventProgress = {
  /** Only render the block when the event has a capacity. */
  show: boolean;
  capacity: number;
  /** Spots filled, never negative and never above capacity. */
  joined: number;
  /** Bar width, 0-100, with the minimum visible fill applied. */
  fillPct: number;
  /** People still needed to reach the minimum ("N More to Unlock"); 0 once unlocked. */
  stillNeeded: number;
};

/** Defensive against missing, negative, NaN and over-capacity counts from the feed payload. */
export const eventProgress = (item: { joined?: number; capacity?: number; minParticipants?: number }): EventProgress => {
  const capacity = toCount(item.capacity);
  const rawJoined = toCount(item.joined);
  const joined = capacity > 0 ? Math.min(rawJoined, capacity) : rawJoined;
  const pct = capacity > 0 ? (joined / capacity) * 100 : 0;
  return {
    show: capacity > 0,
    capacity,
    joined,
    fillPct: capacity > 0 ? Math.min(100, Math.max(pct, MIN_VISIBLE_PROGRESS_PCT)) : 0,
    stillNeeded: Math.max(0, toCount(item.minParticipants) - rawJoined),
  };
};
