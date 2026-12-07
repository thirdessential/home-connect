// Pure money helpers for Wholesale Deals. Prices travel as strings with two decimals ("120.00");
// every calculation is done on integer cents so there is never floating point drift. The server's
// totals are authoritative — these helpers only drive previews and display.

/** Max price a seller may enter (server MAX_MONEY_PAISE: ₹ 9,99,999.99). */
export const MAX_PRICE_CENTS = 99_999_999;
/** Deal MRP ceiling: ₹1,00,000 (server DEAL_LIMITS.MAX_MARKET_PAISE). */
export const MAX_MARKET_CENTS = 10_000_000;
/** Deal sale price ceiling: ₹50,000 (server DEAL_LIMITS.MAX_DEAL_PAISE). */
export const MAX_DEAL_CENTS = 5_000_000;
/** Display ceiling: order totals (price x up to 50 units) legitimately exceed MAX_PRICE_CENTS. */
const MAX_DISPLAY_CENTS = 99_999_999_999_999;

/**
 * Parses "120", "120.5", "120.50" (also a number) into integer cents.
 * Returns null for empty, negative, non-numeric, more than two decimals or values beyond the display ceiling.
 */
export function parseCents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "number" ? (Number.isFinite(value) ? String(value) : "") : value.trim();
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return cents <= MAX_DISPLAY_CENTS ? cents : null;
}

/** Like parseCents but enforces the seller price ceiling (form validation). */
export function parsePriceCents(value: string | number | null | undefined): number | null {
  const c = parseCents(value);
  return c !== null && c <= MAX_PRICE_CENTS ? c : null;
}

/** Integer cents -> "120.00". */
export function centsToString(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  const whole = Math.floor(safe / 100);
  const frac = String(safe % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/** Indian digit grouping: 1234567 -> "12,34,567". */
export function groupIndian(whole: string): string {
  if (whole.length <= 3) return whole;
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/**
 * "₹1,200" / "₹1,200.50". Whole-rupee amounts drop ".00" unless `fixed` is set.
 * Accepts the API's money strings or integer cents (`{ cents }`).
 */
export function formatMoney(value: string | number | null | undefined, opts: { fixed?: boolean; cents?: boolean } = {}): string {
  const cents = opts.cents ? (typeof value === "number" ? Math.round(value) : null) : parseCents(value);
  if (cents === null) return "—";
  const [whole, frac] = centsToString(cents).split(".");
  const showFrac = opts.fixed || frac !== "00";
  return `₹${groupIndian(whole)}${showFrac ? `.${frac}` : ""}`;
}

/**
 * ((market - deal) / market) * 100, rounded to two decimals, from integer cents.
 * null unless both prices are valid and the deal price is below the market price (display-only).
 */
export function discountPercent(market: string | number | null | undefined, deal: string | number | null | undefined): number | null {
  const m = parseCents(market);
  const d = parseCents(deal);
  if (m === null || d === null || m <= 0 || d <= 0 || d >= m) return null;
  return Math.round(((m - d) * 10000) / m) / 100;
}

/** 16.67 -> "16.67%", 20 -> "20%". */
export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return `${Number(value.toFixed(2))}%`;
}

/** unit price (cents) x quantity -> cents. */
export function orderTotalCents(unitPriceCents: number, quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 0) return 0;
  return unitPriceCents * quantity;
}

/** (market - unit price) x quantity -> cents, never negative. */
export function savingsCents(marketCents: number, unitPriceCents: number, quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 0) return 0;
  return Math.max(0, marketCents - unitPriceCents) * quantity;
}

/** Order preview for the order sheet: all values are display-only; the server total wins after submit. */
export function previewOrder(
  unitPrice: string,
  marketPrice: string,
  quantity: number,
): { totalCents: number; savingsCents: number; total: string; savings: string } | null {
  const unit = parseCents(unitPrice);
  const market = parseCents(marketPrice);
  if (unit === null || market === null) return null;
  const totalCents = orderTotalCents(unit, quantity);
  const saved = savingsCents(market, unit, quantity);
  return { totalCents, savingsCents: saved, total: centsToString(totalCents), savings: centsToString(saved) };
}
