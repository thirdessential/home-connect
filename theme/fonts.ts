// Single source of truth for the app font: Roboto Regular (400) + Bold (700).
// `robotoAssets` feeds useFonts() once in app/_layout.tsx. `fontFamily()` maps
// any weight to one of the two bundled files (custom fonts don't synthesize
// weights reliably on Android/iOS, so fontWeight is never relied upon).
// `manropeFamily`/`manropeAssets` are kept as aliases so existing call sites
// keep working while now resolving to Roboto.
import { Roboto_400Regular, Roboto_700Bold } from "@expo-google-fonts/roboto";

export const FONT_REGULAR = "Roboto_400Regular";
export const FONT_BOLD = "Roboto_700Bold";

export const robotoAssets = { Roboto_400Regular, Roboto_700Bold };

/** Weights >= 600 render Bold, everything else Regular. */
export function fontFamily(weight?: string | number): string {
  const w = weight === "bold" ? 700 : Number(weight);
  return w >= 600 ? FONT_BOLD : FONT_REGULAR;
}

export const manropeAssets = robotoAssets;
export const manropeFamily = fontFamily;
