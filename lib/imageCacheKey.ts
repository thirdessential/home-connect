/**
 * Stable image-cache key for signed media URLs. The backend returns presigned
 * S3 URLs whose query string (X-Amz-Signature, X-Amz-Date, ...) rotates every
 * ~30 minutes, so keying a disk cache on the full URL makes every rotation a
 * cache miss for the very same file. The key drops only the signing
 * parameters (anything else in the query still distinguishes images) and the
 * fragment. Pure, so it is unit tested.
 */

// AWS SigV4 (`X-Amz-*`), legacy S3/CloudFront signing and GCS signing parameters.
const SIGNING_PARAM_RE =
  /^(x-amz-[a-z0-9-]+|signature|expires|awsaccesskeyid|key-pair-id|policy|x-goog-[a-z0-9-]+|googleaccessid)$/i;

/** Cache key for expo-image's `source.cacheKey`; undefined (use the default) for non-http(s) sources. */
export function stableImageCacheKey(uri: string | null | undefined): string | undefined {
  if (typeof uri !== "string" || !/^https?:\/\//i.test(uri)) return undefined;
  const noHash = uri.split("#")[0];
  const queryAt = noHash.indexOf("?");
  if (queryAt === -1) return noHash;
  const base = noHash.slice(0, queryAt);
  const kept = noHash
    .slice(queryAt + 1)
    .split("&")
    .filter((pair) => pair && !SIGNING_PARAM_RE.test(pair.split("=")[0]));
  return kept.length ? `${base}?${kept.join("&")}` : base;
}
