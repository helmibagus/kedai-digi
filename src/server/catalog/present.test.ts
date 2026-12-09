import { describe, expect, it } from "vitest";
import { mentionsWarranty, presentCategory, presentName, presentProduct, stockLabel } from "./present";
import { plainSummary, sanitizeDescription } from "./rich-text";

describe("presentName", () => {
  it("removes emoji and fancy Unicode, and splits attributes into tags", () => {
    expect(
      presentName(
        "⭐️✅ 𝗧𝗘𝗟𝗘𝗚𝗥𝗔𝗠 USA +1 | CLEAN WORKING ACCOUNTS | ONE OWNER | 𝗧𝗗𝗔𝗧𝗔 + 𝗦𝗘𝗦𝗦𝗜𝗢𝗡+𝗝𝗦𝗢𝗡 | LONG AGING 𝗨-𝗦-𝗔",
      ),
    ).toEqual({
      title: "Telegram USA +1",
      tags: ["Clean Working Accounts", "One Owner", "TDATA + Session+JSON", "Long Aging U-S-A"],
    });
  });

  it("keeps a plain name as the title", () => {
    expect(presentName("Netflix Premium 1 Bulan")).toEqual({ title: "Netflix Premium 1 Bulan", tags: [] });
  });

  it("splits long multi-sentence names", () => {
    const r = presentName(
      "Ready-made Outlook. Designed for long-term use. IMAP mail support. Graph API interface. OAuth2 and SMTP support.",
    );
    expect(r.title).toBe("Ready-made Outlook");
    expect(r.tags).toContain("Designed for long-term use");
    expect(r.tags.length).toBeLessThanOrEqual(6);
  });

  it("handles emoji-wrapped titles and em dashes", () => {
    expect(presentName("🎯 Instagram accounts with 2FA — fully equipped auto-registrations! 🎯")).toEqual({
      title: "Instagram accounts with 2FA",
      tags: ["fully equipped auto-registrations!"],
    });
  });

  it("never returns an empty title", () => {
    expect(presentName("🔥🔥🔥").title.length).toBeGreaterThan(0);
  });

  it("shortens very long titles on a word boundary", () => {
    const r = presentName("a ".repeat(100) + "end");
    expect(r.title.length).toBeLessThanOrEqual(80);
    expect(r.title.endsWith("…")).toBe(true);
  });
});

describe("presentCategory / stockLabel", () => {
  it("drops supplier group prefixes", () => {
    expect(presentCategory("Accounts-Instagram")).toBe("Instagram");
    expect(presentCategory("Email-Outlook")).toBe("Outlook");
    expect(presentCategory("Dating Accounts-Loveplanet")).toBe("Loveplanet");
    expect(presentCategory("Top Up Game")).toBe("Top Up Game");
    expect(presentCategory("Proxy Services-Residential Proxies")).toBe("Residential Proxies");
    expect(presentCategory("Ad & Marketing Accounts-TikTok Ads")).toBe("TikTok Ads");
    expect(presentCategory("Accounts-Others")).toBe("Accounts lainnya");
    expect(presentCategory("Email-Mail.Ru")).toBe("Mail.Ru");
  });

  it("labels stock levels", () => {
    expect(stockLabel(0)).toEqual({ text: "Stok habis", tone: "out" });
    expect(stockLabel(14)).toEqual({ text: "Sisa 14", tone: "low" });
    expect(stockLabel(248)).toEqual({ text: "Stok 248", tone: "ok" });
    expect(stockLabel(4995)).toEqual({ text: "Stok 999+", tone: "ok" });
    expect(stockLabel(null).tone).toBe("unknown");
  });
});

