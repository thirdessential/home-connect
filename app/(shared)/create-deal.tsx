// Create Wholesale Deal — 3 steps, same architecture as Create Event:
//   1 Describe Your Wholesale Deal · 2 Define Your Rules to a Successful Deal · 3 Build Trust (+ preview).
// Validation is the pure lib/dealForm module (a failed Next flags every invalid field at once; a
// flagged field clears the moment it is valid). Publishing uploads images (POST /api/deals/images,
// field `dealimage`), then creates the deal with a stable clientRequestId so a retry/double tap can
// never create two deals.

import { DealsHeader, FieldError, Section } from "@/components/deals/Primitives";
import DealPreview from "@/components/deals/DealPreview";
import GlobalInput from "@/components/UI/GlobalInput";
import Select from "@/components/UI/Select";
import { useToast } from "@/components/common/Toast";
import { DatePickerField } from "@/components/form/DatePickerField";
import ImagePickerField from "@/components/form/ImagePickerField";
import ActionButton from "@/components/inputs/ActionButton";
import InfoBanner from "@/components/UI/InfoBanner";
import {
  DEAL_CREATION_NOTE,
  DEAL_LIMITS,
  DEAL_STEP_FIELDS,
  DEAL_UNITS,
  GOAL_HELPER_TEXT,
  buildCreateDealPayload,
  cutoffText,
  dealDiscountPercent,
  firstInvalidDealField,
  initialDealFormValues,
  istToday,
  livePriceErrors,
  minDeadlineYmd,
  minDeliveryYmd,
  newClientRequestId,
  sanitizeIntInput,
  sanitizeMoneyInput,
  stepOfDealField,
  validateDealForm,
  validateDealStep,
  visibleDealErrors,
  ymdToLocalDate,
  type DealFieldErrors,
  type DealFormField,
  type DealFormStep,
  type DealFormValues,
} from "@/lib/dealForm";
import { dealErrorMessage, parseDealError } from "@/lib/dealErrors";
import { formatMoney, formatPercent } from "@/lib/dealMoney";
import { dealRoutes } from "@/lib/dealRoutes";
import { dealsApi } from "@/lib/dealsApi";
import { useDealsStore } from "@/store/useDealsStore";
import { useSocietyStore } from "@/store/useSocietyStore";
import { useUserStore } from "@/store/useUserStore";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ViewRef = ComponentRef<typeof View>;
type ScrollViewRef = ComponentRef<typeof ScrollView>;

const STEP_LABELS = ["Describe Your Wholesale Deal", "Define Your Rules to a Successful Deal", "Build Trust"];
const STEP_NEXT = ["Next: Define Your Rules", "Next: Build Trust", "Publish Deal"];
const UNIT_OPTIONS = DEAL_UNITS.map((u) => ({ id: u, name: u }));

