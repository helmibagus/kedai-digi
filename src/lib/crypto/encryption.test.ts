import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt, EncryptionError, envelopeKeyVersion, parseKeyRing, reencrypt } from "./encryption";

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");
const ringV1 = parseKeyRing(`1:${k1}`);
const ringV1V2 = parseKeyRing(`2:${k2},1:${k1}`);

describe("AES-256-GCM encryption", () => {
  it("round-trips plaintext with context", () => {
    const { envelope, keyVersion } = encrypt("user@mail.com / P4ssw0rd!", ringV1, "delivery:abc");
    expect(keyVersion).toBe(1);
    expect(envelope.startsWith("kd1.1.")).toBe(true);
    expect(envelope).not.toContain("P4ssw0rd");
    expect(decrypt(envelope, ringV1, "delivery:abc")).toBe("user@mail.com / P4ssw0rd!");
  });

  it("handles unicode and empty strings", () => {
    for (const text of ["", "Kode voucher: KD-7F3A ✓ — Rp49.900"]) {
      expect(decrypt(encrypt(text, ringV1).envelope, ringV1)).toBe(text);
    }
  });

  it("uses a fresh IV every time", () => {
    const a = encrypt("same", ringV1).envelope;
    const b = encrypt("same", ringV1).envelope;
    expect(a).not.toBe(b);
  });

  it("rejects ciphertext moved to another record (AAD mismatch)", () => {
    const { envelope } = encrypt("secret", ringV1, "delivery:item-1");
    expect(() => decrypt(envelope, ringV1, "delivery:item-2")).toThrow(EncryptionError);
  });

  it("rejects tampered ciphertext", () => {
    const { envelope } = encrypt("secret-value", ringV1);
    const parts = envelope.split(".");
    const ct = Buffer.from(parts[4]!, "base64url");
    ct[0] = ct[0]! ^ 0xff;
    parts[4] = ct.toString("base64url");
    expect(() => decrypt(parts.join("."), ringV1)).toThrow("Dekripsi gagal");
  });

  it("rejects unknown format and unknown key version", () => {
    expect(() => decrypt("plain-text", ringV1)).toThrow(EncryptionError);
    const { envelope } = encrypt("x", ringV1V2);
    expect(() => decrypt(envelope, ringV1)).toThrow("Kunci versi 2 tidak tersedia");
  });

  it("supports key rotation: new data uses newest key, old data still decrypts", () => {
    const old = encrypt("lama", ringV1, "ctx").envelope;
    expect(decrypt(old, ringV1V2, "ctx")).toBe("lama");
    const rotated = reencrypt(old, ringV1V2, "ctx");
    expect(rotated.keyVersion).toBe(2);
    expect(envelopeKeyVersion(rotated.envelope)).toBe(2);
    expect(decrypt(rotated.envelope, ringV1V2, "ctx")).toBe("lama");
  });

  it("validates key ring specs", () => {
    expect(() => parseKeyRing("")).toThrow(EncryptionError);
    expect(() => parseKeyRing(`1:${randomBytes(16).toString("base64")}`)).toThrow("32 byte");
    expect(() => parseKeyRing(`0:${k1}`)).toThrow("Versi");
    expect(() => parseKeyRing(`1:${k1},1:${k2}`)).toThrow("duplikat");
  });
});
