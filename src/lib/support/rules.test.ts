import { describe, expect, it } from "vitest";
import { initialPriority, looksLikeCredential } from "./rules";

describe("looksLikeCredential", () => {
  it("flags passwords, account lines and OTP codes", () => {
    for (const t of [
      "password: Rahasia123",
      "sandi = qwerty99",
      "akunnya buyer1@gmail.com:Pw-123-abc tidak bisa login",
      "kode OTP saya 482913",
      "pin 1234",
    ])
      expect(looksLikeCredential(t), t).toBe(true);
  });

  it("allows ordinary complaints", () => {
    for (const t of [
      "Pesanan KD-261207-7KQ2MX belum masuk",
      "Saya sudah bayar deposit DEP-261207-ABCDEF jam 10:15",
      "email saya budi@contoh.id tidak menerima verifikasi",
      "password tidak bisa dipakai",
    ])
      expect(looksLikeCredential(t), t).toBe(false);
  });
});

describe("initialPriority", () => {
  it("raises payment and security issues", () => {
    expect(initialPriority("PAYMENT", "saldo belum masuk")).toBe("HIGH");
    expect(initialPriority("ACCOUNT", "akun saya diretas orang")).toBe("URGENT");
    expect(initialPriority("ORDER", "data belum muncul")).toBe("NORMAL");
  });
});
