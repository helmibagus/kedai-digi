import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING_CONFIG } from "./pricing";

// Tes aturan sinkron memakai markup rata 15% agar angka contoh tetap sederhana;
// perilaku jenjang diuji di pricing.test.ts.
const config = { ...DEFAULT_PRICING_CONFIG, tiers: [{ minCost: 0n, bps: 1500n }] };
import {
  contentHashOf,
  decideSync,
  slugify,
  type ExistingState,
  type SupplierCatalogItem,
} from "./sync-rules";

const item: SupplierCatalogItem = {
  externalId: "101",
  name: "Netflix Premium 1 Bulan",
  description: "Akun sharing",
  category: "Streaming",
  price: "40000",
  currency: "IDR",
  available: true,
};
const ctx = { categoryBlocked: false, categoryRule: null, fxRate: null, config };
const none: ExistingState = { supplierProduct: null, product: null };

function approved(
  overrides: Partial<NonNullable<ExistingState["product"]>> = {},
  costIdr = 40_000n,
): ExistingState {
  return {
    supplierProduct: { contentHash: contentHashOf(item), costIdr },
    product: { status: "APPROVED", sellingPrice: 46_000n, rule: null, ...overrides },
  };
}

describe("new products (PRD 6.8)", () => {
  it("enter as DRAFT, never auto-published", () => {
    const d = decideSync(none, item, ctx);
    expect(d.isNew).toBe(true);
    expect(d.status).toBe("DRAFT");
    expect(d.sellingPrice).toBe(46_000n); // 40.000 + 15%
  });

  it("are REJECTED when the category is blocklisted", () => {
    expect(decideSync(none, item, { ...ctx, categoryBlocked: true }).status).toBe("REJECTED");
  });
});

describe("existing products", () => {
  it("unchanged approved product stays approved with no changes", () => {
    const d = decideSync(approved(), item, ctx);
    expect(d.status).toBe("APPROVED");
    expect(d.changes).toEqual([]);
  });

  it("significant content change sends an approved product back to review", () => {
    const d = decideSync(approved(), { ...item, name: "Netflix Premium 1 Bulan (Private)" }, ctx);
    expect(d.status).toBe("DRAFT");
    expect(d.reviewReason).toContain("berubah");
  });

  it("whitespace-only changes are not significant", () => {
    const d = decideSync(approved(), { ...item, name: "  Netflix   Premium 1 Bulan " }, ctx);
    expect(d.status).toBe("APPROVED");
  });

  it("newly blocklisted category rejects an approved product", () => {
    expect(decideSync(approved(), item, { ...ctx, categoryBlocked: true }).status).toBe("REJECTED");
  });

  it("small price move reprices immediately", () => {
    const d = decideSync(approved(), { ...item, price: "42000" }, ctx);
    expect(d.pendingSellingPrice).toBeNull();
    expect(d.sellingPrice).toBe(48_300n);
    expect(d.status).toBe("APPROVED");
  });

  it("price jump above 10% keeps the old price and waits for review", () => {
    const d = decideSync(approved(), { ...item, price: "45000" }, ctx);
    expect(d.sellingPrice).toBe(46_000n);
    expect(d.pendingSellingPrice).toBe(51_800n);
    expect(d.status).toBe("APPROVED");
  });

  it("keeps holding the price on later syncs once the stored cost already matches", () => {
    // Sinkron kedua setelah lonjakan: modal tersimpan = modal baru, harga tampil masih lama.
    const d = decideSync(approved({}, 46_000n), { ...item, price: "46000" }, ctx);
    expect(d.sellingPrice).toBe(46_000n);
    expect(d.pendingSellingPrice).toBe(52_900n);
  });

  it("held price that falls below the new floor deactivates the product", () => {
    const d = decideSync(approved(), { ...item, price: "60000" }, ctx);
    expect(d.status).toBe("INACTIVE");
  });

  it("custom price below floor deactivates an approved product", () => {
    const d = decideSync(approved({ rule: { mode: "CUSTOM", value: 40_100n } }), item, ctx);
    expect(d.status).toBe("INACTIVE");
  });

  it("draft products just get the new price without review hold", () => {
    const d = decideSync(approved({ status: "DRAFT" }), { ...item, price: "60000" }, ctx);
    expect(d.status).toBe("DRAFT");
    expect(d.pendingSellingPrice).toBeNull();
    expect(d.sellingPrice).toBe(69_000n);
  });
});

describe("slugify", () => {
  it("creates URL-safe Indonesian slugs", () => {
    expect(slugify("Netflix Premium 1 Bulan")).toBe("netflix-premium-1-bulan");
    expect(slugify("Top Up & Voucher — Game")).toBe("top-up-dan-voucher-game");
    expect(slugify("Café Déjà Vu")).toBe("cafe-deja-vu");
    expect(slugify("???")).toBe("produk");
  });
});
