import { describe, expect, it } from "vitest";
import {
  businessFormSchema,
  EMPTY_BUSINESS,
  formatWhatsapp,
  missingBusinessFields,
  parseBusiness,
  termsVersion,
} from "./business-rules";

const full = {
  legalName: "CV Contoh Digital",
  nib: "1234567890123",
  address: "Jl. Contoh No. 1, Jakarta",
  email: "halo@contoh.test",
  whatsapp: "6281234567890",
  hours: "Setiap hari, 09.00–21.00 WIB",
  deliveryRetentionDays: 30,
  effectiveDate: "2026-12-15",
};

describe("identitas usaha", () => {
  it("kosong → semua field wajib terdaftar", () => {
    expect(missingBusinessFields(EMPTY_BUSINESS)).toHaveLength(8);
    expect(missingBusinessFields(full)).toEqual([]);
    expect(missingBusinessFields({ ...full, nib: "", deliveryRetentionDays: null })).toEqual([
      "nib",
      "deliveryRetentionDays",
    ]);
  });

  it("nilai rusak di database jatuh ke kosong", () => {
    expect(parseBusiness({ legalName: 5 })).toEqual(EMPTY_BUSINESS);
    expect(parseBusiness(full)).toEqual(full);
  });

  it("versi S&K mengikuti tanggal berlaku", () => {
    expect(termsVersion({ effectiveDate: null })).toBe("2026-12-draft");
    expect(termsVersion({ effectiveDate: "2026-12-15" })).toBe("legal-2026-12-15");
  });

  it("format WhatsApp", () => {
    expect(formatWhatsapp("6281234567890")).toBe("+62 812-3456-7890");
    expect(formatWhatsapp("12")).toBe("12");
  });
});

describe("form identitas usaha", () => {
  const form = {
    legalName: " CV Contoh ",
    nib: "1234567890123",
    address: "",
    email: "",
    whatsapp: "0812-3456-7890",
    hours: "",
    deliveryRetentionDays: "30",
    effectiveDate: "",
  };

  it("menormalkan WhatsApp 08… menjadi 628… dan angka hari", () => {
    const r = businessFormSchema.parse(form);
    expect(r.legalName).toBe("CV Contoh");
    expect(r.whatsapp).toBe("6281234567890");
    expect(r.deliveryRetentionDays).toBe(30);
    expect(r.effectiveDate).toBeNull();
  });

  it("menolak NIB, email, dan masa simpan yang salah", () => {
    expect(businessFormSchema.safeParse({ ...form, nib: "123" }).success).toBe(false);
    expect(businessFormSchema.safeParse({ ...form, email: "bukan-email" }).success).toBe(false);
    expect(businessFormSchema.safeParse({ ...form, deliveryRetentionDays: "0" }).success).toBe(false);
  });
});
