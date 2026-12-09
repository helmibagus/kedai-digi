import { describe, expect, it } from "vitest";
import {
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  normalizeRecoveryCode,
  totpUri,
  verifyTotp,
} from "./totp-core";

describe("TOTP", () => {
  const secret = generateTotpSecret();
  const t0 = Date.UTC(2026, 11, 7, 3, 0, 0);

  it("generates a base32 secret of 160 bits", () => {
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("accepts the current code and returns its time step", () => {
    const code = generateTotpCode(secret, t0);
    expect(verifyTotp(secret, code, t0)).toBe(Math.floor(t0 / 30_000));
  });

  it("tolerates ±1 period of clock drift but not more", () => {
    const prev = generateTotpCode(secret, t0 - 30_000);
    const old = generateTotpCode(secret, t0 - 90_000);
    expect(verifyTotp(secret, prev, t0)).not.toBeNull();
    expect(verifyTotp(secret, old, t0)).toBeNull();
  });

  it("rejects malformed and wrong codes", () => {
    expect(verifyTotp(secret, "abc", t0)).toBeNull();
    expect(verifyTotp(secret, "1234567", t0)).toBeNull();
    const code = generateTotpCode(secret, t0);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
    expect(verifyTotp(secret, wrong, t0)).toBeNull();
  });

  it("accepts codes typed with spaces", () => {
    const code = generateTotpCode(secret, t0);
    expect(verifyTotp(secret, `${code.slice(0, 3)} ${code.slice(3)}`, t0)).not.toBeNull();
  });

  it("builds an otpauth URI with the Kedai Digi issuer", () => {
    const uri = totpUri(secret, "budi@mail.com");
    expect(uri.startsWith("otpauth://totp/")).toBe(true);
    expect(uri).toContain("issuer=Kedai%20Digi");
  });
});

describe("recovery codes", () => {
  it("generates 10 unique codes without ambiguous characters", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  });

  it("normalizes user input", () => {
    expect(normalizeRecoveryCode(" abcde-fgh23 ")).toBe("ABCDEFGH23");
  });
});
