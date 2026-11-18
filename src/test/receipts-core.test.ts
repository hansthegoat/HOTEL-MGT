import { describe, expect, it } from "vitest";
import {
  buildEmail,
  bytesToBase64,
  cedis,
  escapeHtml,
  formatDateTime,
  formatDay,
  maskEmail,
  methodWording,
  nightsBetween,
  pdfFileName,
  pdfSafe,
  receiptData,
  receivedBy,
  refundReceiptNo,
  sameSecret,
  sendableEmail,
  stayWords,
  storagePath,
  type MailContext,
} from "../../edge-functions/send-receipt/core.ts";
import { checkTypedEmail, latestOf, mailStatusLine, sendWords, toGuestMessage, whenWords, NO_EMAIL_LINE } from "@/lib/api/receipts-map";

const ctx = (over: Partial<MailContext> = {}): MailContext => ({
  message: { id: "m1", kind: "receipt", attempts: 1, payload: {} },
  guest: { id: "g1", name: "Ama Mensah", email: "ama@gmail.com" },
  reservation: { id: "r1", check_in: "2026-11-20", check_out: "2026-11-22", status: "confirmed", deposit_status: "not_needed" },
  unit: { name: "Room 4" },
  timezone: "Africa/Accra",
  payment: {
    id: "p1",
    amount: "300",
    method: "momo",
    channel: "mobile_money",
    status: "confirmed",
    reference: "MCI-PS-ABCDEF123456",
    receipt_no: "MCI-000123",
    via_paystack: true,
    confirmed_at: "2026-11-18T14:32:00Z",
    recorded_by_name: "Esi Owusu",
  },
  totals: { charged: "800", paid: "400", refunded: "0", balance: "400" },
  ...over,
});

describe("money and dates", () => {
  it("formats cedis with pesewas and thousands", () => {
    expect(cedis(300)).toBe("GH₵ 300.00");
    expect(cedis("1250.5")).toBe("GH₵ 1,250.50");
    expect(cedis(0.1 + 0.2)).toBe("GH₵ 0.30");
    expect(cedis(-5)).toBe("-GH₵ 5.00");
    expect(cedis(null)).toBe("GH₵ 0.00");
  });

  it("shows the time in Accra", () => {
    expect(formatDateTime("2026-11-18T14:32:00Z")).toBe("18 Nov 2026, 14:32");
    expect(formatDateTime("2026-11-18T23:59:00+01:00")).toBe("18 Nov 2026, 22:59");
    expect(formatDateTime("")).toBe("");
    expect(formatDateTime("not a date")).toBe("");
  });

  it("reads calendar days without shifting them", () => {
    expect(formatDay("2026-11-20")).toBe("Fri 20 Nov 2026");
    expect(nightsBetween("2026-11-20", "2026-11-22")).toBe(2);
    expect(stayWords("2026-11-20", "2026-11-21")).toBe("Fri 20 Nov 2026 to Sat 21 Nov 2026 (1 night)");
  });
});

describe("how it was paid, in plain words", () => {
  it("MoMo with network and last four", () => {
    expect(methodWording({ method: "momo", channel: "mobile_money", bank: "MTN", last4: "3873" })).toBe("MTN MoMo ending 3873");
    expect(methodWording({ method: "momo", bank: "VOD", mobileNumber: "0201234567" })).toBe("Telecel MoMo ending 4567");
    expect(methodWording({ method: "momo", brand: "AirtelTigo" })).toBe("AirtelTigo MoMo");
    expect(methodWording({ method: "momo" })).toBe("Mobile money");
  });

  it("card, with the brand when known", () => {
    expect(methodWording({ method: "card", channel: "card", last4: "4081" })).toBe("Card ending 4081");
    expect(methodWording({ method: "card", channel: "card", brand: "visa", last4: "4081" })).toBe("Visa card ending 4081");
  });

  it("a card link paid with MoMo says MoMo", () => {
    expect(methodWording({ method: "card", channel: "mobile_money", bank: "MTN", last4: "1111" })).toBe("MTN MoMo ending 1111");
  });

  it("bank transfer", () => {
    expect(methodWording({ method: "bank_transfer" })).toBe("Bank transfer");
  });

  it("received by: staff at the desk, online for links, finance for bank", () => {
    const p = ctx().payment!;
    expect(receivedBy(p)).toBe("Esi Owusu");
    expect(receivedBy({ ...p, method: "card" })).toBe("Online payment");
    expect(receivedBy({ ...p, method: "bank_transfer", via_paystack: false, recorded_by_name: "Kojo Finance" })).toBe("Kojo Finance");
    expect(receivedBy({ ...p, recorded_by_name: null })).toBe("Front desk");
  });
});

