import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import {
  NETWORKS,
  formatGhanaPhone,
  guessNetwork,
  isNotSwitchedOn,
  mapRowStatus,
  mapStartStatus,
  normalizeGhanaPhone,
  paymentLinkMessage,
  startErrorMessage,
  watchExpired,
  PAYSTACK_NOT_SWITCHED_ON_MESSAGE,
} from "@/lib/api/paystack-map";
import { PaystackNotConnectedError, startPaystackPayment } from "@/lib/api/payments";
import { constantTimeEqual, paystackSignature, verifyPaystackSignature } from "../../edge-functions/paystack-webhook/signature";

beforeEach(() => {
  invoke.mockReset();
  rpc.mockReset();
});

describe("Ghana phone numbers", () => {
  it("normalises the usual ways of writing one", () => {
    expect(normalizeGhanaPhone("024 123 4567")).toBe("0241234567");
    expect(normalizeGhanaPhone("+233 24 123 4567")).toBe("0241234567");
    expect(normalizeGhanaPhone("233241234567")).toBe("0241234567");
    expect(normalizeGhanaPhone("241234567")).toBe("0241234567");
  });
  it("refuses what cannot be a number", () => {
    expect(normalizeGhanaPhone("")).toBeNull();
    expect(normalizeGhanaPhone("12345")).toBeNull();
    expect(normalizeGhanaPhone("024123456789")).toBeNull();
  });
  it("shows it in groups", () => {
    expect(formatGhanaPhone("0241234567")).toBe("024 123 4567");
    expect(formatGhanaPhone("abc")).toBe("abc");
  });
  it("guesses the network from the first digits, and the three networks exist", () => {
    expect(guessNetwork("0241234567")).toBe("mtn");
    expect(guessNetwork("0201234567")).toBe("telecel");
    expect(guessNetwork("0261234567")).toBe("airteltigo");
    expect(guessNetwork("0001234567")).toBeUndefined();
    expect(NETWORKS.map((n) => n.label)).toEqual(["MTN", "Telecel", "AirtelTigo"]);
  });
});

describe("statuses", () => {
  it("maps what Paystack says at the start", () => {
    expect(mapStartStatus("pay_offline")).toBe("waiting");
    expect(mapStartStatus("pending")).toBe("waiting");
    expect(mapStartStatus("send_otp")).toBe("needs_code");
    expect(mapStartStatus("link")).toBe("link");
    expect(mapStartStatus("success")).toBe("paid");
    expect(mapStartStatus("failed")).toBe("failed");
    expect(mapStartStatus(undefined)).toBe("waiting");
  });
  it("maps the payment row", () => {
    expect(mapRowStatus("confirmed")).toBe("confirmed");
    expect(mapRowStatus("failed")).toBe("failed");
    expect(mapRowStatus("pending")).toBe("pending");
    expect(mapRowStatus(null)).toBe("pending");
  });
  it("stops watching after two minutes", () => {
    expect(watchExpired(0, 119_999)).toBe(false);
    expect(watchExpired(0, 120_000)).toBe(true);
  });
});

describe("errors in plain words", () => {
  it("says Paystack is not switched on for a missing function, key or database script", () => {
    expect(isNotSwitchedOn(404, undefined)).toBe(true);
    expect(isNotSwitchedOn(503, "paystack_not_configured")).toBe(true);
    expect(isNotSwitchedOn(503, "database_not_updated")).toBe(true);
    expect(isNotSwitchedOn(400, "bad_phone")).toBe(false);
    expect(startErrorMessage("paystack_not_configured", "x", 503)).toBe(PAYSTACK_NOT_SWITCHED_ON_MESSAGE);
  });
  it("keeps the server's own sentence for rule errors and has a fallback", () => {
    expect(startErrorMessage("start_refused", "That is more than the booking still owes", 400)).toBe("That is more than the booking still owes");
    expect(startErrorMessage(undefined, undefined, undefined)).toMatch(/Nothing was charged/);
    expect(startErrorMessage("bad_phone", undefined, 400)).toMatch(/phone number/);
    expect(startErrorMessage(undefined, undefined, 403)).toMatch(/not allowed/);
  });
  it("writes a message to send to the guest", () => {
    const m = paymentLinkMessage({ guest: "Kofi Mensah", amount: 480, link: "https://checkout.paystack.com/abc" });
    expect(m).toContain("Hello Kofi");
    expect(m).toContain("GH₵ 480");
    expect(m).toContain("https://checkout.paystack.com/abc");
  });
});

