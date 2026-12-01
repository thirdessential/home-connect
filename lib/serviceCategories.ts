import type { ServiceCategory, ServiceTypeWithCategories } from "@/store/useServiceCategoryStore";

/** Categories of one service type, exactly as the backend sent them ([] for an unknown/empty type). */
export const categoriesOfType = (services: ServiceTypeWithCategories[], serviceTypeId?: string | null): ServiceCategory[] =>
  services.find((s) => s.id === serviceTypeId)?.categories ?? [];

/**
 * Display name for a listing's stored (service_type, category_id). Searches only the given service type when
 * one is known (the same slug can exist under both types), else all. undefined when it is not a current category.
 */
export const categoryNameOf = (
  services: ServiceTypeWithCategories[],
  serviceTypeId?: string | null,
  categoryId?: string | null,
): string | undefined => {
  if (!categoryId) return undefined;
  const scope = serviceTypeId ? services.filter((s) => s.id === serviceTypeId) : services;
  for (const s of scope) {
    const hit = s.categories.find((c) => c.id === categoryId);
    if (hit) return hit.name;
  }
  return undefined;
};
