import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

import { buildSignedWebhook, MockPaymentAdapter } from "./mock";
import { QrisGateAdapter } from "./qrisgate";
import { parseTimestamp, signWebhook, verifySignature } from "./signature";
import { transitionFor } from "./status";

const SECRET = "whsec_test_123456";
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);

function adapter(fetchImpl?: typeof fetch) {
  return new QrisGateAdapter({ apiKey: "qg_live_test", webhookSecret: SECRET, fetchImpl });
}

function jsonResponse(body: unknown, status = 201) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const createInput = {
  reference: "DEP-261207-ABC123",
  amount: 50_000n,
  customerName: "Budi",
  returnUrl: "https://kedaidigi.com/dashboard/deposit/x",
  expiresInMinutes: 30,
};

describe("signature", () => {
  it("accepts seconds and milliseconds timestamps", () => {
    expect(parseTimestamp("1796650000")).toBe(1796650000_000);
    expect(parseTimestamp("1796650000123")).toBe(1796650000123);
    expect(parseTimestamp("abc")).toBeNull();
    expect(parseTimestamp(null)).toBeNull();
  });

  it("verifies hex and sha256= prefixed signatures and rejects tampering/old timestamps", () => {
    const ts = String(NOW / 1000);
    const body = '{"a":1}';
    const sig = signWebhook(SECRET, ts, body);
    const base = { secret: SECRET, timestamp: ts, rawBody: body, nowMs: NOW };
    expect(verifySignature({ ...base, signature: sig }).ok).toBe(true);
    expect(verifySignature({ ...base, signature: `sha256=${sig}` }).ok).toBe(true);
    expect(verifySignature({ ...base, signature: sig, rawBody: '{"a":2}' }).ok).toBe(false);
    expect(verifySignature({ ...base, signature: sig, secret: "other-secret" }).ok).toBe(false);
    expect(verifySignature({ ...base, signature: sig, nowMs: NOW + 6 * 60_000 }).ok).toBe(false);
    expect(verifySignature({ ...base, signature: "zz" }).ok).toBe(false);
  });
});

describe("QrisGateAdapter.createQris", () => {
  it("sends the documented request and maps the response", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        success: true,
        data: {
          transaction_id: "trx_1",
          external_order_id: "DEP-261207-ABC123",
          base_amount: 50000,
          unique_code: 7,
          total_amount: 50007,
          qr_string: "00020101021226670016COM.NOBUBANK.WWW",
          qr_image_base64: null,
          checkout_url: "https://qrisgate.web.id/pay/trx_1",
          expires_at: "2026-12-07T12:30:00Z",
        },
      }),
    );
    const out = await adapter(fetchImpl as unknown as typeof fetch).createQris(createInput);
    expect(out).toMatchObject({
      providerReference: "trx_1",
      baseAmount: 50_000n,
      uniqueCode: 7n,
      totalAmount: 50_007n,
      checkoutUrl: "https://qrisgate.web.id/pay/trx_1",
    });
    expect(out.expiresAt.toISOString()).toBe("2026-12-07T12:30:00.000Z");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://qrisgate.web.id/api/v1/transactions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer qg_live_test");
    expect(JSON.parse(String(init.body))).toEqual({
      external_order_id: "DEP-261207-ABC123",
      amount: 50000,
      customer_name: "Budi",
      return_url: "https://kedaidigi.com/dashboard/deposit/x",
    });
  });

  it("rejects responses whose amount does not match the request", async () => {
    const fetchImpl = async () =>
      jsonResponse({
        data: {
          transaction_id: "trx_1",
          base_amount: 5000,
          unique_code: 7,
          total_amount: 5007,
          qr_string: "00020101021226670016COM",
          expires_at: "2026-12-07T12:30:00Z",
        },
      });
    await expect(adapter(fetchImpl as unknown as typeof fetch).createQris(createInput)).rejects.toThrow(
      /tidak sesuai/,
    );
  });

  it("turns gateway errors into PaymentProviderError with the message", async () => {
    const fetchImpl = async () => jsonResponse({ message: "Saldo kredit tidak cukup" }, 402);
    await expect(adapter(fetchImpl as unknown as typeof fetch).createQris(createInput)).rejects.toThrow(
      /Saldo kredit tidak cukup/,
    );
  });
});

