import { addressLine } from "@/lib/dealUi";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUserStore } from "@/store/useUserStore";
import { useMemo } from "react";

/**
 * The buyer's delivery address, taken from the profile tower + flat (the server uses the same two
 * fields and answers NO_DELIVERY_ADDRESS when either is missing). `complete` mirrors that check.
 */
export function useDeliveryAddress(): { complete: boolean; line: string; society: string } {
  const user = useUserStore((s) => s.user);
  const selectedSociety = useSocietyStore((s) => s.selectedSociety);
  return useMemo(() => {
    const own = user?.societyId && typeof user.societyId === "object" ? user.societyId : null;
    const society = own?.name || user?.selected_society?.name || selectedSociety?.name || "";
    const rawTower = user?.tower?.trim() || "";
    const flat = user?.flatNo?.trim() || "";
    const towers = [...(own?.towers ?? []), ...(selectedSociety?.towers ?? [])];
    const match = rawTower ? towers.find((tw) => tw._id === rawTower || tw.name === rawTower) : undefined;
    const towerName = match?.name ?? user?.selected_society?.towerName ?? rawTower;
    return { complete: !!rawTower && !!flat, line: addressLine(towerName, flat), society };
  }, [user?.societyId, user?.selected_society?.name, user?.selected_society?.towerName, user?.tower, user?.flatNo, selectedSociety]);
}
