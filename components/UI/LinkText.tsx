import { openExternalUrl, splitLinks } from "@/lib/links";
import { memo, useMemo } from "react";
import { StyleProp, Text, TextStyle } from "react-native";

type Props = { text: string; linkColor: string; linkStyle?: StyleProp<TextStyle> };

/** Renders text with tappable http(s)/www links as nested <Text>; a link tap is consumed there and never reaches a parent card's onPress. */
function LinkText({ text, linkColor, linkStyle }: Props) {
  const parts = useMemo(() => splitLinks(text), [text]);
  return (
    <>
      {parts.map((p, i) =>
        p.url ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => void openExternalUrl(p.url!)}
            style={[{ color: linkColor, textDecorationLine: "underline" }, linkStyle]}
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
