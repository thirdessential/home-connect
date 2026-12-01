import { useTheme } from "@/theme/theme";
import { memo, type ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  children: ReactNode;
  /** Like / Comment / Share row, drawn flush with the card edges below the content. */
  footer?: ReactNode;
  /** 16px padding + 16px gap around the content. Off when a hero image bleeds to the card edge (Event). */
  padded?: boolean;
  onPress?: () => void;
};

/**
 * The one card shell for Event, Post and Poll in the Home feed, so radius,
 * border, shadow, background and vertical spacing are identical for all three.
 */
function FeedCard({ children, footer, padded = true, onPress }: Props) {
  const t = useTheme();
  const style = [
    styles.card,
    // Thin, very light border (reference); dark mode keeps the theme border.
    { backgroundColor: t.colors.surface, borderColor: t.isDark ? t.colors.border : "#EBEEF2" },
  ];
  const content = (
    <>
      {padded ? <View style={styles.padded}>{children}</View> : children}
      {footer}
    </>
  );

  return onPress ? (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={style}>
      {content}
    </TouchableOpacity>
  ) : (
    <View style={style}>{content}</View>
  );
}

export default memo(FeedCard);

const styles = StyleSheet.create({
  // No overflow:hidden here — it would clip the iOS shadow. A hero image clips its own top corners.
  // Shadow is deliberately faint and tiny (iOS) / elevation 1 (Android) so both platforms
  // read as "thin border + soft lift" instead of a heavy drop shadow.
  card: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  padded: { padding: 16, gap: 16 },
});
