// My Orders (Wholesale Deals): orders I placed, filtered by status chips driven by the server `counts`
// (non-empty only; "Delivery Issue" only when its count > 0). A card opens Order Details; Cancel / Report Issue
// live in the three-dots menu (server `canCancel` / `canReportIssue`).

import { ChipRow, DealSkeletonList, ListEmpty, ListError, ListFooter } from "@/components/deals/ListStates";
import OrderRow from "@/components/deals/OrderRow";
import { DealsHeader } from "@/components/deals/Primitives";
import { useDealActions } from "@/hooks/useDealActions";
import { useDealList } from "@/hooks/useDealList";
import { dealRoutes } from "@/lib/dealRoutes";
import { MY_ORDER_CHIPS, effectiveChip, visibleChips } from "@/lib/dealUi";
import { myOrdersKey, useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import type { DealOrder, MyOrderItem } from "@/types/deals";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function MyDealOrdersScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const actions = useDealActions();
  const counts = useDealsStore((s) => s.myOrderCounts);
  const loadMyOrders = useDealsStore((s) => s.loadMyOrders);
  const [selected, setSelected] = useState("all");

  const chips = useMemo(() => visibleChips(MY_ORDER_CHIPS, counts), [counts]);
  const status = effectiveChip(selected, MY_ORDER_CHIPS, counts);
  const { list, refresh, more, retry } = useDealList<MyOrderItem>(myOrdersKey(status), (mode) => loadMyOrders(status, mode));

  const { openMenu, rate } = actions;
  const openOrder = useCallback((order: DealOrder) => router.push(dealRoutes.orderDetails(order.id)), []);
  const renderItem = useCallback(
    ({ item }: { item: MyOrderItem }) => <OrderRow order={item.order} deal={item.deal} onOpen={openOrder} onMenu={openMenu} onRate={rate} />,
    [openOrder, openMenu, rate],
  );

  const loading = list.status === "loading" || (list.status === "idle" && !list.items.length);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.white }}>
      <DealsHeader title="My Orders" onBack={() => (router.canGoBack() ? router.back() : router.replace(dealRoutes.home))} />
      <ChipRow chips={chips} selected={status} onSelect={setSelected} />
      <FlatList
        data={loading ? [] : list.items}
        keyExtractor={(it) => String(it.order.id)}
        renderItem={renderItem}
        ListEmptyComponent={
          loading ? (
            <DealSkeletonList count={2} />
          ) : list.status === "error" ? (
            <ListError message={list.error ?? "Please check your connection and try again."} onRetry={retry} />
          ) : (
            <ListEmpty icon="receipt-outline" title="No orders here" subtitle={status === "all" ? "Orders you place on wholesale deals will show up here." : "No orders match this filter."} />
          )
        }
        ListFooterComponent={<ListFooter loadingMore={list.loadingMore} error={list.status === "ready" ? list.error : null} onRetry={more} />}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={refresh} tintColor={t.colors.brandDark} />}
        contentContainerStyle={{ paddingTop: 6, paddingBottom: insets.bottom + 16, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        windowSize={7}
        removeClippedSubviews
      />
      {actions.element}
    </View>
  );
}
