import { computeKeyboardLift } from "@/lib/keyboardLift";
import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, type HostInstance } from "react-native";

/**
 * Keyboard state for the Login / OTP screens.
 *
 * - `keyboardOpen`: true from the moment an input is about to open the keyboard (`expectKeyboard()` — call it on
 *   press-in / focus, i.e. BEFORE the platform reports the keyboard) until the platform reports it hidden
 *   (iOS keyboardWillHide / Android keyboardDidHide, which also covers the Android back button). The screens use
 *   it to collapse the illustration instantly and to drop the nav-bar padding that the keyboard covers.
 * - `lift`: how far (px) the card must move up so it clears the keyboard (0 when the window already resized).
 *
 * `slotRef` must be a STATIC view wrapping the animated card (the transform goes on a child, never on the measured
 * view). Its measured rectangle is then always the card's resting place, so `lift = bottom - keyboardTop` needs
 * nothing "undone": a window that shrinks for the keyboard (adjustResize / non-edge-to-edge hosts) yields 0, one that
 * doesn't (edge-to-edge) yields the full overlap. Measurement repeats a few times after the keyboard appears (the
 * window resize / layout changes land a little later) and is clamped to the top safe area (`topInset`).
 */
export function useKeyboardLift(
  slotRef: RefObject<HostInstance | null>,
  topInset = 0,
): { lift: number; keyboardOpen: boolean; expectKeyboard: () => void } {
  const [lift, setLift] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const shownRef = useRef(false);
  const fallbackRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const expectKeyboard = useCallback(() => {
    if (shownRef.current) return; // already open: nothing to anticipate
    setKeyboardOpen(true);
    if (fallbackRef.current) clearTimeout(fallbackRef.current);
    // Focus without a soft keyboard (hardware keyboard, IME suppressed): give the layout back.
    fallbackRef.current = setTimeout(() => {
      if (!shownRef.current && !Keyboard.isVisible()) setKeyboardOpen(false);
    }, 900);
  }, []);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    let keyboardTop: number | null = null;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const clear = () => {
      timers.forEach(clearTimeout);
      timers = [];
    };

    const measure = () => {
      if (keyboardTop == null) return;
      slotRef.current?.measureInWindow((_x, y, _w, h) => {
        if (keyboardTop == null) return;
        const next = computeKeyboardLift(y, h, keyboardTop, topInset);
        setLift((cur) => (Math.abs(cur - next) < 2 ? cur : next));
      });
    };

    const show = Keyboard.addListener(showEvt, (e) => {
      shownRef.current = true;
      if (fallbackRef.current) clearTimeout(fallbackRef.current);
      keyboardTop = e.endCoordinates.screenY;
      setKeyboardOpen(true);
      clear();
      (Platform.OS === "android" ? [0, 120, 320] : [0, 250]).forEach((ms) => timers.push(setTimeout(measure, ms)));
    });
    const hide = Keyboard.addListener(hideEvt, () => {
      shownRef.current = false;
      if (fallbackRef.current) clearTimeout(fallbackRef.current);
      keyboardTop = null;
      clear();
      setKeyboardOpen(false);
      setLift(0);
    });
    return () => {
      clear();
      if (fallbackRef.current) clearTimeout(fallbackRef.current);
      show.remove();
      hide.remove();
    };
  }, [slotRef, topInset]);

  return { lift, keyboardOpen, expectKeyboard };
}
