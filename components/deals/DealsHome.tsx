// Deals Home (the Deals tab): search, Active / Past tabs and a paged list.
// "Past Deals" only appears when the server says the society has past deals (`hasPast`). My Deals /
// My Orders live on Profile, not here. Pull-to-refresh, skeletons, empty / error / retry states.

import { useBottomNavInset } from "@/hooks/useBottomNavInset";
import { useDealActions } from "@/hooks/useDealActions";
import { useDealList } from "@/hooks/useDealList";
import { homeKey, useDealsStore } from "@/store/useDealsStore";
import { manropeFamily } from "@/theme/fonts";
import { useTheme } from "@/theme/theme";
import type { DealCardData } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DealCard from "./DealCard";
import { ChipRow, DealSkeletonList, ListEmpty, ListError, ListFooter } from "./ListStates";

const SEARCH_DEBOUNCE_MS = 350;

export default function DealsHome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const navInset = useBottomNavInset();
  const actions = useDealActions();

  const hasPast = useDealsStore((s) => s.hasPast);
  const loadHome = useDealsStore((s) => s.loadHome);

  const [tab, setTab] = useState<"active" | "past">("active");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [text]);

  // The Past tab only exists while the society has past deals; fall back to Active if it vanishes.
  const activeTab = tab === "past" && hasPast ? "past" : "active";
  const { list, refresh, more, retry } = useDealList<DealCardData>(homeKey(activeTab, q), (mode) => loadHome(activeTab, q, mode));

  const { openDetails, openMenu, openManage, openMyOrder, toggleLike, openComments } = actions;
  const renderItem = useCallback(
    ({ item }: { item: DealCardData }) => (
      <DealCard deal={item} onOpen={openDetails} onMenu={openMenu} onManage={openManage} onViewOrder={openMyOrder} onLike={toggleLike} onComment={openComments} />
    ),
    [openDetails, openMenu, openManage, openMyOrder, toggleLike, openComments],
  );

  const searching = q.length > 0;
  const showSkeleton = list.status === "loading" || (list.status === "idle" && list.items.length === 0);

  const header = (
    <View>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: t.colors.border, borderRadius: 12, paddingHorizontal: 12, backgroundColor: t.colors.surface }}>
          <Ionicons name="search-outline" size={18} color={t.colors.secondaryText} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Search deals"
            placeholderTextColor={t.colors.secondaryText}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search deals"
            style={{ flex: 1, height: 44, color: t.colors.text, fontSize: 15 }}
          />
          {text ? (
            <Ionicons name="close-circle" size={18} color={t.colors.secondaryText} onPress={() => setText("")} accessibilityLabel="Clear search" />
          ) : null}
        </View>
      </View>
      {hasPast ? (
        <ChipRow
          chips={[
            { key: "active", label: "Active Deals" },
            { key: "past", label: "Past Deals" },
          ]}
          selected={activeTab}
          onSelect={(k) => setTab(k as "active" | "past")}
        />
      ) : (
        <View style={{ height: 8 }} />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.white, paddingTop: insets.top }}>
      <Text style={{ fontFamily: manropeFamily("800"), fontSize: 18, letterSpacing: 0.25, color: t.colors.brandDark, paddingHorizontal: 16, paddingTop: 8 }}>Community Deals</Text>
      <FlatList
        data={showSkeleton ? [] : list.items}
        keyExtractor={(d) => String(d.id)}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          showSkeleton ? (
            <DealSkeletonList />
          ) : list.status === "error" ? (
            <ListError message={list.error ?? "Please check your connection and try again."} onRetry={retry} />
          ) : (
            <ListEmpty
              icon={searching ? "search-outline" : "pricetags-outline"}
              title={searching ? "No deals match your search" : activeTab === "past" ? "No past deals" : "No active deals right now"}
              subtitle={searching ? "Try a different word." : activeTab === "past" ? undefined : "Be the first to propose a wholesale deal for your society."}
            />
          )
        }
        ListFooterComponent={<ListFooter loadingMore={list.loadingMore} error={list.status === "ready" ? list.error : null} onRetry={more} />}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={refresh} tintColor={t.colors.brandDark} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: navInset, flexGrow: 1 }}
        initialNumToRender={3}
        windowSize={7}
        removeClippedSubviews
        showsVerticalScrollIndicator={false}
      />
      {actions.element}
    </View>
  );
}