describe("email addresses", () => {
  it("never sends to the made-up Paystack address", () => {
    expect(sendableEmail("guest-1a2b3c4d@megaloscharisinn.com")).toBeNull();
    expect(sendableEmail(" ama@gmail.com ")).toBe("ama@gmail.com");
    expect(sendableEmail("ama@gmail")).toBeNull();
    expect(sendableEmail("")).toBeNull();
    expect(sendableEmail(null)).toBeNull();
  });

  it("masks for the screen", () => {
    expect(maskEmail("ama.mensah@gmail.com")).toBe("a…@gmail.com");
    expect(maskEmail("nope")).toBe("nope");
  });

  it("checks what reception types", () => {
    expect(checkTypedEmail("  Ama@Gmail.com ")).toEqual({ ok: true, email: "Ama@Gmail.com" });
    expect(checkTypedEmail("").ok).toBe(false);
    expect(checkTypedEmail("ama at gmail").ok).toBe(false);
  });
});

describe("receipt data", () => {
  it("has every line the guest needs, and no VAT or TIN", () => {
    const d = receiptData(ctx(), "receipt", "MTN MoMo ending 3873");
    expect(d.title).toBe("Receipt");
    expect(d.receiptNo).toBe("MCI-000123");
    expect(d.amount).toBe("GH₵ 300.00");
    expect(d.when).toBe("18 Nov 2026, 14:32");
    const labels = Object.fromEntries(d.lines.map((l) => [l.label, l.value]));
    expect(labels).toMatchObject({
      Guest: "Ama Mensah",
      Room: "Room 4",
      Stay: "Fri 20 Nov 2026 to Sun 22 Nov 2026 (2 nights)",
      "Paid with": "MTN MoMo ending 3873",
      "Paystack reference": "MCI-PS-ABCDEF123456",
      "Received by": "Esi Owusu",
    });
    expect(d.totals).toEqual([
      { label: "Charged so far", value: "GH₵ 800.00" },
      { label: "Paid so far", value: "GH₵ 400.00" },
      { label: "Still to pay", value: "GH₵ 400.00" },
    ]);
    expect(JSON.stringify(d)).not.toMatch(/VAT|TIN/);
  });

  it("a deposit before arrival shows as credit", () => {
    const d = receiptData(ctx({ totals: { charged: 0, paid: 400, refunded: 0, balance: -400 } }), "receipt", "Card ending 1");
    expect(d.totals.at(-1)).toEqual({ label: "In credit", value: "GH₵ 400.00" });
  });

  it("refund receipt variant", () => {
    const c = ctx({
      refund: {
        id: "1a2b3c4d-0000-4000-8000-000000000000",
        amount: 50,
        kind: "deposit",
        route: "paystack",
        status: "completed",
        completed_at: "2026-11-19T09:05:00Z",
        approved_by_name: "Kofi",
      },
      totals: { charged: 0, paid: 400, refunded: 50, balance: -350 },
    });
    const d = receiptData(c, "refund_receipt", "MTN MoMo ending 3873");
    expect(d.title).toBe("Refund receipt");
    expect(d.receiptNo).toBe("MCI-R-1A2B3C4D");
    expect(d.amountLabel).toBe("Deposit refunded");
    expect(d.lines.find((l) => l.label === "Sent back to")?.value).toBe("MTN MoMo ending 3873");
    expect(d.totals[1]).toEqual({ label: "Paid so far", value: "GH₵ 350.00" });
  });

  it("bank transfer receipt names the company and the bank reference", () => {
    const p = { ...ctx().payment!, method: "bank_transfer", channel: null, via_paystack: false, reference: "FT2611", payer_name: "Acme Ltd" };
    const d = receiptData(ctx({ payment: p }), "receipt", "Bank transfer");
    const labels = Object.fromEntries(d.lines.map((l) => [l.label, l.value]));
    expect(labels["Paid by"]).toBe("Acme Ltd");
    expect(labels["Bank reference"]).toBe("FT2611");
    expect(labels["Paystack reference"]).toBeUndefined();
  });
});

