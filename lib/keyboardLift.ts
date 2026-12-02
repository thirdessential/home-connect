/**
 * Lift (px, >= 0) a card needs to clear the keyboard.
 * `y`/`height`: the card's resting rectangle in window coordinates (measured on the static slot, never the
 * translated card); `keyboardTop`: where the keyboard starts; `topInset`: the card may not rise above this line.
 * A window that already shrank for the keyboard leaves no overlap (0); one that did not gives the full overlap.
 */
export const computeKeyboardLift = (y: number, height: number, keyboardTop: number, topInset = 0): number => {
  const overlap = y + height - keyboardTop;
  return Math.round(Math.min(Math.max(overlap, 0), Math.max(y - topInset, 0)));
};