describe("startPaystackPayment", () => {
  it("sends ids, amount and a normalised phone, and never a secret", async () => {
    invoke.mockResolvedValue({ data: { paymentId: "p1", reference: "MCI-PS-ABC", receiptNo: "MCI-000001", amount: 200, status: "pay_offline", displayText: "Approve on your phone" }, error: null });
    const r = await startPaystackPayment({ reservationId: "r1", amount: 200, method: "momo", requestId: "q1", phone: "024 123 4567", network: "mtn" });
    expect(invoke).toHaveBeenCalledWith("paystack-init", { body: expect.objectContaining({ action: "start", reservationId: "r1", amount: 200, method: "momo", purpose: "bill", requestId: "q1", phone: "0241234567", network: "mtn" }) });
    expect(r).toMatchObject({ paymentId: "p1", reference: "MCI-PS-ABC", state: "waiting", displayText: "Approve on your phone", repeat: false });
  });
  it("gives a link for card and deposit", async () => {
    invoke.mockResolvedValue({ data: { paymentId: "p2", reference: "MCI-PS-XYZ", amount: 480, status: "link", authorizationUrl: "https://checkout.paystack.com/x" }, error: null });
    const r = await startPaystackPayment({ reservationId: "r1", amount: 480, method: "card", purpose: "deposit", requestId: "q2" });
    expect(r.state).toBe("link");
    expect(r.link).toBe("https://checkout.paystack.com/x");
  });
  it("turns a missing function into PaystackNotConnectedError", async () => {
    const ctx = new Response(JSON.stringify({ error: "x", code: "paystack_not_configured" }), { status: 503 });
    invoke.mockResolvedValue({ data: null, error: { name: "FunctionsHttpError", message: "x", context: ctx } });
    await expect(startPaystackPayment({ reservationId: "r", amount: 1, method: "card", requestId: "q" })).rejects.toBeInstanceOf(PaystackNotConnectedError);
  });
  it("passes the server's plain sentence through for a refused amount", async () => {
    const ctx = new Response(JSON.stringify({ error: "That is more than the booking still owes (GH₵ 300 after payments already waiting)", code: "start_refused" }), { status: 400 });
    invoke.mockResolvedValue({ data: null, error: { name: "FunctionsHttpError", message: "x", context: ctx } });
    await expect(startPaystackPayment({ reservationId: "r", amount: 999, method: "card", requestId: "q" })).rejects.toThrow(/more than the booking still owes/);
  });
  it("never touches the payments table or marks anything paid", async () => {
    invoke.mockResolvedValue({ data: { paymentId: "p", reference: "MCI-PS-1", amount: 1, status: "success", repeat: true }, error: null });
    const r = await startPaystackPayment({ reservationId: "r", amount: 1, method: "card", requestId: "q" });
    expect(r.state).toBe("paid"); // only because the server said so
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("webhook signature (the same file the Edge Function uses)", () => {
  const secret = "test-only-not-a-real-key";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "MCI-PS-ABC", amount: 20000 } });

  it("is the HMAC-SHA512 of the raw body, in hex", async () => {
    const sig = await paystackSignature(body, secret);
    expect(sig).toMatch(/^[0-9a-f]{128}$/);
    // Known answer, computed independently with Node's crypto
    const { createHmac } = await import("node:crypto");
    expect(sig).toBe(createHmac("sha512", secret).update(body).digest("hex"));
  });
  it("accepts the right signature", async () => {
    expect(await verifyPaystackSignature(body, await paystackSignature(body, secret), secret)).toBe(true);
  });
  it("refuses a changed body, a wrong key, a wrong or missing signature", async () => {
    const sig = await paystackSignature(body, secret);
    expect(await verifyPaystackSignature(body + " ", sig, secret)).toBe(false);
    expect(await verifyPaystackSignature(body, sig, "another-key")).toBe(false);
    expect(await verifyPaystackSignature(body, "0".repeat(128), secret)).toBe(false);
    expect(await verifyPaystackSignature(body, "", secret)).toBe(false);
    expect(await verifyPaystackSignature(body, null, secret)).toBe(false);
    expect(await verifyPaystackSignature(body, sig, undefined)).toBe(false);
  });
  it("compares strings of different lengths without throwing", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });
});
