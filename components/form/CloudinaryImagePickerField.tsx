// Placeholder: implement this in your cloudinary helper
import { deleteImage } from "@/lib/cloudinary";
import { useImageUploader } from "@/components/image-upload";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useState } from "react";
import { Image, Text, TouchableOpacity, View } from "react-native";
import { useTheme } from "../../theme/theme";
import { Card } from "../UI/Card";

interface CloudinaryImagePickerFieldProps {
  label?: string;
  value: string[];
  onChange: (images: string[]) => void;
  max?: number;
  style?: any;
  tileSize?: number;
  disabled?: boolean;
}

function CloudinaryImagePickerField({
  label = "Photos",
  value,
  onChange,
  max = 6,
  style,
  tileSize = 96,
  disabled = false,
}: CloudinaryImagePickerFieldProps) {
  const t = useTheme();
  // Remove upload logic from picker field; parent handles upload
  const [error, setError] = useState<string | null>(null);
  const { openImageUploader } = useImageUploader();

  // Camera/Gallery choice, crop and preview all live in the universal flow
  // (components/image-upload). This field only receives the final local URI —
  // the parent form still owns the upload, so nothing about its API changes.
  const handleAddImage = useCallback(async () => {
    if (disabled) return;
    setError(null);
    try {
      const res = await openImageUploader({
        title: "Add Photo",
        aspectRatios: ["1:1", "4:3", "16:9"],
        defaultAspectRatio: "1:1",
        quality: 0.85,
        upload: false,
        confirmLabel: "Use Photo",
      });
      if (!res || !("uri" in res)) return;
      onChange([...value, res.uri]);
    } catch {
      setError("Could not add that photo. Please try again.");
    }
  }, [disabled, value, onChange, openImageUploader]);

  // Extracts the Cloudinary public ID from a full URL
  function extractCloudinaryPublicId(url: string): string | null {
    // Example: https://res.cloudinary.com/demo/image/upload/v1234567890/folder/myimage.jpg
    // Should return: folder/myimage (without extension)
    try {
      const parts = url.split("/upload/");
      if (parts.length < 2) return null;
      let publicIdWithVersion = parts[1];
      // Remove version if present (e.g., v1234567890/)
      publicIdWithVersion = publicIdWithVersion.replace(/^v\d+\//, "");
      // Remove extension
      return publicIdWithVersion.replace(/\.[a-zA-Z0-9]+$/, "");
    } catch {
      return null;
    }
  }

  const handleRemove = useCallback(
    async (uri: string) => {
      if (disabled) return;
      try {
        const publicId = extractCloudinaryPublicId(uri);
        if (publicId) {
          await deleteImage(publicId);
        }
      } catch (e) {
        // Optionally show error, but still remove from UI
        // Alert.alert('Failed to delete image from storage', e instanceof Error ? e.message : String(e));
      }
      onChange(value.filter((u) => u !== uri));
    },
    [disabled, value, onChange]
  );

  const addTile = useMemo(
    () =>
      value.length < max && (
        <View style={{ width: tileSize, height: tileSize }}>
          <TouchableOpacity
            onPress={handleAddImage}
            accessibilityRole="button"
            accessibilityLabel="Add photo"
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: t.colors.border,
              borderRadius: t.radii.m,
              backgroundColor: t.colors.surfaceAlt,
              alignItems: "center",
              justifyContent: "center",
            }}
            disabled={disabled}
          >
            <Text
              style={{
                color: t.colors.textSecondary,
                fontFamily: "Roboto_700Bold",
                fontSize: 18, letterSpacing: 0.25,
              }}
            >
              ＋
            </Text>
            <Text
              style={{
                color: t.colors.textSecondary,
                fontSize: 12, letterSpacing: 0.25,
                marginTop: 2,
              }}
            >
              Add Photo
            </Text>
          </TouchableOpacity>
        </View>
      ),
    [value.length, max, tileSize, handleAddImage, t, disabled]
  );

  const imageTiles = useMemo(
    () =>
      value.map((uri) => (
        <View
          key={uri}
          style={{
            width: tileSize,
            height: tileSize,
            position: "relative",
          }}
        >
          <Image
            source={{ uri }}
            style={{
              width: "100%",
              height: "100%",
              borderRadius: t.radii.m,
            }}
          />
          {!disabled && (
            <TouchableOpacity
              onPress={() => handleRemove(uri)}
              accessibilityLabel="Remove"
              style={{
                position: "absolute",
                top: 4,
                right: 4,
                backgroundColor: "rgba(0,0,0,0.6)",
                borderRadius: 12,
                paddingHorizontal: 6,
                paddingVertical: 2,
              }}
            >
              <Ionicons name="close-outline" size={16} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      )),
    [value, tileSize, t, disabled, handleRemove]
  );

  return (
    <Card style={style}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 8,
        }}
      >
        <Text
          style={{
            fontFamily: "Roboto_700Bold",
            color: t.colors.textPrimary,
            marginRight: 6,
          }}
        >
          {label}
        </Text>
        <Text style={{ color: t.colors.textSecondary, fontSize: 12, letterSpacing: 0.25 }}>
          ({value.length}/{max})
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {addTile}
        {imageTiles}
      </View>
      {error && (
        <Text style={{ color: t.colors.error, fontSize: 12, letterSpacing: 0.25, marginTop: 6 }}>
          {error}
        </Text>
      )}
    </Card>
  );
}

export default React.memo(CloudinaryImagePickerField);
