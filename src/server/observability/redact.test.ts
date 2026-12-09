import { describe, expect, it } from "vitest";
import { maskEmail, REDACTED, redact, redactString } from "./redact";
import { scrubEvent } from "./sentry-options";

describe("redact", () => {
  it("hides sensitive keys regardless of case or separators", () => {
    const out = redact({
      email: "a@b.com",
      password: "x",
      PASSWORD_HASH: "y",
      "two-factor-secret": "z",
      nested: { accessToken: "t", voucher_code: "KD-123", ok: 1 },
      list: [{ apiKey: "k" }],
    });
    expect(out).toEqual({
      email: "a@b.com",
      password: REDACTED,
      PASSWORD_HASH: REDACTED,
      "two-factor-secret": REDACTED,
      nested: { accessToken: REDACTED, voucher_code: REDACTED, ok: 1 },
      list: [{ apiKey: REDACTED }],
    });
  });

  it("never leaks delivery payloads (PRD 27 skenario 9)", () => {
    const supplierResponse = { order: 991, status: "Completed", delivery: { username: "u", password: "p" } };
    const out = JSON.stringify(redact(supplierResponse));
    expect(out).not.toContain('"p"');
    expect(out).toContain(REDACTED);
  });

  it("redacts secrets embedded in strings", () => {
    expect(redactString("Authorization: Bearer abc.def-ghi")).toBe(`Authorization: Bearer ${REDACTED}`);
    expect(redactString("/reset-password?token=abcdef123&x=1")).toBe(`/reset-password?token=${REDACTED}&x=1`);
    expect(redactString("payload kd1.1.aaaa.bbbb.cccc end")).toBe(`payload ${REDACTED} end`);
  });

  it("handles cycles and dates", () => {
    const a: Record<string, unknown> = { when: new Date(0) };
    a.self = a;
    const out = redact(a) as Record<string, unknown>;
    expect(out.self).toBe("[Circular]");
    expect(out.when).toBeInstanceOf(Date);
  });

  it("masks emails", () => {
    expect(maskEmail("budi.santoso@gmail.com")).toBe("b***@gmail.com");
    expect(maskEmail("invalid")).toBe(REDACTED);
  });
});

describe("Sentry scrubbing", () => {
  it("drops cookies, bodies, auth headers and PII", () => {
    const event = scrubEvent({
      type: undefined,
      message: "gagal untuk token=supersecret",
      request: {
        url: "https://kedaidigi.com/reset-password?token=abc",
        cookies: { "authjs.session-token": "x" },
        data: { password: "p" },
        headers: { authorization: "Bearer x", cookie: "y", "user-agent": "UA" },
      },
      user: { id: "u1", email: "a@b.com", ip_address: "1.2.3.4" },
      extra: { password: "p", orderId: "o1" },
    });
    expect(event?.request?.cookies).toBeUndefined();
    expect(event?.request?.data).toBeUndefined();
    expect(event?.request?.headers).toEqual({ "user-agent": "UA" });
    expect(event?.request?.url).toBe(`https://kedaidigi.com/reset-password?token=${REDACTED}`);
    expect(event?.user).toEqual({ id: "u1" });
    expect(event?.extra).toEqual({ password: REDACTED, orderId: "o1" });
    expect(event?.message).toBe(`gagal untuk token=${REDACTED}`);
  });
});
