import { categoriesOfType, categoryNameOf } from "@/lib/serviceCategories";
import { useServiceCategoryStore } from "@/store/useServiceCategoryStore";
import { useCallback, useEffect, useMemo } from "react";

/**
 * Service types (Daily Help & Home Services / Professional Services) and their categories, fetched from the
 * backend — the single source for the add-service form, the helper form, filters and category labels.
 */
export function useServiceCategories() {
  const services = useServiceCategoryStore((s) => s.services);
  const loading = useServiceCategoryStore((s) => s.loading);
  const fetchServiceCategories = useServiceCategoryStore((s) => s.fetchServiceCategories);

  useEffect(() => {
    void fetchServiceCategories();
  }, [fetchServiceCategories]);

  const serviceTypes = useMemo(() => services.map(({ id, name }) => ({ id, name })), [services]);

  const categoriesFor = useCallback((serviceTypeId?: string | null) => categoriesOfType(services, serviceTypeId), [services]);

  /** Display name for a listing's stored (service_type, category_id); undefined when it is not a current category. */
  const categoryName = useCallback(
    (serviceTypeId?: string | null, categoryId?: string | null) => categoryNameOf(services, serviceTypeId, categoryId),
    [services],
  );

  return { serviceTypes, categoriesFor, categoryName, loading };
}