describe("sanitizeDescription", () => {
  it("keeps structure but drops styles, links, and dangerous content", () => {
    const html = sanitizeDescription(
      `<h3><span style="color:#000"><strong>IG Accounts</strong></span></h3>
       <p>Email (<a href="https://outlook.com" target="_blank">Outlook.com</a>)</p>
       <script>alert(1)</script><img src=x onerror=alert(1)>
       <p onclick="x()">Fresh&nbsp;account</p><ul><li>2FA</li></ul>`,
    );
    expect(html).toContain("<h3><strong>IG Accounts</strong></h3>");
    expect(html).toContain("<p>Email (Outlook.com)</p>");
    expect(html).toContain("<li>2FA</li>");
    expect(html).toContain("<p>Fresh account</p>");
    expect(html).not.toMatch(/script|alert|onerror|onclick|href|style|<img|<a /);
  });

  it("downgrades big headings and turns plain text into paragraphs", () => {
    expect(sanitizeDescription('<h2 style="font-size:20px">Judul</h2>')).toBe("<h3>Judul</h3>");
    expect(sanitizeDescription("Baris 1\nBaris 2\n\nParagraf 2 & lainnya")).toBe(
      "<p>Baris 1<br />Baris 2</p><p>Paragraf 2 &amp; lainnya</p>",
    );
    expect(sanitizeDescription(null)).toBe("");
  });

  it("removes seller contacts and outside links", () => {
    const html = sanitizeDescription(
      "<p>Support: @seller_bot or t.me/seller, mail help@seller.com, see https://seller.example/x and www.x.io</p><p>Format login:password@2fa ok</p>",
    );
    expect(html).not.toMatch(/seller|t\.me|https|www\.|help@/);
    expect(html).toContain("Format login:password@2fa ok");
    expect(sanitizeDescription("<p>Fresh account</p><p>Support: @seller</p>")).toBe("<p>Fresh account</p>");
  });

  it("produces a plain summary for meta tags", () => {
    expect(plainSummary("<p>✅ All inclusive:<br>2FA, API</p><p>Fast&nbsp;delivery</p>", 40)).toBe(
      "All inclusive: 2FA, API Fast delivery",
    );
  });
});

describe("kebijakan tanpa garansi", () => {
  it("recognises warranty/replacement/refund claims but not ordinary text", () => {
    for (const t of [
      "Warranty 24h",
      "48 hours guarantee",
      "Garansi 30 hari",
      "Free replacement",
      "Refundable",
      "ganti baru bila mati",
    ])
      expect(mentionsWarranty(t), t).toBe(true);
    for (const t of ["Password bisa diganti", "Recovery email included", "Fresh account"])
      expect(mentionsWarranty(t), t).toBe(false);
  });

  it("drops warranty tags and bracketed notes from names", () => {
    expect(presentName("Gmail Fresh (Warranty 24h) | Phone Verified | 7 Days Replacement")).toEqual({
      title: "Gmail Fresh",
      tags: ["Phone Verified"],
    });
    expect(presentProduct({ name: "X", highlights: ["Garansi 7 hari", "Login via email"] }).tags).toEqual([
      "Login via email",
    ]);
  });

  it("removes warranty lines from descriptions", () => {
    const html = sanitizeDescription(
      "<p>Akun siap pakai.<br>Warranty: 3 days, replacement only.</p><ul><li>Login via cookies</li><li>Free replacement 24h</li></ul><p>Refund if invalid.</p>",
    );
    expect(html).toBe("<p>Akun siap pakai.</p><ul><li>Login via cookies</li></ul>");
    expect(sanitizeDescription("<ul><li>Garansi 30 hari</li></ul>")).toBe("");
  });
});

describe("judul dari supplier yang ramai", () => {
  it("membuang bintang dekoratif dan merapikan huruf kapital", () => {
    expect(presentName("★★★ Gmail Autoreg. Registered 5+ days ago. Comes with login:password").title).toBe(
      "Gmail Autoreg",
    );
    expect(presentName("TELEGRAM MANUAL REGISTRATION").title).toBe("Telegram Manual Registration");
    expect(presentName("GITHUB accounts. Email included (IMAP access).").title).toBe("Github accounts");
    expect(presentName("TWITCH | 2023 | Includes email").title).toBe("Twitch");
    expect(presentName("Hotmail IMAP Trusted Autoreg").title).toBe("Hotmail IMAP Trusted Autoreg");
  });
});
