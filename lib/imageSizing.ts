/**
 * Pure sizing rule for images that skip the crop step (verification
 * documents): cap the longest edge, never upscale, keep the aspect ratio.
 * No React Native imports so it can be unit tested under node.
 */

/** Longest side, in px, of an image that skips cropping before it is uploaded. */
export const SKIP_CROP_MAX_DIMENSION = 1600;
/** JPEG quality for the same downscale. */
export const SKIP_CROP_JPEG_QUALITY = 0.8;

/**
 * The expo-image-manipulator resize action that brings the longest side down to
 * `max`, or `null` when the image already fits (or its size is unknown).
 */
export function longestSideResize(
  width: number,
  height: number,
  max: number = SKIP_CROP_MAX_DIMENSION,
): { width: number } | { height: number } | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  if (Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}
