import { describe, expect, it } from "vitest";
import { HStockPlusAdapter, mapProduct, normalizeOrderState, type ApiLogEntry } from "./hstockplus";
import { SupplierError } from "./types";

type Call = { body: URLSearchParams };

function fakeApi(responses: Array<{ status?: number; body: unknown } | Error>) {
  const calls: Call[] = [];
  const logs: ApiLogEntry[] = [];
  let clock = 0;
  const sleeps: number[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    calls.push({ body: init.body as URLSearchParams });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    const text = typeof next.body === "string" ? next.body : JSON.stringify(next.body);
    return new Response(text, { status: next.status ?? 200 });
  }) as unknown as typeof fetch;
  const adapter = new HStockPlusAdapter({
    apiKey: "rahasia-key",
    fetchImpl,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    onApiLog: (e) => {
      logs.push(e);
    },
  });
  return { adapter, calls, logs, sleeps };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: "507f1f77bcf86cd799439011",
  service: 12,
  name: "Netflix Premium 1 Month",
  type: "Default",
  category: "Streaming",
  rate: "2.80",
  min: 1,
  max: 10,
  stock: 5,
  entityType: "product",
  autoDelivery: true,
  description: "Shared profile",
  ...over,
});

describe("mapProduct", () => {
  it("maps a product row to a catalog item in USD", () => {
    expect(mapProduct(row())).toEqual({
      externalId: "12",
      name: "Netflix Premium 1 Month",
      description: "Shared profile",
      category: "Streaming",
      price: "2.80",
      currency: "USD",
      minQty: 1,
      maxQty: 10,
      stock: 5,
      available: true,
      deliveryType: "CREDENTIAL",
      warrantyHours: null,
      instant: true,
    });
    expect(mapProduct(row({ warrantyHours: 48 }))?.warrantyHours).toBe(48);
  });

  it("marks out-of-stock and manual-delivery products unavailable", () => {
    expect(mapProduct(row({ stock: 0 }))?.available).toBe(false);
    expect(mapProduct(row({ autoDelivery: false }))?.available).toBe(false);
  });

  it("rejects SMM rows and malformed prices", () => {
    expect(mapProduct(row({ entityType: "smm" }))).toBeNull();
    expect(mapProduct(row({ rate: "-1" }))).toBeNull();
    expect(mapProduct(row({ rate: "1e3" }))).toBeNull();
    expect(mapProduct({ name: "x" })).toBeNull();
  });
});

