// Sharing a deal works exactly like Post / Poll / Event sharing (components/home/FeedActions): the native
// share sheet with `title`, a message of [title, body, public link, "Shared via HomeConnect"], where the
// link is `https://myterraceapp.com/deal/<slug>-<id>` (opens Deal Details through the share-link router).

import { dealShareMessage, type Shareable } from "@/lib/dealShareText";
import { Share } from "react-native";

export { dealShareBody, dealShareLink, dealShareMessage } from "@/lib/dealShareText";

/** Opens the system share sheet. Resolves false only when sharing failed (dismissing the sheet is fine). */
export async function shareDeal(deal: Shareable): Promise<boolean> {
  try {
    await Share.share({ title: deal.title || "HomeConnect", message: dealShareMessage(deal) });
    return true;
  } catch {
    return false;
  }
}