describe("QrisGateAdapter.verifyWebhook", () => {
  const body = {
    event: "payment.paid",
    transaction_id: "trx_1",
    external_order_id: "DEP-261207-ABC123",
    total_amount: 50007,
    paid_at: "2026-12-07T12:05:00Z",
  };

  it("parses a correctly signed paid event", () => {
    const { rawBody, headers } = buildSignedWebhook(body, {
      secret: SECRET,
      deliveryId: "dlv_1",
      timestampMs: NOW,
    });
    const r = adapter().verifyWebhook(rawBody, headers, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event).toMatchObject({
      eventId: "dlv_1",
      type: "paid",
      providerReference: "trx_1",
      reference: "DEP-261207-ABC123",
      amount: 50_007n,
    });
  });

  it("rejects a re-serialised body, a wrong secret, and unknown events become 'other'", () => {
    const { rawBody, headers } = buildSignedWebhook(body, { secret: SECRET, timestampMs: NOW });
    expect(adapter().verifyWebhook(rawBody.replace("50007", "90007"), headers, NOW).ok).toBe(false);
    const wrong = buildSignedWebhook(body, { secret: "not-the-secret", timestampMs: NOW });
    const r = adapter().verifyWebhook(wrong.rawBody, wrong.headers, NOW);
    expect(r).toMatchObject({ ok: false, status: 401 });
    const other = buildSignedWebhook(
      { ...body, event: "payment.something" },
      { secret: SECRET, timestampMs: NOW },
    );
    const o = adapter().verifyWebhook(other.rawBody, other.headers, NOW);
    expect(o.ok && o.event.type).toBe("other");
  });
});

describe("MockPaymentAdapter", () => {
  it("adds a small unique code and round-trips its own webhooks", async () => {
    const m = new MockPaymentAdapter();
    const q = await m.createQris(createInput);
    expect(q.uniqueCode).toBeGreaterThanOrEqual(1n);
    expect(q.uniqueCode).toBeLessThanOrEqual(10n);
    expect(q.totalAmount).toBe(50_000n + q.uniqueCode);
    const { rawBody, headers } = buildSignedWebhook({
      event: "payment.paid",
      transaction_id: q.providerReference,
      external_order_id: "DEP-1",
      total_amount: Number(q.totalAmount),
    });
    const r = m.verifyWebhook(rawBody, headers);
    expect(r.ok && r.event.amount).toBe(q.totalAmount);
  });
});

describe("transitionFor (PRD 7.7)", () => {
  it("pays waiting payments and flags late or mismatched ones", () => {
    expect(transitionFor("WAITING_PAYMENT", "paid", { amountMatches: true })).toEqual({
      action: "update",
      next: "PAID",
      review: false,
    });
    expect(transitionFor("EXPIRED", "paid", { amountMatches: true })).toMatchObject({
      next: "PAID",
      review: true,
    });
    expect(transitionFor("WAITING_PAYMENT", "paid", { amountMatches: false })).toMatchObject({
      next: "PAID",
      review: true,
    });
    expect(transitionFor("PAID", "paid", { amountMatches: true }).action).toBe("noop");
  });

  it("only expires open payments and only refunds paid ones", () => {
    expect(transitionFor("WAITING_PAYMENT", "expired", { amountMatches: true })).toMatchObject({
      next: "EXPIRED",
    });
    expect(transitionFor("WAITING_PAYMENT", "cancelled", { amountMatches: true })).toMatchObject({
      next: "FAILED",
    });
    expect(transitionFor("PAID", "expired", { amountMatches: true }).action).toBe("noop");
    expect(transitionFor("PAID", "refunded", { amountMatches: true })).toMatchObject({ next: "REFUNDED" });
    expect(transitionFor("WAITING_PAYMENT", "refunded", { amountMatches: true }).action).toBe("noop");
    expect(transitionFor("WAITING_PAYMENT", "other", { amountMatches: true }).action).toBe("noop");
  });
});
