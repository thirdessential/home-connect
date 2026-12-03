// Edit a published deal. The API only allows the description and the images to change
// (PATCH /api/deals/:id); price, goal, units and dates are locked and shown read-only.
// Existing images are sent back as they are (the server normalises URLs to storage keys); newly
// picked photos are uploaded first (POST /api/deals/images).

import { DealsHeader, InfoRow, Section } from "@/components/deals/Primitives";
import { ListError } from "@/components/deals/ListStates";
import GlobalInput from "@/components/UI/GlobalInput";
import InfoBanner from "@/components/UI/InfoBanner";
import Skeleton from "@/components/UI/Skeleton";
import { useToast } from "@/components/common/Toast";
import ImagePickerField from "@/components/form/ImagePickerField";
import ActionButton from "@/components/inputs/ActionButton";
import { dealErrorMessage, parseDealError } from "@/lib/dealErrors";
import { DEAL_CREATION_NOTE, DEAL_LIMITS, formatYmd } from "@/lib/dealForm";
import { formatMoney } from "@/lib/dealMoney";
import { dealRoutes } from "@/lib/dealRoutes";
import { dealsApi } from "@/lib/dealsApi";
import { manageActions } from "@/lib/dealUi";
import { selectDeal, selectDetailMeta, useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const isRemote = (u: string) => /^https?:\/\//i.test(u);

export default function EditDealScreen() {
  const t = useTheme();
  const { showToast } = useToast();
  const { dealId } = useLocalSearchParams<{ dealId?: string }>();
  const id = Array.isArray(dealId) ? dealId[0] : dealId;
  const deal = useDealsStore(selectDeal(id));
  const meta = useDealsStore(selectDetailMeta(id));
  const loadDeal = useDealsStore((s) => s.loadDeal);

  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [seeded, setSeeded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ description?: string; images?: string; general?: string }>({});
  const lock = useRef(false);

  useEffect(() => {
    if (id) void loadDeal(id);
  }, [id, loadDeal]);

  // Seed the form once from the loaded deal (never overwrite what the user is typing on a background refresh).
  useEffect(() => {
    if (deal && !seeded) {
      setDescription(deal.description);
      setImages(deal.images);
      setSeeded(true);
    }
  }, [deal, seeded]);

  const dirty = !!deal && seeded && (description.trim() !== deal.description.trim() || JSON.stringify(images) !== JSON.stringify(deal.images));

  const goBack = useCallback(() => {
    const leave = () => (router.canGoBack() ? router.back() : router.replace(dealRoutes.home));
    if (!dirty || saving) return leave();
    Alert.alert("Discard changes?", "Your edits will be lost.", [
      { text: "Keep Editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: leave },
    ]);
  }, [dirty, saving]);

  if (!id || (!deal && (meta.notFound || meta.error))) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Edit Deal" onBack={goBack} />
        <ListError message={meta.notFound ? "This deal isn't available." : meta.error ?? "Couldn't load this deal."} onRetry={() => id && void loadDeal(id)} />
      </View>
    );
  }
  if (!deal) {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.white }}>
        <DealsHeader title="Edit Deal" onBack={goBack} />
        <View style={{ padding: 16, gap: 12 }}>
          <Skeleton height={140} borderRadius={12} />
          <Skeleton height={100} borderRadius={12} />
        </View>
      </View>
    );
  }

  const allowed = manageActions(deal).edit;

  const save = async () => {
    if (lock.current || !allowed) return;
    const desc = description.trim();
    const next: typeof error = {};
    if (!desc) next.description = "Add a description";
    else if (desc.length > DEAL_LIMITS.descMax) next.description = `Description must be ${DEAL_LIMITS.descMax} characters or fewer`;
    if (images.length > DEAL_LIMITS.images) next.images = `You can add at most ${DEAL_LIMITS.images} images`;
    setError(next);
    if (next.description || next.images) return;

    const body: { description?: string; images?: string[] } = {};
    if (desc !== deal.description.trim()) body.description = desc;
    const imagesChanged = JSON.stringify(images) !== JSON.stringify(deal.images);
    if (!Object.keys(body).length && !imagesChanged) {
      showToast("No changes to save", "info");
      return;
    }
    lock.current = true;
    setSaving(true);
    try {
      if (imagesChanged) {
        const local = images.filter((u) => !isRemote(u));
        const uploaded = local.length ? await dealsApi.uploadImages(local) : [];
        if (uploaded.length !== local.length) throw new Error("Some images could not be uploaded. Please try again.");
        let n = 0;
        // Keep the user's order: existing URLs stay (server normalises them), new files become keys.
        body.images = images.map((u) => (isRemote(u) ? u : uploaded[n++].key));
      }
      await useDealsStore.getState().editDeal(deal.id, body);
      showToast("Deal updated", "success");
      router.back();
    } catch (e) {
      const err = parseDealError(e);
      const next2: typeof error = { general: dealErrorMessage(e, "Couldn't save your changes") };
      if (err.fieldErrors.description) next2.description = err.fieldErrors.description;
      if (err.fieldErrors.images) next2.images = err.fieldErrors.images;
      setError(next2);
      showToast(next2.general ?? "Couldn't save your changes", "error");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.white }} edges={["bottom"]}>
      <DealsHeader title="Edit Deal" onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          <Text style={[t.typography.h4, { color: t.colors.text, fontFamily: "Roboto_700Bold", marginBottom: 12 }]}>{deal.title}</Text>
          {!allowed ? <InfoBanner type="warning" title="Editing is closed" description="This deal can no longer be edited." /> : null}
          <GlobalInput
            textArea
            label="Description *"
            value={description}
            onChangeText={(v) => {
              setDescription(v);
              if (error.description) setError((e) => ({ ...e, description: undefined }));
            }}
            maxLength={DEAL_LIMITS.descMax}
            multiline
            numberOfLines={6}
            editable={allowed}
            error={error.description}
          />
          <Text style={{ alignSelf: "flex-end", fontSize: 12, letterSpacing: 0.25, color: t.colors.secondaryText, marginTop: -8, marginBottom: 8 }}>
            {description.length}/{DEAL_LIMITS.descMax}
          </Text>
          <ImagePickerField label={`Images (max ${DEAL_LIMITS.images})`} mode="multiple" value={images} onChange={setImages} max={DEAL_LIMITS.images} aspectRatios={["16:9", "4:3", "1:1"]} defaultAspectRatio="4:3" disabled={!allowed} />
          {error.images ? <Text style={{ color: t.colors.error, fontSize: 12, marginBottom: 8 }}>{error.images}</Text> : null}

          <Section title="Locked after publishing" style={{ marginTop: 12 }}>
            <InfoRow label="Market price" value={formatMoney(deal.marketPrice)} />
            <InfoRow label="Deal price" value={formatMoney(deal.dealPrice)} />
            <InfoRow label="Minimum goal" value={`${deal.minGoal} units`} />
            <InfoRow label="Maximum orders" value={`${deal.maxUnits} units`} />
            <InfoRow label="Order deadline" value={formatYmd(deal.orderDeadlineDate)} />
            <InfoRow label="Estimated delivery" value={formatYmd(deal.estimatedDeliveryDate)} />
            <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{DEAL_CREATION_NOTE}</Text>
          </Section>
          {error.general ? <Text style={{ color: t.colors.error, marginTop: 12 }}>{error.general}</Text> : null}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8, borderTopWidth: 1, borderColor: t.colors.border }}>
          <ActionButton
            title="Save Changes"
            onPress={save}
            loading={saving}
            disabled={saving || !allowed || !dirty}
            size="lg"
            fullWidth
            containerStyle={{ backgroundColor: !allowed || !dirty ? undefined : t.colors.brandDark, borderRadius: t.radii.medium }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
