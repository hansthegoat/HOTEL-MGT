// Pure helpers for the Paystack webhook. No Deno or Node specifics, only Web Crypto, so the same file runs in the
// Edge Function and in the vitest unit test (src/test/paystack-signature.test.ts).

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA512 of the RAW request body with the secret key, as lowercase hex (what Paystack sends in x-paystack-signature). */
export async function paystackSignature(rawBody: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(rawBody)));
}

/** Compares two strings without stopping at the first difference. */
export function constantTimeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** True only when the header is the correct signature of this exact body. A missing header or secret is never valid. */
export async function verifyPaystackSignature(rawBody: string, header: string | null | undefined, secret: string | null | undefined): Promise<boolean> {
  if (!header || !secret) return false;
  const expected = await paystackSignature(rawBody, secret);
  return constantTimeEqual(expected, header.trim().toLowerCase());
}
