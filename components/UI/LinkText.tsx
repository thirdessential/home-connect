import { openExternalUrl, splitLinks } from "@/lib/links";
import { memo, useMemo } from "react";
import { StyleProp, Text, TextStyle } from "react-native";

type Props = {
  text: string;
  linkColor: string;
  linkStyle?: StyleProp<TextStyle>;
  /**
   * Underline links (default). Pass false when the parent <Text> is clamped with numberOfLines: React Native
   * Android (0.88) crashes the whole app in ReactUnderlineSpan.onDraw (IndexOutOfBoundsException, "offset(N) should
   * be less than line limit(M)") when an underline span starts past the visible lines of a truncated text.
   */
  underline?: boolean;
};

/** Renders text with tappable http(s)/www links as nested <Text>; a link tap is consumed there and never reaches a parent card's onPress. */
function LinkText({ text, linkColor, linkStyle, underline = true }: Props) {
  const parts = useMemo(() => splitLinks(text), [text]);
  return (
    <>
      {parts.map((p, i) =>
        p.url ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => void openExternalUrl(p.url!)}
            style={[underline ? { color: linkColor, textDecorationLine: "underline" } : { color: linkColor }, linkStyle]}
          >
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

export default memo(LinkText);