describe("HStockPlusAdapter", () => {
  it("pages through products and sends the key only in the request body", async () => {
    const { adapter, calls, logs } = fakeApi([
      { body: { products: [row(), row({ service: 13, entityType: "smm" })], page: 1, total_pages: 2 } },
      { body: { products: [row({ service: 14 })], page: 2, total_pages: 2 } },
    ]);
    const first = await adapter.listCatalog(null);
    expect(first.items.map((i) => i.externalId)).toEqual(["12"]);
    expect(first.nextCursor).toBe("2");
    const second = await adapter.listCatalog(first.nextCursor);
    expect(second.nextCursor).toBeNull();

    expect(calls[0]!.body.get("action")).toBe("products");
    expect(calls[0]!.body.get("key")).toBe("rahasia-key");
    expect(calls[1]!.body.get("page")).toBe("2");
    // Log tidak pernah berisi API key dan tidak menyimpan seluruh katalog.
    expect(JSON.stringify(logs)).not.toContain("rahasia-key");
    expect(logs[0]!.responseSummary).toEqual({ page: 1, total_pages: 2, count: 2 });
  });

  it("waits between requests to respect the rate limit", async () => {
    const { adapter, sleeps } = fakeApi([
      { body: { products: [], page: 1, total_pages: 1 } },
      { body: { products: [], page: 1, total_pages: 1 } },
    ]);
    await adapter.listCatalog(null);
    await adapter.listCatalog(null);
    expect(sleeps).toEqual([1_100]);
  });

  it("retries after a rate-limit response using retry_after_ms", async () => {
    const { adapter, sleeps, logs } = fakeApi([
      { body: { error: "Rate limit exceeded", retry_after_ms: 2_000 } },
      { body: { products: [row()], page: 1, total_pages: 1 } },
    ]);
    const page = await adapter.listCatalog(null);
    expect(page.items).toHaveLength(1);
    expect(sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(2_000);
    expect(logs.map((l) => l.error)).toEqual(["Rate limit exceeded", null]);
  });

  it("retries network errors and 5xx, then gives up", async () => {
    const { adapter, calls } = fakeApi([
      new TypeError("fetch failed"),
      { status: 502, body: "<html>bad gateway</html>" },
      { status: 503, body: "down" },
    ]);
    await expect(adapter.listCatalog(null)).rejects.toBeInstanceOf(SupplierError);
    expect(calls).toHaveLength(3);
  });

  it("does not retry an invalid API key", async () => {
    const { adapter, calls } = fakeApi([{ body: { error: "Invalid API key" } }]);
    await expect(adapter.getBalance()).rejects.toMatchObject({
      message: "Invalid API key",
      options: { retryable: false, code: "AUTH" },
    });
    expect(calls).toHaveLength(1);
  });

  it("reads the balance", async () => {
    const { adapter } = fakeApi([{ body: { balance: "12.3456", currency: "USD" } }]);
    await expect(adapter.getBalance()).resolves.toEqual({ amount: "12.3456", currency: "USD" });
  });

  it("reads live stock from inventory without logging successful checks", async () => {
    const { adapter, calls, logs } = fakeApi([
      { body: { service: 12, stock: 7, available: true, autoDelivery: true, rate: "2.80" } },
      { body: { service: 12, stock: 0, available: false, autoDelivery: true } },
      { body: { error: "Service not found" } },
    ]);
    await expect(adapter.getStock("12")).resolves.toEqual({ stock: 7, available: true });
    expect(calls[0]!.body.get("action")).toBe("inventory");
    expect(calls[0]!.body.get("service")).toBe("12");
    await expect(adapter.getStock("12")).resolves.toEqual({ stock: 0, available: false });
    await expect(adapter.getStock("12")).rejects.toThrow("Service not found");
    // Hanya kegagalan yang dicatat.
    expect(logs.map((l) => l.error)).toEqual(["Service not found"]);
    await expect(adapter.getStock("12; drop")).rejects.toThrow(/tidak valid/);
  });
});

describe("HStockPlusAdapter orders", () => {
  it("places an order once and returns the supplier order id", async () => {
    const { adapter, calls } = fakeApi([
      { body: { order: 23501, entityType: "product", charge: "22.5000" } },
    ]);
    await expect(adapter.placeOrder({ externalId: "110469", quantity: 2 })).resolves.toEqual({
      externalOrderId: "23501",
      charge: "22.5000",
    });
    expect(calls[0]!.body.get("action")).toBe("add");
    expect(calls[0]!.body.get("quantity")).toBe("2");
  });

  it("never retries add: a timeout or 5xx is UNKNOWN_OUTCOME, an API error is a definite failure", async () => {
    const t = fakeApi([Object.assign(new Error("t"), { name: "TimeoutError" }), { body: { order: 1 } }]);
    await expect(t.adapter.placeOrder({ externalId: "1", quantity: 1 })).rejects.toMatchObject({
      options: { code: "UNKNOWN_OUTCOME" },
    });
    expect(t.calls).toHaveLength(1);

    const s = fakeApi([{ status: 502, body: "bad gateway" }]);
    await expect(s.adapter.placeOrder({ externalId: "1", quantity: 1 })).rejects.toMatchObject({
      options: { code: "UNKNOWN_OUTCOME" },
    });

    const e = fakeApi([{ body: { error: "Insufficient balance" } }]);
    const err = await e.adapter.placeOrder({ externalId: "1", quantity: 1 }).catch((x: unknown) => x);
    expect(err).toBeInstanceOf(SupplierError);
    expect((err as SupplierError).options.code).toBe("API_ERROR");
  });

  it("maps order status and keeps delivered accounts out of the API log", async () => {
    const { adapter, logs } = fakeApi([
      {
        body: {
          status: "Partial",
          charge: "1.0",
          remains: 1,
          currency: "USD",
          accounts: ["user1:SANGAT-RAHASIA"],
          files: [{ id: "f1", name: "data.zip", size: 2048 }],
        },
      },
    ]);
    const s = await adapter.getOrderStatus("23501");
    expect(s).toMatchObject({ state: "partial", remains: 1, accounts: ["user1:SANGAT-RAHASIA"] });
    expect(s.files).toEqual([{ id: "f1", name: "data.zip", size: 2048 }]);
    expect(JSON.stringify(logs)).not.toContain("SANGAT-RAHASIA");
    expect(logs[0]!.responseSummary).toMatchObject({ accounts: 1, files: 1 });
  });
});

describe("normalizeOrderState", () => {
  it("maps documented statuses", () => {
    expect(normalizeOrderState("Pending")).toBe("pending");
    expect(normalizeOrderState("In progress")).toBe("processing");
    expect(normalizeOrderState("Completed")).toBe("completed");
    expect(normalizeOrderState("Partial")).toBe("partial");
    expect(normalizeOrderState("Canceled")).toBe("canceled");
    expect(normalizeOrderState("Something new")).toBe("processing");
  });
});
