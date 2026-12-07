// Pure logic behind the Create Wholesale Deal screen (app/(shared)/create-deal.tsx): IST calendar
// helpers, per-field validation, input sanitizers and the API payload. No React / React Native
// imports, so it runs under `npm test`. Limits mirror the API contract (`GET /api/deals/config`);
// the backend stays authoritative for every rule.

import { MAX_DEAL_CENTS, MAX_MARKET_CENTS, centsToString, discountPercent, parseCents, parsePriceCents } from "./dealMoney";
import type { CreateDealPayload, DealConfigLimits } from "@/types/deals";

export const DEAL_UNITS = ["Box", "Dozen", "Gram", "Kg", "Liter", "ml", "Pair", "Pieces", "Plate", "Set", "Others"] as const;

export const DEAL_LIMITS: DealConfigLimits & { customUnitMax: number } = {
  titleMax: 100,
  descMax: 1000,
  minGoalMax: 20,
  maxUnitsMax: 50,
  images: 5,
  customUnitMax: 30,
};

export const DEAL_CREATION_NOTE =
  "Market Price, Deal Price, and Minimum Goal cannot be edited after publishing. The Estimated Delivery Date can only be extended through the dedicated delivery extension process, with a recorded reason and participant notification.";

export const GOAL_HELPER_TEXT =
  "Minimum Goal is a participation target, not a mandatory condition. The deal is automatically confirmed at the order deadline even if the goal is not reached, as long as at least one order exists (for example, goal 20 with 12 units ordered is Confirmed, not Failed). Minimum Goal and Maximum Orders count total units, not buyers.";

// ---- IST calendar dates ---------------------------------------------------------------------------

const IST_OFFSET_MS = 330 * 60_000;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n: number) => String(n).padStart(2, "0");

