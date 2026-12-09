import { describe, expect, it } from "vitest";
import { brandFor, foregroundFor } from "./brands";

describe("brandFor", () => {
  it("uses the brand part of supplier categories", () => {
    expect(brandFor("Accounts-Instagram", "Instagram accounts with Gmail")?.key).toBe("instagram");
    expect(brandFor("Email-Gmail")?.key).toBe("gmail");
    expect(brandFor("Accounts-Twitter/X")?.name).toBe("X (Twitter)");
    expect(brandFor("Ad & Marketing Accounts-TikTok Ads")?.key).toBe("tiktok");
    expect(brandFor("Ad & Marketing Accounts-Facebook Ads BM")?.key).toBe("facebook");
    expect(brandFor("Ad & Marketing Accounts-Google Ads")?.key).toBe("googleads");
    expect(brandFor("Accounts-Apple ID")?.name).toBe("Apple ID");
    expect(brandFor("Accounts-VKontakte")?.key).toBe("vk");
    expect(brandFor("Gift Cards & Vouchers-iTunes")?.key).toBe("itunes");
    expect(brandFor("Email-Mail.Ru")?.key).toBe("maildotru");
  });

  it("does not guess a brand from the title when the category names an unsupported brand", () => {
    expect(brandFor("Email-Outlook", "Outlook with Gmail recovery")).toBeNull();
    expect(brandFor("Accounts-LinkedIn", "LinkedIn + Facebook")).toBeNull();
  });

  it("falls back to the title for generic categories", () => {
    expect(brandFor("Accounts-Others", "Old Reddit account")?.key).toBe("reddit");
    expect(brandFor(null, "Netflix Premium 1 Bulan")?.key).toBe("netflix");
    expect(brandFor("Top Up Game", "Diamond Mobile Legends")).toBeNull();
  });

  it("avoids false positives", () => {
    expect(brandFor(null, "Xbox Game Pass")).toBeNull();
    expect(brandFor(null, "Akun email biasa")).toBeNull();
  });
});

describe("foregroundFor", () => {
  it("uses white on dark/saturated brand colours and ink on light ones", () => {
    expect(foregroundFor("000000")).toBe("#FFFFFF");
    expect(foregroundFor("0866FF")).toBe("#FFFFFF");
    expect(foregroundFor("FFFC00")).toBe("#1B2420");
    expect(foregroundFor("FFFFFF")).toBe("#1B2420");
  });
});