describe("emails", () => {
  it("receipt email escapes the guest's name and mentions the attachment", () => {
    const e = buildEmail("receipt", ctx({ guest: { name: "<b>Ama</b>", email: "a@b.co" } }), "MTN MoMo ending 3873");
    expect(e.subject).toBe("Your receipt MCI-000123 from Megalos Charis Inn");
    expect(e.html).not.toContain("<b>Ama</b>");
    expect(e.html).toContain("&lt;b&gt;Ama&lt;/b&gt;");
    expect(e.text).toContain("attached");
    expect(e.html).toContain("Stay Relaxed. Feel at Home.");
    expect(e.html).toContain("0543471797");
  });

  it("deposit request carries the Paystack link as a button", () => {
    const c = ctx({
      message: { id: "m", kind: "deposit_request", payload: { link: "https://checkout.paystack.com/abc", amount: 400, due_by: "2026-11-19T10:00:00Z" } },
      reservation: { id: "r1", check_in: "2026-11-25", check_out: "2026-11-27", status: "pending", deposit_status: "waiting", deposit_due: 400 },
    });
    const e = buildEmail("deposit_request", c);
    expect(e.html).toContain('href="https://checkout.paystack.com/abc"');
    expect(e.text).toContain("Pay GH₵ 400.00: https://checkout.paystack.com/abc");
    expect(e.text).toContain("19 Nov 2026, 10:00");
  });

  it("booking confirmation for a held room asks for the deposit", () => {
    const c = ctx({ reservation: { id: "r1", check_in: "2026-11-25", check_out: "2026-11-27", status: "pending", deposit_status: "waiting", deposit_due: "400", deposit_due_by: "2026-11-19T10:00:00Z" } });
    const e = buildEmail("booking_confirmation", c);
    expect(e.subject).toContain("held");
    expect(e.text).toContain("GH₵ 400.00");
    expect(buildEmail("booking_confirmation", ctx()).subject).toContain("confirmed");
  });

  it("pre-arrival names the day", () => {
    expect(buildEmail("pre_arrival", ctx()).text).toContain("tomorrow, Fri 20 Nov 2026");
  });

  it("escapes html", () => {
    expect(escapeHtml(`a<b>"c"&'d'`)).toBe("a&lt;b&gt;&quot;c&quot;&amp;&#39;d&#39;");
  });
});

describe("files and text for the PDF", () => {
  it("stores by month in inn time", () => {
    expect(storagePath("MCI-000123", "2026-11-30T23:30:00Z")).toBe("2026/11/MCI-000123.pdf");
    expect(storagePath("MCI/../x", null)).toBe("undated/MCI----x.pdf");
    expect(pdfFileName("MCI-000123")).toBe("MCI-000123.pdf");
    expect(refundReceiptNo("abcdef12-3456-4000-8000-000000000000")).toBe("MCI-R-ABCDEF12");
  });

  it("keeps text drawable by the PDF fonts", () => {
    expect(pdfSafe("Ɛfua Ɔsei")).toBe("Efua Osei");
    expect(pdfSafe("Kwame Nkrumah – GH₵")).toBe("Kwame Nkrumah – GH₵");
    expect(pdfSafe("Zoë Ŵ")).toBe("Zoë W");
    expect(pdfSafe("你好")).toBe("??");
    expect(pdfSafe("a\nb")).toBe("a b");
  });

  it("base64 and secrets", () => {
    expect(bytesToBase64(new TextEncoder().encode("hello"))).toBe("aGVsbG8=");
    expect(sameSecret("abc", "abc")).toBe(true);
    expect(sameSecret("abc", "abd")).toBe(false);
    expect(sameSecret("", "")).toBe(false);
  });
});

describe("status words on screen", () => {
  const now = new Date("2026-11-18T16:00:00");
  const msg = (o: Record<string, unknown>) =>
    toGuestMessage({ id: "1", kind: "receipt", status: "sent", to_email: "ama@gmail.com", created_at: "2026-11-18T14:00:00", sent_at: "2026-11-18T14:32:00", attempts: 1, ...o });

  it("sent today shows the time", () => {
    expect(mailStatusLine(msg({}), now).text).toBe("Emailed to a…@gmail.com at 14:32");
    expect(whenWords("2026-11-17T09:05:00", now)).toBe("17 Nov at 09:05");
  });

  it("no email on file", () => {
    expect(mailStatusLine(msg({ status: "no_email" }), now).text).toBe(NO_EMAIL_LINE);
  });

  it("failed says why and whether it will try again", () => {
    const auto = mailStatusLine(msg({ status: "failed", last_error: "Email service said: bad", attempts: 1 }), now);
    expect(auto.tone).toBe("bad");
    expect(auto.text).toContain("It will try again by itself.");
    const manual = mailStatusLine(msg({ status: "failed", requested_by_name: "Esi", attempts: 1 }), now);
    expect(manual.text).not.toContain("by itself");
  });

  it("sending is busy, nothing yet is quiet", () => {
    expect(mailStatusLine(msg({ status: "queued" }), now).busy).toBe(true);
    expect(mailStatusLine(undefined, now).text).toBe("Not emailed yet");
  });

  it("latest and button words", () => {
    const a = msg({ id: "a", created_at: "2026-11-18T10:00:00" });
    const b = msg({ id: "b", created_at: "2026-11-18T11:00:00" });
    expect(latestOf([a, b])?.id).toBe("b");
    expect(sendWords(undefined)).toBe("Email to guest");
    expect(sendWords(b)).toBe("Send again");
  });
});
