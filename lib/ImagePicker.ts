/**
 * Low-level device image sources for the universal upload flow.
 *
 * This module ONLY talks to expo-image-picker (permissions + launching the
 * camera/gallery with its native crop UI).
 *
 * Screens should never import this directly — use `useImageUploader()`.
 */
import type { ImageSourceKind, PickedAsset } from "@/types/imageUpload.type";
import * as ImagePicker from "expo-image-picker";
import { Alert, Linking } from "react-native";

export type PickOutcome =
  | { status: "ok"; asset: PickedAsset }
  | { status: "cancelled" }
  | { status: "denied" }
  | { status: "failed"; message: string };

const PERMISSION_COPY: Record<ImageSourceKind, { title: string; body: string }> = {
  camera: {
    title: "Camera permission needed",
    body: "Home Connect needs camera access to take a photo. You can enable it in Settings.",
  },
  library: {
    title: "Photos permission needed",
    body: "Home Connect needs photo access to pick an image. You can enable it in Settings.",
  },
};

/** Shows the standard denial alert with a shortcut to app settings. */
export function alertPermissionDenied(source: ImageSourceKind) {
  const copy = PERMISSION_COPY[source];
  Alert.alert(copy.title, copy.body, [
    { text: "Not now", style: "cancel" },
    { text: "Open Settings", onPress: () => Linking.openSettings() },
  ]);
}

async function ensurePermission(source: ImageSourceKind): Promise<boolean> {
  const perm =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  return perm.granted || perm.status === ImagePicker.PermissionStatus.GRANTED;
}

function toPickedAsset(asset: ImagePicker.ImagePickerAsset): PickedAsset {
  return {
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    mimeType: asset.mimeType ?? undefined,
    fileName: asset.fileName ?? undefined,
    fileSize: asset.fileSize ?? undefined,
  };
}

function toAspect(ratio?: string): [number, number] {
  const [w, h] = (ratio ?? "1:1").split(":").map(Number);
  return w > 0 && h > 0 ? [w, h] : [1, 1];
}

/**
 * Launches the camera or the gallery for a single image. Cropping is never
 * requested from the OS — the in-app crop screen handles it.
 */
export async function pickRawImage(
  source: ImageSourceKind,
  opts: { edit?: boolean; ratio?: string; quality?: number } = {},
): Promise<PickOutcome> {
  try {
    const granted = await ensurePermission(source);
    if (!granted) return { status: "denied" };

    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      // Native crop UI of the OS. Android honours `aspect`; iOS shows its own square crop.
      allowsEditing: opts.edit ?? true,
      allowsMultipleSelection: false,
      aspect: toAspect(opts.ratio),
      quality: opts.quality ?? 0.9,
      exif: false,
    };

    const res =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

    if (res.canceled || !res.assets?.length) return { status: "cancelled" };
    return { status: "ok", asset: toPickedAsset(res.assets[0]) };
  } catch (e) {
    // A native failure (no camera app, missing module in an outdated build,
    // storage error) must never look like "nothing happened".
    if (__DEV__) console.warn(`[ImagePicker] ${source} launch failed`, e);
    return {
      status: "failed",
      message:
        source === "camera"
          ? "Could not open the camera on this device. Please try Gallery instead."
          : "Could not open your photo gallery. Please try again.",
    };
  }
}
