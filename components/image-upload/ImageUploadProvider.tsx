import { useToast } from "@/components/common/Toast";
import { uploadToBackend } from "@/lib/backendUpload";
import { alertPermissionDenied, pickRawImage } from "@/lib/ImagePicker";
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
import { ActivityIndicator, Modal, Platform, Text, View } from "react-native";
import ImageSourceSheet from "./ImageSourceSheet";

type Step = "idle" | "source" | "picking" | "uploading";

type ContextValue = { openImageUploader: OpenImageUploader };

const ImageUploadContext = createContext<ContextValue | undefined>(undefined);

const DEFAULTS = { title: "Select Photo", quality: 0.9 } as const;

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

  const resolverRef = useRef<((v: ImageUploadOutcome) => void) | null>(null);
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

  const runPicker = useCallback(
    async (source: ImageSourceKind) => {
      const o = optionsRef.current;
      const outcome = await pickRawImage(source, {
        // Verification documents are never cropped.
        edit: !o.skipCrop,
        ratio: o.defaultAspectRatio ?? o.aspectRatios?.[0],
        quality: o.quality ?? DEFAULTS.quality,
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

      const result: ImageUploadResult = {
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        ratio: (o.defaultAspectRatio ?? o.aspectRatios?.[0] ?? "1:1") as CropRatioKey,
      };

      if (o.upload === false) {
        o.onUploadSuccess?.(result);
        settle(result);
        return;
      }

      // Only the picker's returned (cropped) file is ever uploaded.
      setStep("uploading");
      try {
        const url = await uploadToBackend(asset.uri);
        const uploaded: ImageUploadResult = { ...result, url };
        o.onUploadSuccess?.(uploaded);
        settle(uploaded);
      } catch {
        const message = "Upload failed. Please check your connection and try again.";
        o.onError?.({ code: "upload_failed", message });
        showToast(message, "error");
        // Resolve with the local file and no url — callers already treat that as a failed upload.
        settle(result);
      }
    },
    [fail, settle, showToast],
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

      <Modal visible={step === "uploading"} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" }}>
          <View style={{ backgroundColor: t.colors.surface, borderRadius: 14, paddingVertical: 20, paddingHorizontal: 28, alignItems: "center", gap: 10 }}>
            <ActivityIndicator color={t.colors.brand} />
            <Text style={{ color: t.colors.textPrimary }}>Uploading image…</Text>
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