export default function CreateDealScreen() {
  const t = useTheme();
  const { showToast } = useToast();
  const user = useUserStore((s) => s.user);
  const selectedSociety = useSocietyStore((s) => s.selectedSociety);
  const config = useDealsStore((s) => s.config);
  const loadConfig = useDealsStore((s) => s.loadConfig);

  const [initial] = useState(() => initialDealFormValues());
  const [values, setValues] = useState<DealFormValues>(initial);
  const [step, setStep] = useState<DealFormStep>(1);
  const [flagged, setFlagged] = useState<DealFormField[]>([]);
  const [serverErrors, setServerErrors] = useState<DealFieldErrors>({});
  const [openPicker, setOpenPicker] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);

  // One id per form session: a retry after a timeout resolves to the same deal on the server.
  const requestId = useRef(newClientRequestId());
  const publishLock = useRef(false);
  // Images already uploaded in this session (uri -> key) so a retry never uploads twice.
  const uploaded = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const today = config?.today && /^\d{4}-\d{2}-\d{2}$/.test(config.today) ? config.today : istToday();
  const limits = useMemo(() => ({ ...DEAL_LIMITS, ...(config?.limits ?? {}) }), [config?.limits]);

  const set = useCallback(<K extends keyof DealFormValues>(key: K, value: DealFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setServerErrors((e) => (key in e ? { ...e, [key as DealFormField]: undefined } : e));
  }, []);

  // ---- Validation ---------------------------------------------------------------------------------
  const ctx = useMemo(() => ({ today, requireSociety: false, limits }), [today, limits]);
  const liveErrors = validateDealStep(step, values, ctx);
  const visible = visibleDealErrors(flagged, liveErrors);
  const errors: DealFieldErrors = { ...visible };
  for (const [k, v] of Object.entries(serverErrors)) if (v && stepOfDealField(k as DealFormField) === step) errors[k as DealFormField] = v;
  // Price rules are checked on every keystroke (red border + inline message) and block Next / Publish until fixed.
  const livePrice = livePriceErrors(values);
  if (livePrice.marketPrice) errors.marketPrice = livePrice.marketPrice;
  if (livePrice.dealPrice) errors.dealPrice = livePrice.dealPrice;
  const priceBlocked = !!(livePrice.marketPrice || livePrice.dealPrice);

  // ---- Scroll to first invalid field ---------------------------------------------------------------
  const scrollRef = useRef<ScrollViewRef>(null);
  const contentRef = useRef<ViewRef>(null);
  const anchors = useRef<Partial<Record<DealFormField, ViewRef | null>>>({});
  const anchor = (f: DealFormField) => ({
    ref: (el: ViewRef | null) => {
      anchors.current[f] = el;
    },
    collapsable: false as const,
  });
  const [scrollTarget, setScrollTarget] = useState<{ field: DealFormField; n: number } | null>(null);
  useEffect(() => {
    if (!scrollTarget) return;
    const id = requestAnimationFrame(() => {
      const el = anchors.current[scrollTarget.field];
      const content = contentRef.current;
      if (!el || !content) return;
      el.measureLayout(content, (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 24), animated: true }), () => {});
    });
    return () => cancelAnimationFrame(id);
  }, [scrollTarget]);

  const flag = (errs: DealFieldErrors, onStep: DealFormStep) => {
    setFlagged((prev) => Array.from(new Set([...prev, ...(Object.keys(errs) as DealFormField[])])));
    const first = firstInvalidDealField(onStep, errs);
    if (first) setScrollTarget({ field: first, n: Date.now() });
  };

  // ---- Exit handling --------------------------------------------------------------------------------
  const isDirty = !published && JSON.stringify(values) !== JSON.stringify(initial);
  const requestExit = useCallback(() => {
    if (publishing) return;
    if (step > 1) {
      setStep((s) => (s - 1) as DealFormStep);
      return;
    }
    if (!isDirty) {
      router.back();
      return;
    }
    Alert.alert(
      "Discard Deal?",
      "Your unsaved changes will be lost. Are you sure you want to leave?",
      [
        { text: "Keep Editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => router.back() },
      ],
      { cancelable: true },
    );
  }, [step, isDirty, publishing]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (published) return false;
      requestExit();
      return true;
    });
    return () => sub.remove();
  }, [requestExit, published]);

  const goNext = () => {
    const errs = validateDealStep(step, values, ctx);
    if (Object.keys(errs).length) return flag(errs, step);
    setFlagged((prev) => prev.filter((f) => stepOfDealField(f) !== step));
    setOpenPicker(null);
    setStep((s) => (s + 1) as DealFormStep);
  };

  // ---- Publish ---------------------------------------------------------------------------------------
  const publish = async () => {
    if (publishLock.current) return; // double tap / re-entrancy guard (the button is also disabled)
    const errs = validateDealForm(values, ctx);
    if (Object.keys(errs).length) {
      const failing = ([1, 2] as const).find((s) => DEAL_STEP_FIELDS[s].some((f) => errs[f])) ?? 1;
      setStep(failing);
      showToast("Please fix the highlighted fields", "error");
      return flag(errs, failing);
    }
    publishLock.current = true;
    setPublishing(true);
    setServerErrors({});
    try {
      // 1) upload only images that are not uploaded yet
      const pending = values.images.filter((u) => !uploaded.current.has(u));
      if (pending.length) {
        const res = await dealsApi.uploadImages(pending, {});
        if (res.length !== pending.length) throw new Error("Some images could not be uploaded. Please try again.");
        pending.forEach((uri, i) => uploaded.current.set(uri, res[i].key));
      }
      const keys = values.images.map((u) => uploaded.current.get(u) as string);
      // 2) create (idempotent through clientRequestId)
      const payload = buildCreateDealPayload(values, keys, requestId.current, { includeSociety: false });
      const deal = await useDealsStore.getState().createDeal(payload);
      if (!deal) return; // another publish for this form is already running
      setPublished(true);
      showToast("Your deal is live!", "success");
      router.replace(dealRoutes.details(deal.id));
    } catch (e) {
      const err = parseDealError(e);
      if (err.errorCode === "NO_SOCIETY_CONTEXT") {
        showToast("Please select your society first", "error");
        router.replace(dealRoutes.societySelect);
        return;
      }
      const fieldKeys = Object.keys(err.fieldErrors).filter((k) => k in initial) as DealFormField[];
      if (fieldKeys.length) {
        const next: DealFieldErrors = {};
        fieldKeys.forEach((k) => (next[k] = err.fieldErrors[k]));
        setServerErrors(next);
        const failing = Math.min(...fieldKeys.map((k) => stepOfDealField(k))) as DealFormStep;
        setStep(failing);
        const first = firstInvalidDealField(failing, next);
        if (first) setScrollTarget({ field: first, n: Date.now() });
        showToast(err.message || "Please fix the highlighted fields", "error");
      } else {
        showToast(dealErrorMessage(e, "Couldn't publish the deal"), "error");
      }
    } finally {
      publishLock.current = false;
      setPublishing(false);
    }
  };

  // ---- Derived display --------------------------------------------------------------------------------
  const discount = formatPercent(dealDiscountPercent(values));
  const deadlineMin = ymdToLocalDate(minDeadlineYmd(today));
  const deliveryMin = ymdToLocalDate(minDeliveryYmd(values.orderDeadlineDate || today, today));
  const unitLabel = values.unit === "Others" ? values.customUnit.trim() || "unit" : values.unit ?? "";
  const societyName = selectedSociety?.name;

  const counter = (n: number, max: number) => (
    <Text style={{ alignSelf: "flex-end", fontSize: 12, letterSpacing: 0.25, color: t.colors.secondaryText, marginTop: -8, marginBottom: 8 }}>
      {n}/{max}
    </Text>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: t.colors.white }]} edges={["bottom"]}>
      <DealsHeader title="Create Deal" onBack={requestExit} />
      <View style={styles.stepper} accessibilityLabel={`Step ${step} of 3`}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={[styles.stepBar, { backgroundColor: n <= step ? t.colors.brandDark : t.colors.surfaceAlt }]} />
        ))}
      </View>
      <Text style={[t.typography.h4, { color: t.colors.brandDark, textAlign: "center", fontFamily: "Roboto_700Bold", marginVertical: 8, paddingHorizontal: 20 }]}>
        {STEP_LABELS[step - 1]}
      </Text>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          <View ref={contentRef} collapsable={false}>
            {step === 1 && (
              <View>
                <InfoBanner type="warning" title="Before you publish" description={DEAL_CREATION_NOTE} />
                <View style={{ height: 16 }} />

                <View {...anchor("title")}>
                  <GlobalInput label="Item Title *" placeholder="e.g. Basmati Rice 25 kg bag" value={values.title} onChangeText={(v) => set("title", v)} maxLength={limits.titleMax} error={errors.title} />
                </View>
                {counter(values.title.length, limits.titleMax)}

                <View {...anchor("description")}>
                  <GlobalInput
                    textArea
                    label="Description *"
                    placeholder="Describe the product, brand, quality and anything buyers should know"
                    value={values.description}
                    onChangeText={(v) => set("description", v)}
                    maxLength={limits.descMax}
                    multiline
                    numberOfLines={5}
                    error={errors.description}
                  />
                </View>
                {counter(values.description.length, limits.descMax)}

                <View style={styles.row2}>
                  <View style={{ flex: 1, marginRight: 8 }} {...anchor("marketPrice")}>
                    <GlobalInput
                      label="Market Price (₹) *"
                      placeholder="0.00"
                      value={values.marketPrice}
                      onChangeText={(v) => set("marketPrice", sanitizeMoneyInput(v))}
                      keyboardType="decimal-pad"
                      error={errors.marketPrice}
                    />
                  </View>
                  <View style={{ flex: 1 }} {...anchor("dealPrice")}>
                    <GlobalInput
                      label="Deal Price (₹) *"
                      placeholder="0.00"
                      value={values.dealPrice}
                      onChangeText={(v) => set("dealPrice", sanitizeMoneyInput(v))}
                      keyboardType="decimal-pad"
                      error={errors.dealPrice}
                    />
                  </View>
                </View>
                {discount ? (
                  <Text style={[t.typography.body, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold", marginTop: -6, marginBottom: 12 }]}>
                    Discount: {discount} ({formatMoney(values.marketPrice)} → {formatMoney(values.dealPrice)})
                  </Text>
                ) : null}

                <View {...anchor("images")}>
                  <ImagePickerField label={`Images (Optional, max ${limits.images})`} mode="multiple" value={values.images} onChange={(u) => set("images", u)} max={limits.images} aspectRatios={["16:9", "4:3", "1:1"]} defaultAspectRatio="4:3" />
                  <FieldError message={errors.images} />
                </View>

                <View {...anchor("unit")}>
                  <Select label="Unit *" options={UNIT_OPTIONS} selectedId={values.unit} onChange={(id) => set("unit", id)} placeholder="Select unit" leftIcon="pricetag-outline" error={!!errors.unit} />
                  <FieldError message={errors.unit} />
                </View>
                {values.unit === "Others" ? (
                  <View {...anchor("customUnit")}>
                    <GlobalInput label="Custom Unit *" placeholder="e.g. Crate" value={values.customUnit} onChangeText={(v) => set("customUnit", v)} maxLength={limits.customUnitMax} error={errors.customUnit} />
                  </View>
                ) : null}
              </View>
            )}

            {step === 2 && (
              <View>
                <View style={[styles.helper, { backgroundColor: t.colors.brandWeak }]}>
                  <Ionicons name="information-circle-outline" size={22} color={t.colors.brandDark} />
                  <Text style={[t.typography.small, { color: t.colors.text, flex: 1 }]}>{GOAL_HELPER_TEXT}</Text>
                </View>

                <View style={styles.row2}>
                  <View style={{ flex: 1, marginRight: 8 }} {...anchor("minGoal")}>
                    <CompactNumberField
                      label="Minimum Goal (units) *"
                      placeholder={`1–${limits.minGoalMax}`}
                      value={values.minGoal}
                      onChangeText={(v) => set("minGoal", sanitizeIntInput(v, 2))}
                      error={errors.minGoal}
                      helperText="Participation target"
                    />
                  </View>
                  <View style={{ flex: 1 }} {...anchor("maxUnits")}>
                    <CompactNumberField
                      label="Maximum Units *"
                      placeholder={`1–${limits.maxUnitsMax}`}
                      value={values.maxUnits}
                      onChangeText={(v) => set("maxUnits", sanitizeIntInput(v, 2))}
                      error={errors.maxUnits}
                      helperText="Total units you can supply"
                    />
                  </View>
                </View>

                <View {...anchor("orderDeadlineDate")}>
                  <DatePickerField
                    label="Order Interest Deadline *"
                    value={values.orderDeadlineDate}
                    onChange={(d) => {
                      setOpenPicker(null);
                      if (d < minDeadlineYmd(today)) return; // never accept a blocked date
                      setValues((v) => ({
                        ...v,
                        orderDeadlineDate: d,
                        // delivery must stay strictly after the deadline
                        estimatedDeliveryDate: v.estimatedDeliveryDate && v.estimatedDeliveryDate <= d ? "" : v.estimatedDeliveryDate,
                      }));
                      setServerErrors((e) => ({ ...e, orderDeadlineDate: undefined }));
                    }}
                    minimumDate={deadlineMin}
                    error={errors.orderDeadlineDate}
                    show={openPicker === "deadline"}
                    setShow={(v) => setOpenPicker(v ? "deadline" : null)}
                  />
                </View>
                {values.orderDeadlineDate ? (
                  <Text style={{ fontSize: 12, letterSpacing: 0.25, color: t.colors.secondaryText, marginTop: -6, marginBottom: 12 }}>{cutoffText(values.orderDeadlineDate)}</Text>
                ) : (
                  <Text style={{ fontSize: 12, letterSpacing: 0.25, color: t.colors.secondaryText, marginTop: -6, marginBottom: 12 }}>Pick tomorrow or a later date. Orders close at the end of that day (11:59 PM IST).</Text>
                )}

                <View {...anchor("estimatedDeliveryDate")}>
                  <DatePickerField
                    label="Estimated Delivery Date *"
                    value={values.estimatedDeliveryDate}
                    onChange={(d) => {
                      setOpenPicker(null);
                      if (!values.orderDeadlineDate || d < minDeliveryYmd(values.orderDeadlineDate, today)) return;
                      set("estimatedDeliveryDate", d);
                    }}
                    minimumDate={deliveryMin}
                    error={errors.estimatedDeliveryDate}
                    disabled={!values.orderDeadlineDate}
                    helpText={values.orderDeadlineDate ? undefined : "Select the order deadline first"}
                    show={openPicker === "delivery"}
                    setShow={(v) => setOpenPicker(v && values.orderDeadlineDate ? "delivery" : null)}
                  />
                </View>
              </View>
            )}

            {step === 3 && (
              <View style={{ gap: 14 }}>
                <Section title="Guarantees">
                  <LockedTrust icon="home-outline" label="Doorstep Delivery" note="Always included" />
                  <LockedTrust icon="cash-outline" label="Cash on Delivery" note="Always included" />
                  <ToggleTrust icon="shield-checkmark-outline" label="Money-Back Guarantee" value={values.moneyBackGuarantee} onChange={(v) => set("moneyBackGuarantee", v)} />
                  <ToggleTrust icon="cube-outline" label="Open-Box Delivery" value={values.openBoxDelivery} onChange={(v) => set("openBoxDelivery", v)} />
                  <ToggleTrust icon="gift-outline" label="Free Samples Before Order" value={values.freeSamples} onChange={(v) => set("freeSamples", v)} />
                </Section>
                <Text style={[t.typography.h5, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>Preview</Text>
                <DealPreview values={values} unitLabel={unitLabel} creatorName={user?.fullName || "You"} societyName={societyName} />
              </View>
            )}
          </View>
        </ScrollView>

        <View style={[styles.footer, { borderColor: t.colors.border, backgroundColor: t.colors.white }]}>
          <ActionButton
            title={STEP_NEXT[step - 1]}
            onPress={step === 3 ? publish : goNext}
            variant="primary"
            size="lg"
            fullWidth
            loading={publishing}
            disabled={publishing || priceBlocked}
            containerStyle={{ backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium, opacity: priceBlocked ? 0.5 : 1 }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Compact numeric input (40 px) for the Minimum Goal / Maximum Units pair; same border / error colours as the other inputs. */
function CompactNumberField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  helperText,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  error?: string;
  helperText: string;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontSize: 13, letterSpacing: 0.25, fontFamily: "Roboto_700Bold", color: t.colors.text, marginBottom: 4 }} numberOfLines={1}>
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.colors.secondaryText}
        keyboardType="number-pad"
        maxLength={2}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
        accessibilityHint={helperText}
        style={{
          height: 40,
          paddingHorizontal: 12,
          paddingVertical: 0,
          fontSize: 14,
          borderWidth: 1,
          borderRadius: t.radii.medium,
          color: t.colors.text,
          backgroundColor: t.colors.surface,
          borderColor: error ? t.colors.error : focused ? t.colors.primary : t.colors.border,
        }}
      />
      <Text accessibilityRole={error ? "alert" : undefined} style={{ fontSize: 11, letterSpacing: 0.25, marginTop: 3, color: error ? t.colors.error : t.colors.secondaryText }} numberOfLines={2}>
        {error || helperText}
      </Text>
    </View>
  );
}

