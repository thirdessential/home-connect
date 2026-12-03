// Pure (react-native free) pieces of deal sharing, so they can be unit-tested under node.
import type { DealCardData } from "../types/deals";
import { formatMoney } from "./dealMoney";
import { buildShareUrl } from "./links";

export type Shareable = Pick<DealCardData, "id" | "title" | "unitLabel" | "dealPrice" | "marketPrice">;

export function dealShareLink(deal: Pick<DealCardData, "id" | "title">): string | null {
  return buildShareUrl("deal", deal.id, deal.title);
}

export function dealShareBody(deal: Pick<Shareable, "unitLabel" | "dealPrice" | "marketPrice">): string {
  return `${formatMoney(deal.dealPrice)} per ${deal.unitLabel} (market price ${formatMoney(deal.marketPrice)}). Join this wholesale deal in our society.`;
}

/** Same layout as Post / Poll / Event sharing (components/home/FeedActions): title, body, public link, footer. */
export function dealShareMessage(deal: Shareable): string {
  return [deal.title, dealShareBody(deal), dealShareLink(deal), "Shared via HomeConnect"].filter(Boolean).join("\n\n");
}
