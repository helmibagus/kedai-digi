import { describe, expect, it } from "vitest";
import { internalLinks, markdownExcerpt, renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("renders basic markdown and strips scripts, handlers and remote images", () => {
    const html = renderMarkdown(
      '# Judul\n\nTeks **tebal** [luar](https://contoh.com) [dalam](/produk/gmail)\n\n<script>alert(1)</script>\n\n<img src="https://evil.test/x.png" onerror="x()">\n\n![logo](/brand/kedai-digi-mark.svg)',
    );
    expect(html).toContain("<h2>Judul</h2>");
    expect(html).toContain("<strong>tebal</strong>");
    expect(html).toContain('<a href="https://contoh.com" rel="noopener nofollow" target="_blank">luar</a>');
    expect(html).toContain('<a href="/produk/gmail">dalam</a>');
    expect(html).not.toMatch(/script|onerror|evil\.test/);
    expect(html).toContain('<img src="/brand/kedai-digi-mark.svg" alt="logo" />');
  });

  it("blocks javascript: links", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("javascript:");
  });
});

describe("helpers", () => {
  it("extracts internal product and category links", () => {
    expect(
      internalLinks(
        "Lihat [Gmail](/produk/gmail-usa) dan [kategori](https://kedaidigi.com/kategori/email?x=1) serta [luar](https://a.com/produk/x)",
      ),
    ).toEqual({ products: ["gmail-usa", "x"], categories: ["email"] });
  });

  it("makes a plain excerpt", () => {
    expect(markdownExcerpt("## Hai\n\nIni **artikel** panjang sekali tentang akun digital.", 30)).toBe(
      "Hai Ini artikel panjang…",
    );
  });
});
