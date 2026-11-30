import { useToast } from "@/components/common/Toast";
import { uploadToBackend } from "@/lib/backendUpload";
import { alertPermissionDenied, pickRawImage } from "@/lib/ImagePicker";
import { SKIP_CROP_JPEG_QUALITY, longestSideResize } from "@/lib/imageSizing";
import { validateImage } from "@/lib/imageValidation";
import { useTheme } from "@/theme/theme";
import type {
  CropRatioKey,
  ImageSourceKind,
  ImageUploadError,
  ImageUploadOutcome,
  ImageUploadResult,
  OpenImageUploader,
  OpenImageUploaderOptions,
} from "@/types/imageUpload.type";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as ImageManipulator from "expo-image-manipulator";
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from "react-native";
import ImageSourceSheet from "./ImageSourceSheet";
import CropScreen from "./CropScreen";
import type { CropOption, PickedAsset } from "@/types/imageUpload.type";

type Step = "idle" | "source" | "picking" | "crop" | "uploading";

type ContextValue = { openImageUploader: OpenImageUploader };

const ImageUploadContext = createContext<ContextValue | undefined>(undefined);

const DEFAULTS = { title: "Select Photo", quality: 0.9 } as const;

// Un-cropped images (verification documents) used to be uploaded as the raw
// full-quality original. Cap the longest side and re-encode before upload; if
// the resize itself fails, fall back to the original rather than block the upload.
async function downscaleForUpload(asset: PickedAsset): Promise<PickedAsset> {
  try {
    const resize = longestSideResize(asset.width, asset.height);
    const out = await ImageManipulator.manipulateAsync(asset.uri, resize ? [{ resize }] : [], {
      compress: SKIP_CROP_JPEG_QUALITY,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    return { uri: out.uri, width: out.width, height: out.height, mimeType: "image/jpeg" };
  } catch {
    return asset;
  }
}

/**
 * Hosts the ONE image selection/upload flow for the whole app.
 * Source sheet → native picker with the OS's own crop UI (allowsEditing) →
 * automatic upload of the returned cropped file. Mounted once in
 * app/_layout.tsx; screens call `useImageUploader()`.
 */
export function ImageUploadProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const t = useTheme();

  const [step, setStep] = useState<Step>("idle");
  const [options, setOptions] = useState<OpenImageUploaderOptions>({});
  // Source the user chose, launched only AFTER the sheet has really closed.
  const [pendingSource, setPendingSource] = useState<ImageSourceKind | null>(null);

  const [cropAsset, setCropAsset] = useState<PickedAsset | null>(null);

  const resolverRef = useRef<((v: ImageUploadOutcome) => void) | null>(null);
  // The in-flight upload, if any. Cleared (and aborted) by Cancel; `finish`
  // treats "no longer the current controller" as "the user already cancelled".
  const uploadAbortRef = useRef<AbortController | null>(null);
  const optionsRef = useRef<OpenImageUploaderOptions>({});

  const settle = useCallback((outcome: ImageUploadOutcome) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setStep("idle");
    setPendingSource(null);
    resolve?.(outcome);
  }, []);

  const fail = useCallback(
    (error: ImageUploadError) => {
      optionsRef.current.onError?.(error);
      showToast(error.message, "error");
    },
    [showToast],
  );

  const cancel = useCallback(() => {
    optionsRef.current.onCancel?.();
    settle(null);
  }, [settle]);

  const openImageUploader = useCallback<OpenImageUploader>(
    (opts = {}) => {
      // A second request while one is open resolves the first as cancelled.
      resolverRef.current?.(null);
      optionsRef.current = opts;
      setOptions(opts);
      setPendingSource(null);
      setStep("source");
      return new Promise<ImageUploadOutcome>((resolve) => {
        resolverRef.current = resolve;
      });
    },
    [],
  );

  /**
   * Tapping Camera/Gallery only RECORDS the choice and closes the sheet; the
   * picker is launched by the effect below once the sheet modal is really gone
   * (launching inline makes Android present the picker behind the modal).
   */
  const handleSelectSource = useCallback((source: ImageSourceKind) => {
    setPendingSource(source);
    setStep("picking");
  }, []);

  // Stop the in-flight upload from the loading modal (button or Android back).
  const cancelUpload = useCallback(() => {
    const controller = uploadAbortRef.current;
    if (!controller) return;
    uploadAbortRef.current = null;
    controller.abort();
    cancel();
  }, [cancel]);

  // Everything after the (optional) crop: hand back the file or upload it.
  const finish = useCallback(
    async (asset: PickedAsset, ratio: CropRatioKey, finishOpts: { downscale?: boolean } = {}) => {
      const o = optionsRef.current;
      const toResult = (a: PickedAsset): ImageUploadResult => ({
        uri: a.uri,
        width: a.width,
        height: a.height,
        ratio,
      });
      let result = toResult(asset);

      if (o.upload === false) {
        o.onUploadSuccess?.(result);
        settle(result);
        return;
      }

      // Only the picker's returned (cropped) file is ever uploaded.
      setStep("uploading");
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      try {
        let toUpload = asset;
        if (finishOpts.downscale) {
          toUpload = await downscaleForUpload(asset);
          result = toResult(toUpload);
          if (uploadAbortRef.current !== controller) return; // cancelled while resizing
        }
        const url = await uploadToBackend(toUpload.uri, { signal: controller.signal });
        if (uploadAbortRef.current !== controller) return; // cancelled: already settled
        uploadAbortRef.current = null;
        const uploaded: ImageUploadResult = { ...result, url };
        o.onUploadSuccess?.(uploaded);
        settle(uploaded);
      } catch (err: unknown) {
        if (uploadAbortRef.current !== controller) return; // cancelled: already settled
        uploadAbortRef.current = null;
        const message =
          (err as { code?: string } | null)?.code === "TIMEOUT"
            ? "Upload timed out. Please check your connection and try again."
            : "Upload failed. Please check your connection and try again.";
        o.onError?.({ code: "upload_failed", message });
        showToast(message, "error");
        // Resolve with the local file and no url — callers already treat that as a failed upload.
        settle(result);
      }
    },
    [settle, showToast],
  );

  const runPicker = useCallback(
    async (source: ImageSourceKind) => {
      const o = optionsRef.current;
      const outcome = await pickRawImage(source, {
        // Cropping is done by the in-app CropScreen (ratio selector); the OS editor is never used.
        edit: false,
        ratio: o.defaultAspectRatio ?? o.aspectRatios?.[0],
        // Full quality here — the crop step applies the single JPEG compression.
        quality: 1,
      });

      if (outcome.status === "denied") {
        alertPermissionDenied(source);
        o.onError?.({ code: "permission_denied", message: "Permission denied" });
        o.onCancel?.();
        settle(null);
        return;
      }
      if (outcome.status === "failed") {
        fail({ code: "invalid_file", message: outcome.message });
        setStep("source");
        return;
      }
      // Cancelled gallery or cancelled native crop: nothing is uploaded.
      if (outcome.status === "cancelled") {
        setStep("source");
        return;
      }

      const asset = outcome.asset;
      const validation = await validateImage(asset);
      if (!validation.ok) {
        fail(validation.error);
        setStep("source");
        return;
      }

      if (o.skipCrop) {
        // Verification documents: never cropped (but downscaled before upload).
        void finish(asset, "1:1", { downscale: true });
        return;
      }
      setCropAsset(asset);
      setStep("crop");
    },
    [fail, settle, finish],
  );

  // Launch the native picker once the sheet has unmounted and its dismiss
  // animation has settled. This effect must NOT clear pendingSource itself
  // (it is a dependency; clearing would cancel the timer it just scheduled).
  useEffect(() => {
    if (step !== "picking" || !pendingSource) return;
    const source = pendingSource;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        if (!cancelled) void runPicker(source);
      },
      Platform.OS === "android" ? 320 : 420,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [step, pendingSource, runPicker]);

  const handleRemove = useCallback(() => {
    optionsRef.current.onRemove?.();
    settle({ removed: true });
  }, [settle]);

  // Single allowed ratio = mandatory (locked). Otherwise offer All / 1:1 / 4:5 / 16:9 (+ the caller's default if it is another ratio).
  const [cropRatios, cropInitial] = useMemo<[CropOption[], CropOption]>(() => {
    const allowed = options.aspectRatios ?? [];
    const def = (options.defaultAspectRatio ?? allowed[0] ?? "1:1") as CropRatioKey;
    if (allowed.length === 1) return [[allowed[0]], allowed[0]];
    const list: CropOption[] = ["free", "1:1", "4:5", "16:9"];
    if (!list.includes(def)) list.push(def);
    return [list, def];
  }, [options.aspectRatios, options.defaultAspectRatio]);

  const value = useMemo(() => ({ openImageUploader }), [openImageUploader]);

  return (
    <ImageUploadContext.Provider value={value}>
      {children}

      <ImageSourceSheet
        visible={step === "source"}
        title={options.title ?? DEFAULTS.title}
        allowRemove={options.allowRemove}
        onSelect={handleSelectSource}
        onRemove={handleRemove}
        onClose={cancel}
      />

      {cropAsset && step === "crop" ? (
        <CropScreen
          visible
          uri={cropAsset.uri}
          width={cropAsset.width}
          height={cropAsset.height}
          ratios={cropRatios}
          initial={cropInitial}
          quality={options.quality ?? DEFAULTS.quality}
          maxDimension={options.maxDimension ?? 1440}
          onCancel={() => {
            // Nothing is uploaded and the original is untouched.
            setCropAsset(null);
            setStep("source");
          }}
          onDone={(r) => {
            setCropAsset(null);
            void finish({ uri: r.uri, width: r.width, height: r.height, mimeType: "image/jpeg" }, r.ratio);
          }}
        />
      ) : null}

      <Modal visible={step === "uploading"} transparent animationType="fade" statusBarTranslucent onRequestClose={cancelUpload}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" }}>
          <View style={{ backgroundColor: t.colors.surface, borderRadius: 14, paddingVertical: 20, paddingHorizontal: 28, alignItems: "center", gap: 10 }}>
            <ActivityIndicator color={t.colors.brand} />
            <Text style={{ color: t.colors.textPrimary }}>Uploading image…</Text>
            <Pressable
              onPress={cancelUpload}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Cancel upload"
              style={{ minHeight: 44, minWidth: 88, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 }}
            >
              <Text style={{ color: t.colors.textSecondary }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ImageUploadContext.Provider>
  );
}

/**
 * The only API screens need:
 *   const { openImageUploader } = useImageUploader();
 *   const res = await openImageUploader({ defaultAspectRatio: "1:1", upload: true });
 */
export function useImageUploader(): ContextValue {
  const ctx = useContext(ImageUploadContext);
  if (!ctx) {
    throw new Error("useImageUploader must be used within an ImageUploadProvider");
  }
  return ctx;
}
