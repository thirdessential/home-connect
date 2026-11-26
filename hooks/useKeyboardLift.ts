import { RefObject, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, type HostInstance } from "react-native";

/**
 * How far (px) the card in `targetRef` must move up to clear the keyboard,
 * plus `extra` breathing room; 0 when the keyboard doesn't cover it.
 *
 * Measured, not assumed: whether the window itself shrinks for the keyboard
 * (adjustResize) differs between builds/edge-to-edge modes. Lifting by the full
 * keyboard height on top of a resized window pushes the card off-screen.
 */
export function useKeyboardLift(targetRef: RefObject<HostInstance | null>, extra = 0): number {
  const [lift, setLift] = useState(0);
  const liftRef = useRef(0);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = (v: number) => {
      liftRef.current = v;
      setLift(v);
    };
    const show = Keyboard.addListener(showEvt, (e) => {
      const keyboardTop = e.endCoordinates.screenY;
      // Give a resizing window a moment to settle before measuring.
      timer = setTimeout(() => {
        targetRef.current?.measureInWindow((_x, y, _w, h) => {
          // Undo our own current translation to get the resting position.
          const restingBottom = y + h + liftRef.current;
          const overlap = restingBottom - keyboardTop;
          apply(overlap > 0 ? overlap + extra : 0);
        });
      }, Platform.OS === "android" ? 60 : 0);
    });
    const hide = Keyboard.addListener(hideEvt, () => {
      if (timer) clearTimeout(timer);
      apply(0);
    });
    return () => {
      if (timer) clearTimeout(timer);
      show.remove();
      hide.remove();
    };
  }, [targetRef, extra]);

  return lift;
}
