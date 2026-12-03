// Full preview of a deal as buyers will see it, rendered from the form values before Publish.

import { cutoffText, dealDiscountPercent, formatYmd, type DealFormValues } from "@/lib/dealForm";
import { formatMoney, formatPercent } from "@/lib/dealMoney";
import { trustBadges } from "@/lib/dealUi";
import { useTheme } from "@/theme/theme";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Pill, Section } from "./Primitives";

export default function DealPreview({ values, unitLabel, creatorName, societyName }: { values: DealFormValues; unitLabel: string; creatorName: string; societyName?: string }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const heroW = width - 40; // screen gutters of the create screen
  const discount = formatPercent(dealDiscountPercent(values));
  const trust = trustBadges({
    doorstepDelivery: true,
    cashOnDelivery: true,
    moneyBackGuarantee: values.moneyBackGuarantee,
    openBoxDelivery: values.openBoxDelivery,
    freeSamples: values.freeSamples,
  });
  return (
    <View style={{ gap: 14 }}>
      <View style={[styles.hero, { backgroundColor: t.colors.surfaceAlt }]}>
        {values.images.length ? (
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
            {values.images.map((uri, i) => (
              <Image key={`${uri}-${i}`} source={{ uri }} style={{ width: heroW, height: "100%" }} contentFit="cover" />
            ))}
          </ScrollView>
        ) : (
          <LinearGradient colors={[t.colors.brand, t.colors.brandDark]} style={[StyleSheet.absoluteFill, styles.center]}>
            <Ionicons name="pricetag-outline" size={48} color={t.colors.onBrand} />
          </LinearGradient>
        )}
      </View>

      <View style={{ gap: 6 }}>
        <Pill label="Active" tone="success" />
        <Text style={[t.typography.h4, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{values.title.trim()}</Text>
        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: t.colors.brandDark }]}>{formatMoney(values.dealPrice)}</Text>
          <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>/ {unitLabel}</Text>
          <Text style={[t.typography.body, { color: t.colors.secondaryText, textDecorationLine: "line-through" }]}>{formatMoney(values.marketPrice)}</Text>
          {discount ? <Pill label={`${discount} off`} tone="success" /> : null}
        </View>
        <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>
          Proposed by {creatorName}
          {societyName ? ` · ${societyName}` : ""}
        </Text>
        <Text style={[t.typography.body, { color: t.colors.secondaryText }]}>{values.description.trim()}</Text>
      </View>

      <Section title="Deal rules">
        <Row label="Minimum goal" value={`${Number(values.minGoal)} ${Number(values.minGoal) === 1 ? "unit" : "units"}`} />
        <Row label="Maximum orders" value={`${Number(values.maxUnits)} ${Number(values.maxUnits) === 1 ? "unit" : "units"}`} />
        <Row label="Order deadline" value={formatYmd(values.orderDeadlineDate)} sub={cutoffText(values.orderDeadlineDate)} />
        <Row label="Estimated delivery" value={formatYmd(values.estimatedDeliveryDate)} />
      </Section>

      <Section title="Trust guarantees">
        {trust.map((b) => (
          <View key={b.key} style={styles.trustRow}>
            <Ionicons name={b.icon as keyof typeof Ionicons.glyphMap} size={20} color={t.colors.brandDark} />
            <Text style={[t.typography.body, { color: t.colors.text, flex: 1 }]}>{b.label}</Text>
            <Ionicons name="checkmark-circle" size={18} color={t.colors.brand} />
          </View>
        ))}
      </Section>
    </View>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const t = useTheme();
  return (
    <View>
      <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{label}</Text>
      <Text style={[t.typography.body, { color: t.colors.text, fontFamily: "Roboto_700Bold" }]}>{value}</Text>
      {sub ? <Text style={[t.typography.small, { color: t.colors.secondaryText }]}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { width: "100%", aspectRatio: 16 / 9, borderRadius: 16, overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center" },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, rowGap: 4 },
  price: { fontSize: 24, letterSpacing: 0.25, fontFamily: "Roboto_700Bold" },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 10 },
});