/** True for a real calendar date written as YYYY-MM-DD. */
export function isYmd(value: string | null | undefined): value is string {
  const m = YMD.exec(value ?? "");
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** Today's calendar date in India (IST), whatever the device's own timezone is. */
export function istToday(now: Date = new Date()): string {
  const d = new Date(now.getTime() + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** YYYY-MM-DD plus N calendar days (negative allowed). */
export function addDaysYmd(ymd: string, days: number): string {
  const m = YMD.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Lexicographic compare is correct for zero-padded YYYY-MM-DD. */
export const compareYmd = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** "2026-12-20" -> "20 Dec 2026" (calendar date, no timezone shift). Empty/invalid input -> "". */
export function formatYmd(ymd: string | null | undefined): string {
  const m = YMD.exec((ymd ?? "").slice(0, 10));
  if (!m) return "";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Local-midnight Date for a picker's min/max (the picker works in device-local time). */
export function ymdToLocalDate(ymd: string): Date {
  const m = YMD.exec(ymd);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Earliest allowed order deadline: tomorrow (IST). */
export const minDeadlineYmd = (today: string) => addDaysYmd(today, 1);

/** Earliest allowed delivery date: strictly after the deadline (and always in the future). */
export const minDeliveryYmd = (deadline: string, today: string) =>
  addDaysYmd(isYmd(deadline) && compareYmd(deadline, today) > 0 ? deadline : today, 1);

/** "Orders close at the end of 20 Dec 2026 (11:59 PM IST)". Empty until a deadline is picked. */
export function cutoffText(deadlineYmd: string | null | undefined): string {
  const label = formatYmd(deadlineYmd);
  return label ? `Orders close at the end of ${label} (11:59 PM IST)` : "";
}

// ---- Input sanitizers -----------------------------------------------------------------------------

/** Keeps digits and at most one dot, at most two decimals ("12..5x" -> "12.5"). */
export function sanitizeMoneyInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, "");
  const dot = cleaned.indexOf(".");
  if (dot === -1) return cleaned.slice(0, 7);
  const whole = cleaned.slice(0, dot).slice(0, 7);
  const frac = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${frac}`;
}

/** Digits only, bounded length. */
export const sanitizeIntInput = (text: string, maxDigits = 3) => text.replace(/\D/g, "").slice(0, maxDigits);

// ---- Form values ----------------------------------------------------------------------------------

export type DealFormValues = {
  /** Numeric (MySQL) society id as a string, as the contract requires an integer. */
  societyId: string | null;
  title: string;
  description: string;
  marketPrice: string;
  dealPrice: string;
  images: string[];
  unit: string | null;
  customUnit: string;
  minGoal: string;
  maxUnits: string;
  orderDeadlineDate: string;
  estimatedDeliveryDate: string;
  moneyBackGuarantee: boolean;
  openBoxDelivery: boolean;
  freeSamples: boolean;
};

/** The integer society id the API needs, from a society record ({ id } or a numeric-string `_id`); null if unknown. */
export function numericSocietyId(s: { id?: number | string | null; _id?: string | null } | null | undefined): string | null {
  if (!s) return null;
  for (const c of [s.id, s._id]) {
    if (c !== undefined && c !== null && /^\d{1,9}$/.test(String(c))) return String(Number(c));
  }
  return null;
}

export const initialDealFormValues = (): DealFormValues => ({
  societyId: null,
  title: "",
  description: "",
  marketPrice: "",
  dealPrice: "",
  images: [],
  unit: null,
  customUnit: "",
  minGoal: "",
  maxUnits: "",
  orderDeadlineDate: "",
  estimatedDeliveryDate: "",
  moneyBackGuarantee: false,
  openBoxDelivery: false,
  freeSamples: false,
});

export type DealFormField =
  | "societyId"
  | "title"
  | "description"
  | "marketPrice"
  | "dealPrice"
  | "images"
  | "unit"
  | "customUnit"
  | "minGoal"
  | "maxUnits"
  | "orderDeadlineDate"
  | "estimatedDeliveryDate";

export type DealFieldErrors = Partial<Record<DealFormField, string>>;
export type DealFormStep = 1 | 2 | 3;

/** Fields in on-screen order per step (used to scroll to the first invalid one). */
export const DEAL_STEP_FIELDS: Record<DealFormStep, DealFormField[]> = {
  1: ["societyId", "title", "description", "marketPrice", "dealPrice", "images", "unit", "customUnit"],
  2: ["minGoal", "maxUnits", "orderDeadlineDate", "estimatedDeliveryDate"],
  3: [],
};

export type DealValidationContext = {
  /** Server/IST calendar date. Defaults to the device clock converted to IST. */
  today?: string;
  /** Staff must choose a society for the deal. */
  requireSociety?: boolean;
  limits?: Partial<DealConfigLimits & { customUnitMax: number }>;
};

const parseWholeNumber = (text: string): number | null => (/^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : null);

/** Shown (display only) once both prices are valid: "16.67". */
/**
 * Instant (onChange) price checks: only for what the user has already typed, so an empty field is never an
 * error here (the step validation handles "required" on Next). Re-evaluated on every keystroke of EITHER price.
 */
export const MARKET_MAX_MESSAGE = "Market price cannot exceed ₹1,00,000.";
export const DEAL_MAX_MESSAGE = "Deal price cannot exceed ₹50,000.";
const INVALID_PRICE = "Enter a valid price (up to 2 decimals)";

export function livePriceErrors(v: Pick<DealFormValues, "marketPrice" | "dealPrice">): { marketPrice?: string; dealPrice?: string } {
  const out: { marketPrice?: string; dealPrice?: string } = {};
  // parseCents (not parsePriceCents) so an over-limit amount reads as "too high", while junk / negatives read as invalid.
  const mText = v.marketPrice.trim();
  const dText = v.dealPrice.trim();
  const market = mText ? parseCents(mText) : null;
  const deal = dText ? parseCents(dText) : null;
  if (mText && market === null) out.marketPrice = INVALID_PRICE;
  else if (market !== null && market <= 0) out.marketPrice = "Market price must be greater than zero.";
  else if (market !== null && market > MAX_MARKET_CENTS) out.marketPrice = MARKET_MAX_MESSAGE;
  if (dText && deal === null) out.dealPrice = INVALID_PRICE;
  else if (deal !== null && deal <= 0) out.dealPrice = "Deal price must be greater than zero.";
  else if (deal !== null && deal > MAX_DEAL_CENTS) out.dealPrice = DEAL_MAX_MESSAGE;
  else if (deal !== null && market !== null && market > 0 && deal >= market) out.dealPrice = "Deal price must be less than market price.";
  return out;
}

export function dealDiscountPercent(v: Pick<DealFormValues, "marketPrice" | "dealPrice">): number | null {
  return discountPercent(v.marketPrice, v.dealPrice);
}

const validateStep1 = (v: DealFormValues, ctx: DealValidationContext): DealFieldErrors => {
  const e: DealFieldErrors = {};
  const limits = { ...DEAL_LIMITS, ...ctx.limits };
  if (ctx.requireSociety && !v.societyId) e.societyId = "Select the society for this deal";

  const title = v.title.trim();
  if (!title) e.title = "Enter an item title";
  else if (title.length > limits.titleMax) e.title = `Title must be ${limits.titleMax} characters or fewer`;

  const description = v.description.trim();
  if (!description) e.description = "Add a description";
  else if (description.length > limits.descMax) e.description = `Description must be ${limits.descMax} characters or fewer`;

  const market = parsePriceCents(v.marketPrice);
  if (!v.marketPrice.trim()) e.marketPrice = "Enter the market price";
  else if (market === null) e.marketPrice = (parseCents(v.marketPrice) ?? 0) > MAX_MARKET_CENTS ? MARKET_MAX_MESSAGE : "Enter a valid price (up to 2 decimals)";
  else if (market <= 0) e.marketPrice = "Market price must be greater than 0";
  else if (market > MAX_MARKET_CENTS) e.marketPrice = MARKET_MAX_MESSAGE;

  const deal = parsePriceCents(v.dealPrice);
  if (!v.dealPrice.trim()) e.dealPrice = "Enter the deal price";
  else if (deal === null) e.dealPrice = (parseCents(v.dealPrice) ?? 0) > MAX_DEAL_CENTS ? DEAL_MAX_MESSAGE : "Enter a valid price (up to 2 decimals)";
  else if (deal <= 0) e.dealPrice = "Deal price must be greater than 0";
  else if (deal > MAX_DEAL_CENTS) e.dealPrice = DEAL_MAX_MESSAGE;
  else if (market !== null && market > 0 && deal >= market) e.dealPrice = "Deal price must be less than market price.";

  if (v.images.length > limits.images) e.images = `You can add at most ${limits.images} images`;

  if (!v.unit) e.unit = "Select a unit";
  else if (!(DEAL_UNITS as readonly string[]).includes(v.unit)) e.unit = "Select a valid unit";
  else if (v.unit === "Others") {
    const custom = v.customUnit.trim();
    if (!custom) e.customUnit = "Enter the unit";
    else if (custom.length > limits.customUnitMax) e.customUnit = `Unit must be ${limits.customUnitMax} characters or fewer`;
  }
  return e;
};

const validateStep2 = (v: DealFormValues, ctx: DealValidationContext): DealFieldErrors => {
  const e: DealFieldErrors = {};
  const limits = { ...DEAL_LIMITS, ...ctx.limits };
  const today = ctx.today && isYmd(ctx.today) ? ctx.today : istToday();

  const goal = parseWholeNumber(v.minGoal);
  if (!v.minGoal.trim()) e.minGoal = "Enter the minimum goal";
  else if (goal === null || goal < 1 || goal > limits.minGoalMax) e.minGoal = `Minimum goal must be a whole number from 1 to ${limits.minGoalMax}`;

  const cap = parseWholeNumber(v.maxUnits);
  if (!v.maxUnits.trim()) e.maxUnits = "Enter the maximum orders";
  else if (cap === null || cap < 1 || cap > limits.maxUnitsMax) e.maxUnits = `Maximum orders must be a whole number from 1 to ${limits.maxUnitsMax}`;
  else if (goal !== null && goal >= 1 && cap < goal) e.maxUnits = "Maximum orders can't be less than the minimum goal";

  const deadline = v.orderDeadlineDate;
  if (!deadline) e.orderDeadlineDate = "Select the order interest deadline";
  else if (!isYmd(deadline)) e.orderDeadlineDate = "Select a valid date";
  else if (compareYmd(deadline, minDeadlineYmd(today)) < 0) e.orderDeadlineDate = "Order deadline must be tomorrow or later";

  const delivery = v.estimatedDeliveryDate;
  if (!delivery) e.estimatedDeliveryDate = "Select the estimated delivery date";
  else if (!isYmd(delivery)) e.estimatedDeliveryDate = "Select a valid date";
  else if (compareYmd(delivery, today) <= 0) e.estimatedDeliveryDate = "Delivery date must be in the future";
  else if (isYmd(deadline) && compareYmd(delivery, deadline) <= 0) e.estimatedDeliveryDate = "Delivery date must be after the order deadline";
  return e;
};

/** Every invalid field of one step, all at once. Pure: never changes `values`. */
export function validateDealStep(step: DealFormStep, values: DealFormValues, ctx: DealValidationContext = {}): DealFieldErrors {
  if (step === 1) return validateStep1(values, ctx);
  if (step === 2) return validateStep2(values, ctx);
  return {};
}

/** Steps 1-2 (step 3 only holds optional toggles). */
export function validateDealForm(values: DealFormValues, ctx: DealValidationContext = {}): DealFieldErrors {
  return { ...validateStep1(values, ctx), ...validateStep2(values, ctx) };
}

export const stepOfDealField = (field: DealFormField): DealFormStep =>
  ([1, 2, 3] as const).find((s) => DEAL_STEP_FIELDS[s].includes(field)) ?? 1;

export const firstInvalidDealField = (step: DealFormStep, errors: DealFieldErrors): DealFormField | null =>
  DEAL_STEP_FIELDS[step].find((f) => errors[f]) ?? null;

/** What the UI paints red: flagged fields that are STILL invalid (a corrected field clears at once). */
export const visibleDealErrors = (flagged: readonly DealFormField[], live: DealFieldErrors): DealFieldErrors => {
  const out: DealFieldErrors = {};
  for (const f of flagged) if (live[f]) out[f] = live[f];
  return out;
};

// ---- API payload ----------------------------------------------------------------------------------

/**
 * Body for POST /api/deals. `imageKeys` are the keys returned by POST /api/deals/images. Prices are
 * normalised to two decimals; locked/derived fields (role, status, discount) are never sent.
 */
export function buildCreateDealPayload(
  v: DealFormValues,
  imageKeys: string[],
  clientRequestId: string,
  opts: { includeSociety?: boolean } = {},
): CreateDealPayload {
  const market = parseCents(v.marketPrice) ?? 0;
  const deal = parseCents(v.dealPrice) ?? 0;
  return {
    title: v.title.trim(),
    description: v.description.trim(),
    marketPrice: centsToString(market),
    dealPrice: centsToString(deal),
    unit: v.unit as string,
    ...(v.unit === "Others" ? { customUnit: v.customUnit.trim() } : {}),
    images: imageKeys,
    minGoal: Number(v.minGoal),
    maxUnits: Number(v.maxUnits),
    orderDeadlineDate: v.orderDeadlineDate,
    estimatedDeliveryDate: v.estimatedDeliveryDate,
    trust: {
      moneyBackGuarantee: v.moneyBackGuarantee,
      openBoxDelivery: v.openBoxDelivery,
      freeSamples: v.freeSamples,
    },
    ...(opts.includeSociety && v.societyId ? { societyId: Number(v.societyId) } : {}),
    clientRequestId,
  };
}

/** RFC-4122-shaped v4 id for the duplicate-publish guard (not a secret, so Math.random is acceptable). */
export function newClientRequestId(random: () => number = Math.random): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(random() * 16);
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
