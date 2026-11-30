import { Post } from "@/lib/httpMethods";
import { fileNameFromUri, inferMimeType } from "@/lib/imageValidation";

// Hard stop for one image upload; the loading modal also offers Cancel.
export const UPLOAD_TIMEOUT_MS = 60000;

type UploadResponse = { success?: boolean; error?: string; data?: { url?: string; public_id?: string } };

// Real backend local-storage upload (POST /api/media/upload, multipart field
// "file") — NOT Cloudinary. The single shared implementation of this pattern;
// reused by ResidentProofStep and PostForm rather than duplicated per-screen.
// Same endpoint as uploadToBackend(), but also returns the permanent S3 key
// (`public_id`) — needed by callers that persist the image reference (e.g.
// profile picture) rather than just displaying it once. The signed `url` in
// the response expires; only the key is safe to store.
export async function uploadToBackendKeyed(
  uri: string,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<{ key: string; url: string }> {
  const form = new FormData();
  // Filename and MIME must agree with the actual file, otherwise the server's
  // type check rejects the part.
  const name = fileNameFromUri(uri);
  const type = inferMimeType(uri);
  form.append("file", { uri, name, type } as unknown as Blob);

  if (__DEV__) console.log("[uploadToBackend] POST /api/media/upload", { name, type });

  // Goes through the shared request wrapper, so uploads get the same 401
  // refresh-and-retry, friendly offline/timeout errors and (here) a 60s abort
  // + caller cancel instead of a bare fetch that could hang forever.
  let json: UploadResponse;
  try {
    json = await Post<UploadResponse>("/api/media/upload", form, {
      timeoutMs: opts.timeoutMs ?? UPLOAD_TIMEOUT_MS,
      signal: opts.signal,
    });
  } catch (err: unknown) {
    if (__DEV__) console.warn("[uploadToBackend] failed", err);
    // Keep the historical wording when the server sent no message of its own.
    const { status, message } = (err ?? {}) as { status?: unknown; message?: unknown };
    if (typeof status === "number" && /^HTTP \d+$/.test(String(message))) {
      throw new Error(`Upload failed (HTTP ${status})`);
    }
    throw err;
  }

  if (!json?.success || !json?.data?.url || !json?.data?.public_id) {
    if (__DEV__) console.warn("[uploadToBackend] rejected", { json });
    throw new Error(json?.error || "Upload failed");
  }
  return { key: json.data.public_id, url: json.data.url };
}

// Real backend local-storage upload (POST /api/media/upload, multipart field
// "file") — NOT Cloudinary. The single shared implementation of this pattern;
// reused by ResidentProofStep and PostForm rather than duplicated per-screen.
export async function uploadToBackend(
  uri: string,
  opts?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<string> {
  const { url } = await uploadToBackendKeyed(uri, opts);
  return url;
}