function LockedTrust({ icon, label, note }: { icon: keyof typeof Ionicons.glyphMap; label: string; note: string }) {
  const t = useTheme();
  return (
    <View style={styles.trustRow} accessibilityLabel={`${label}, ${note}`}>
      <Ionicons name={icon} size={22} color={t.colors.brandDark} />
      <View style={{ flex: 1 }}>
        <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{label}</Text>
        <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{note}</Text>
      </View>
      <Ionicons name="checkmark-circle" size={22} color={t.colors.brand} />
      <Ionicons name="lock-closed" size={16} color={t.colors.secondaryText} />
    </View>
  );
}

function ToggleTrust({ icon, label, value, onChange }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable style={styles.trustRow} onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={t.colors.brandDark} />
      <View style={{ flex: 1 }}>
        <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{label}</Text>
        <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Optional</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.colors.brand, false: undefined }} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  stepper: { flexDirection: "row", gap: 6, paddingHorizontal: 20, paddingTop: 4 },
  stepBar: { flex: 1, height: 4, borderRadius: 2 },
  scroll: { paddingHorizontal: 20, paddingBottom: 24, paddingTop: 8 },
  row2: { flexDirection: "row" },
  helper: { flexDirection: "row", gap: 10, padding: 12, borderRadius: 12, marginBottom: 16, alignItems: "flex-start" },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8, borderTopWidth: 1 },
});
