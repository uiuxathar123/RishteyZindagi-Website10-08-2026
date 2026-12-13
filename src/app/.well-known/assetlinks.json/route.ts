/**
 * Digital Asset Links — proves to Android that the RishteyZindagi app and this website belong together, so the
 * Play Store app (Trusted Web Activity) opens full-screen without a browser address bar.
 *
 * Env: TWA_PACKAGE_NAME (default com.rishteyzindagi.app) and TWA_SHA256_FINGERPRINTS — comma-separated SHA-256
 * certificate fingerprints (the upload key AND the Play App Signing key from Play Console → App integrity).
 * Fingerprints are public values, not secrets.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const pkg = (process.env.TWA_PACKAGE_NAME || "com.rishteyzindagi.app").trim();
  const prints = (process.env.TWA_SHA256_FINGERPRINTS || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
  });
}
