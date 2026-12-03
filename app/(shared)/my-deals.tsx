// My Deals: the deals I created, filtered by status chips. Chips come from the server `counts`
// (All always; every other chip only when its count is greater than zero). Cards carry the same
// management actions (Manage Orders, Edit, Broadcast, Extend, Cancel) as everywhere else.

import DealCard from "@/components/deals/DealCard";
import { ChipRow, DealSkeletonList, ListEmpty, ListError, ListFooter } from "@/components/deals/ListStates";
import { DealsHeader } from "@/components/deals/Primitives";
import { useDealActions } from "@/hooks/useDealActions";
import { useDealList } from "@/hooks/useDealList";
import { dealRoutes } from "@/lib/dealRoutes";
import { MY_DEAL_CHIPS, effectiveChip, visibleChips } from "@/lib/dealUi";
import { myDealsKey, useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import type { DealCardData } from "@/types/deals";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function MyDealsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const actions = useDealActions();
  const counts = useDealsStore((s) => s.myDealCounts);
  const loadMyDeals = useDealsStore((s) => s.loadMyDeals);
  const [selected, setSelected] = useState("all");

  const chips = useMemo(() => visibleChips(MY_DEAL_CHIPS, counts), [counts]);
  const status = effectiveChip(selected, MY_DEAL_CHIPS, counts);
  const { list, refresh, more, retry } = useDealList<DealCardData>(myDealsKey(status), (mode) => loadMyDeals(status, mode));

  const { openDetails, openMenu, openManage, openMyOrder, toggleLike, openComments } = actions;
  const renderItem = useCallback(
    ({ item }: { item: DealCardData }) => (
      <DealCard deal={item} onOpen={openDetails} onMenu={openMenu} onManage={openManage} onViewOrder={openMyOrder} onLike={toggleLike} onComment={openComments} />
    ),
    [openDetails, openMenu, openManage, openMyOrder, toggleLike, openComments],
  );

  const loading = list.status === "loading" || (list.status === "idle" && !list.items.length);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.white }}>
      <DealsHeader title="My Deals" onBack={() => (router.canGoBack() ? router.back() : router.replace(dealRoutes.home))} />
      <ChipRow chips={chips} selected={status} onSelect={setSelected} />
      <FlatList
        data={loading ? [] : list.items}
        keyExtractor={(d) => String(d.id)}
        renderItem={renderItem}
        ListEmptyComponent={
          loading ? (
            <DealSkeletonList />
          ) : list.status === "error" ? (
            <ListError message={list.error ?? "Please check your connection and try again."} onRetry={retry} />
          ) : (
            <ListEmpty icon="pricetags-outline" title="No deals here" subtitle={status === "all" ? "Deals you propose will show up here." : "No deals match this filter."} />
          )
        }
        ListFooterComponent={<ListFooter loadingMore={list.loadingMore} error={list.status === "ready" ? list.error : null} onRetry={more} />}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={refresh} tintColor={t.colors.brandDark} />}
        contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 16, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        windowSize={7}
        removeClippedSubviews
      />
      {actions.element}
    </View>
  );
}
