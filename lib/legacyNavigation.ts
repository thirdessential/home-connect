/**
 * Typed access to the legacy `beforeRemove` navigation event.
 *
 * expo-router 58 (React Navigation 8) dropped `beforeRemove` from the typed
 * event map in favour of `usePreventRemove`, so `navigation.addListener(
 * "beforeRemove", ...)` no longer type-checks. The two call sites
 * (onboarding/business wizard, verify-confirmation) still register it exactly as
 * before; this helper only gives that call a truthful type in ONE place.
 *
 * NOTE: the installed expo-router no longer emits this event at all (it appears
 * nowhere in expo-router/build), so these listeners are currently inert. Moving
 * them to `usePreventRemove` changes behaviour and needs on-device verification,
 * so it is deliberately not done here.
 */
export type LegacyBeforeRemoveEvent = {
  preventDefault: () => void;
  data?: { action?: { type?: string } };
};

type LegacyNavigation = {
  addListener(type: "beforeRemove", callback: (event: LegacyBeforeRemoveEvent) => void): () => void;
};

export function onBeforeRemove(navigation: unknown, handler: (event: LegacyBeforeRemoveEvent) => void): () => void {
  return (navigation as LegacyNavigation).addListener("beforeRemove", handler);
}
