// Order bottom sheet: product info, quantity stepper (1..available, edit an existing order), integer
// cents total/savings preview, delivery address from the profile, COD note and Confirm.
// Stock is never allocated here: the server decides, and on INSUFFICIENT_STOCK the deal is re-read
// (by the store) and the buyer is told to adjust the quantity.

import ActionButton from "@/components/inputs/ActionButton";
import FormSheetModal from "@/components/modals/FormSheetModal";
import OrderSuccessModal from "@/components/modals/OrderSuccessModal";
import { useDeliveryAddress } from "@/hooks/useDeliveryAddress";
import { dealErrorMessage, INSUFFICIENT_STOCK_MESSAGE, INSUFFICIENT_STOCK_TITLE, isInsufficientStock, isNoDeliveryAddress } from "@/lib/dealErrors";
import { formatMoney, previewOrder } from "@/lib/dealMoney";
import { dealRoutes } from "@/lib/dealRoutes";
import { clampQuantity, isActiveOrder, maxOrderQuantity } from "@/lib/dealUi";
import { useDealsStore } from "@/store/useDealsStore";
import { useTheme } from "@/theme/theme";
import type { DealCardData } from "@/types/deals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { InlineError, QuantityStepper } from "./Primitives";

type Props = { visible: boolean; deal: DealCardData | null; onClose: () => void };

export default function OrderSheet({ visible, deal, onClose }: Props) {
  const t = useTheme();
  const placeOrder = useDealsStore((s) => s.placeOrder);
  const address = useDeliveryAddress();
  const existing = deal && isActiveOrder(deal.myOrder) ? deal.myOrder : null;
  const max = deal ? maxOrderQuantity(deal, existing) : 0;

  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ title: string; subtitle: string } | null>(null);
  const lock = useRef(false);

  // (Re)seed the quantity every time the sheet opens (latest values come through a ref so the effect only
  // re-runs when the sheet opens or the deal changes, never while the user is adjusting the stepper).
  const seed = useRef(1);
  seed.current = clampQuantity(existing?.quantity ?? 1, max);
  const dealId = deal?.id ?? null;
  useEffect(() => {
    if (visible && dealId !== null) {
      setQty(seed.current);
      setError(null);
      lock.current = false;
      setBusy(false);
    }
  }, [visible, dealId]);

  // Live stock can drop while the sheet is open: never keep a quantity above what is available.
  useEffect(() => {
    if (visible) setQty((q) => clampQuantity(q, max));
  }, [max, visible]);

  if (!deal) return null;

  const preview = previewOrder(deal.dealPrice, deal.marketPrice, qty);
  const editing = !!existing;
  const soldOut = max < 1;
  const canConfirm = !busy && !soldOut && qty >= 1 && address.complete;

  const confirm = async () => {
    if (lock.current || !canConfirm) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await placeOrder(deal.id, qty);
      onClose();
      if (res) {
        setSuccess({
          title: editing ? "Order Updated!" : "Order Placed!",
          subtitle: `${res.order.quantity} × ${deal.unitLabel} · Pay ${formatMoney(res.order.total)} on delivery (Cash on Delivery).`,
        });
      }
    } catch (e) {
      if (isInsufficientStock(e)) {
        // The store already re-read the deal; the sheet re-clamps the stepper from the fresh numbers.
        Alert.alert(INSUFFICIENT_STOCK_TITLE, INSUFFICIENT_STOCK_MESSAGE);
      } else if (isNoDeliveryAddress(e)) {
        setError(dealErrorMessage(e));
      } else {
        setError(dealErrorMessage(e, "Couldn't place your order. Please try again."));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <FormSheetModal
        visible={visible}
        onClose={busy ? () => {} : onClose}
        title={editing ? "Edit Your Order" : "Place Your Order"}
        compactHeader
        footer={
          <ActionButton
            title={editing ? "Update Order" : "Confirm Order"}
            onPress={confirm}
            loading={busy}
            disabled={!canConfirm}
            size="lg"
            fullWidth
            containerStyle={canConfirm ? { backgroundColor: t.colors.brandDark, borderRadius: t.radii.medium } : undefined}
          />
        }
      >
        <View style={{ gap: 14, paddingTop: 8 }}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            {deal.thumbnail ? (
              <Image source={{ uri: deal.thumbnail }} style={{ width: 64, height: 64, borderRadius: 12 }} contentFit="cover" />
            ) : (
              <View style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: t.colors.brandWeak, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="pricetag-outline" size={26} color={t.colors.brandDark} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>
                {deal.title}
              </Text>
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
                {formatMoney(deal.dealPrice)} per {deal.unitLabel}
                {"  "}
                <Text style={{ textDecorationLine: "line-through" }}>{formatMoney(deal.marketPrice)}</Text>
              </Text>
              <Text style={[t.typography.small, { color: soldOut ? t.colors.error : t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>
                {soldOut ? "No units available" : `${max} ${max === 1 ? "unit" : "units"} available${editing ? " to you" : ""}`}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>Quantity ({deal.unitLabel})</Text>
            <QuantityStepper value={qty} min={soldOut ? 0 : 1} max={max} onChange={setQty} label="quantity" />
          </View>

          {preview ? (
            <View style={{ backgroundColor: t.colors.brandWeak, borderRadius: 12, padding: 14, gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={[t.typography.body, { color: t.colors.text }]}>Total payable</Text>
                <Text style={[t.typography.h5, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>{formatMoney(preview.total, { fixed: true })}</Text>
              </View>
              {preview.savingsCents > 0 ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>You save</Text>
                  <Text style={[t.typography.small, { color: t.colors.brandDark, fontFamily: "Roboto_700Bold" }]}>{formatMoney(preview.savings, { fixed: true })}</Text>
                </View>
              ) : null}
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Final amount is confirmed by the server when you place the order.</Text>
            </View>
          ) : null}

          {address.complete ? (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <Ionicons name="location-outline" size={20} color={t.colors.brandDark} style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>Delivery address</Text>
                <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{address.line || "Your registered flat"}</Text>
                {address.society ? <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{address.society}</Text> : null}
              </View>
            </View>
          ) : (
            <View style={{ borderWidth: 1, borderColor: t.colors.error, borderRadius: 12, padding: 14, gap: 10 }}>
              <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>Add your delivery address</Text>
              <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
                Your tower and flat are missing from your profile, so the seller wouldn&apos;t know where to deliver.
              </Text>
              <ActionButton
                title="Complete Profile"
                variant="outline"
                size="sm"
                fullWidth={false}
                onPress={() => {
                  onClose();
                  router.push(dealRoutes.editProfile);
                }}
              />
            </View>
          )}

          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Ionicons name="cash-outline" size={18} color={t.colors.secondaryText} />
            <Text style={[t.typography.small, { color: t.colors.secondaryText, flex: 1 }]}>Cash on Delivery — pay the seller when your order arrives at your door.</Text>
          </View>

          <InlineError message={error} />
        </View>
      </FormSheetModal>
      <OrderSuccessModal visible={!!success} onDismiss={() => setSuccess(null)} title={success?.title} subtitle={success?.subtitle} autoHideMs={2600} />
    </>
  );
}
