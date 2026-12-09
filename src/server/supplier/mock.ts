import type { SupplierCatalogItem } from "@/server/catalog/sync-rules";
import { randomBytes } from "node:crypto";
import type {
  CatalogPage,
  PlacedSupplierOrder,
  SupplierAdapter,
  SupplierBalance,
  SupplierOrderStatus,
} from "./types";

/** Pesanan tiruan (per proses). Development saja. */
const MOCK_ORDERS = new Map<string, { quantity: number }>();
let mockSeq = 9000;

/**
 * Supplier tiruan untuk development, test, dan demo (PRD §13: dev memakai mock supplier).
 * Data deterministik; tidak pernah dipakai di production.
 */
export const MOCK_CATALOG: SupplierCatalogItem[] = [
  {
    externalId: "m-101",
    name: "Netflix Premium 1 Bulan",
    description: "Akun sharing 1 profil, garansi 30 hari.",
    category: "Streaming",
    price: "38000",
    currency: "IDR",
    minQty: 1,
    maxQty: 1,
    available: true,
  },
  {
    externalId: "m-102",
    name: "Spotify Premium 1 Bulan",
    description: "Upgrade akun pribadi via undangan family.",
    category: "Streaming",
    price: "17500",
    currency: "IDR",
    minQty: 1,
    maxQty: 1,
    available: true,
  },
  {
    externalId: "m-103",
    name: "YouTube Premium 1 Bulan",
    description: "Undangan family plan ke email kamu.",
    category: "Streaming",
    price: "15000",
    currency: "IDR",
    minQty: 1,
    maxQty: 1,
    available: true,
  },
  {
    externalId: "m-201",
    name: "Diamond Mobile Legends 86",
    description: "Top up langsung ke ID game.",
    category: "Top Up Game",
    price: "19750",
    currency: "IDR",
    minQty: 1,
    maxQty: 10,
    available: true,
  },
  {
    externalId: "m-202",
    name: "Diamond Free Fire 100",
    description: "Top up langsung ke ID game.",
    category: "Top Up Game",
    price: "14200",
    currency: "IDR",
    minQty: 1,
    maxQty: 10,
    available: true,
  },
  {
    externalId: "m-203",
    name: "Genshin Impact Welkin Moon",
    description: "Blessing of the Welkin Moon via UID.",
    category: "Top Up Game",
    price: "61500",
    currency: "IDR",
    minQty: 1,
    maxQty: 3,
    available: true,
  },
  {
    externalId: "m-301",
    name: "Canva Pro 1 Bulan",
    description: "Undangan ke tim Canva Pro.",
    category: "Software & Produktivitas",
    price: "9500",
    currency: "IDR",
    minQty: 1,
    maxQty: 1,
    available: true,
  },
  {
    externalId: "m-302",
    name: "ChatGPT Plus 1 Bulan",
    description: "Akun sharing, garansi 30 hari.",
    category: "Software & Produktivitas",
    price: "2.80",
    currency: "USD",
    minQty: 1,
    maxQty: 1,
    available: true,
  },
  {
    externalId: "m-401",
    name: "Instagram Followers 1.000",
    description: "Layanan sosial media, proses 1–24 jam.",
    category: "Sosial Media",
    price: "11000",
    currency: "IDR",
    minQty: 1,
    maxQty: 50,
    available: true,
  },
  {
    externalId: "m-501",
    name: "Voucher Google Play Rp50.000",
    description: "Kode voucher regional Indonesia.",
    category: "Voucher",
    price: "50500",
    currency: "IDR",
    minQty: 1,
    maxQty: 5,
    available: false,
  },
];

export class MockSupplierAdapter implements SupplierAdapter {
  readonly code = "mock";
  readonly currency = "IDR";
  readonly name = "Supplier Tiruan (development)";
  readonly baseUrl = "mock://supplier";

  constructor(
    private readonly catalog: SupplierCatalogItem[] = MOCK_CATALOG,
    private readonly pageSize = 4,
  ) {}

  async listCatalog(cursor: string | null): Promise<CatalogPage> {
    const start = cursor ? Number(cursor) : 0;
    const items = this.catalog.slice(start, start + this.pageSize);
    const next = start + this.pageSize;
    return { items, nextCursor: next < this.catalog.length ? String(next) : null };
  }

  async getStock(externalId: string) {
    const item = this.catalog.find((i) => i.externalId === externalId);
    const stock = item?.stock ?? 0;
    return { stock, available: Boolean(item?.available) && stock > 0 };
  }

  async getBalance(): Promise<SupplierBalance> {
    return { amount: "1250000", currency: "IDR" };
  }

  async placeOrder(input: { externalId: string; quantity: number }): Promise<PlacedSupplierOrder> {
    const id = String(++mockSeq);
    MOCK_ORDERS.set(id, { quantity: input.quantity });
    return { externalOrderId: id, charge: null };
  }

  async getOrderStatus(externalOrderId: string): Promise<SupplierOrderStatus> {
    const o = MOCK_ORDERS.get(externalOrderId);
    if (!o) return { state: "processing", rawStatus: "In progress", remains: null, accounts: [], files: [] };
    return {
      state: "completed",
      rawStatus: "Completed",
      remains: 0,
      accounts: Array.from(
        { length: o.quantity },
        (_, i) => `demo${externalOrderId}-${i + 1}@contoh.id:${randomBytes(6).toString("base64url")}`,
      ),
      files: [],
    };
  }
}
