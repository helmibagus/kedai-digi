import { describe, expect, it } from "vitest";
import type { SupplierOrderStatus } from "@/server/supplier/types";
import { aggregateOrderStatus, decideOutcome, invoiceNumberFor, newOrderNumber, splitAccount } from "./rules";

const st = (p: Partial<SupplierOrderStatus>): SupplierOrderStatus => ({
  state: "processing",
  rawStatus: "x",
  remains: null,
  accounts: [],
  files: [],
  ...p,
});

describe("order numbers", () => {
  it("uses the WIB date and an unambiguous suffix", () => {
    const n = newOrderNumber(new Date("2026-12-07T18:00:00Z")); // 8 Des 01.00 WIB
    expect(n).toMatch(/^KD-261208-[A-HJ-NP-Z2-9]{6}$/);
    expect(invoiceNumberFor(n)).toBe(n.replace("KD-", "INV-"));
  });
});

describe("decideOutcome", () => {
  it("waits while the supplier is working", () => {
    expect(decideOutcome(1, st({ state: "pending" }))).toEqual({ kind: "wait" });
    expect(decideOutcome(1, st({ state: "processing" }))).toEqual({ kind: "wait" });
  });

  it("completes only with data, otherwise asks for a manual check", () => {
    expect(decideOutcome(2, st({ state: "completed", accounts: ["a:b", "c:d"] }))).toEqual({
      kind: "completed",
      delivered: 2,
    });
    expect(decideOutcome(1, st({ state: "completed" })).kind).toBe("unknown");
  });

  it("refunds the remaining units of a partial order", () => {
    expect(decideOutcome(5, st({ state: "partial", remains: 3, accounts: ["a", "b"] }))).toEqual({
      kind: "partial",
      delivered: 2,
      refundUnits: 3,
    });
    // remains tidak dikirim: dihitung dari akun yang diterima.
    expect(decideOutcome(5, st({ state: "partial", accounts: ["a"] }))).toMatchObject({ refundUnits: 4 });
    // remains aneh tidak bisa melebihi jumlah pesanan.
    expect(decideOutcome(2, st({ state: "partial", remains: 9, accounts: ["a"] }))).toMatchObject({
      refundUnits: 2,
    });
  });

  it("fully refunds a canceled order with nothing delivered", () => {
    expect(decideOutcome(3, st({ state: "canceled" }))).toEqual({ kind: "failed", refundUnits: 3 });
    expect(decideOutcome(3, st({ state: "canceled", accounts: ["a"], remains: 2 }))).toEqual({
      kind: "partial",
      delivered: 1,
      refundUnits: 2,
    });
  });
});

describe("aggregateOrderStatus", () => {
  it("combines item statuses", () => {
    expect(aggregateOrderStatus(["COMPLETED"])).toBe("COMPLETED");
    expect(aggregateOrderStatus(["COMPLETED", "PROCESSING"])).toBe("PROCESSING");
    expect(aggregateOrderStatus(["COMPLETED", "UNKNOWN"])).toBe("UNKNOWN");
    expect(aggregateOrderStatus(["FAILED"])).toBe("FAILED");
    expect(aggregateOrderStatus(["COMPLETED", "FAILED"])).toBe("PARTIAL");
    expect(aggregateOrderStatus(["PARTIAL"])).toBe("PARTIAL");
  });
});

describe("splitAccount", () => {
  it("splits common credential formats and leaves odd lines intact", () => {
    expect(splitAccount("user@mail.com:pass123:recovery@mail.com")).toEqual([
      "user@mail.com",
      "pass123",
      "recovery@mail.com",
    ]);
    expect(splitAccount("user|pass")).toEqual(["user", "pass"]);
    expect(splitAccount("just-a-token")).toEqual(["just-a-token"]);
    expect(splitAccount("a::b")).toEqual(["a::b"]);
  });
});
