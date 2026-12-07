import { describe, expect, it } from "vitest";
import {
  accessFor,
  can,
  canDecideApproval,
  isStaff,
  PERMISSIONS,
  requiresReauth,
  requiresTwoFactor,
  ROLES,
  sessionMaxAgeSeconds,
} from "./permissions";

describe("permission matrix (PRD 6.4)", () => {
  it("customers have no admin permissions", () => {
    for (const p of PERMISSIONS) expect(can("CUSTOMER", p)).toBe(false);
  });

  it("everyone on staff can view orders and customers", () => {
    for (const role of ["SUPPORT", "FINANCE", "ADMIN", "SUPER_ADMIN"] as const) {
      expect(can(role, "orders.view")).toBe(true);
      expect(can(role, "customers.view")).toBe(true);
    }
  });

  it("SUPPORT cannot adjust wallet balances (PRD 27 skenario 8)", () => {
    expect(can("SUPPORT", "wallet.adjust.request")).toBe(false);
    expect(can("SUPPORT", "wallet.adjust.approve")).toBe(false);
  });

  it("wallet adjustment is maker-checker: FINANCE/ADMIN request, only SUPER_ADMIN approves", () => {
    expect(accessFor("FINANCE", "wallet.adjust.request")).toBe("request");
    expect(accessFor("ADMIN", "wallet.adjust.request")).toBe("request");
    expect(accessFor("SUPER_ADMIN", "wallet.adjust.approve")).toBe("approve");
    expect(can("ADMIN", "wallet.adjust.approve")).toBe(false);
    expect(can("FINANCE", "wallet.adjust.approve")).toBe(false);
  });

  it("manual refunds: SUPPORT may only request; FINANCE/ADMIN/SUPER_ADMIN process", () => {
    expect(accessFor("SUPPORT", "refund.request")).toBe("request");
    expect(can("SUPPORT", "refund.process")).toBe(false);
    for (const role of ["FINANCE", "ADMIN", "SUPER_ADMIN"] as const)
      expect(can(role, "refund.process")).toBe(true);
  });

  it("only SUPER_ADMIN can reveal delivery data, with a written reason", () => {
    expect(accessFor("SUPER_ADMIN", "delivery.reveal")).toBe("reason");
    for (const role of ["SUPPORT", "FINANCE", "ADMIN"] as const)
      expect(can(role, "delivery.reveal")).toBe(false);
  });

  it("deposit review: FINANCE & SUPER_ADMIN, not ADMIN", () => {
    expect(can("FINANCE", "deposits.review")).toBe(true);
    expect(can("SUPER_ADMIN", "deposits.review")).toBe(true);
    expect(can("ADMIN", "deposits.review")).toBe(false);
  });

  it("finance reports are hidden from SUPPORT", () => {
    expect(can("SUPPORT", "reports.finance.view")).toBe(false);
    expect(can("FINANCE", "reports.finance.view")).toBe(true);
  });

  it("payment config & admin management are SUPER_ADMIN only", () => {
    for (const role of ROLES) {
      expect(can(role, "payments.configure")).toBe(role === "SUPER_ADMIN");
      expect(can(role, "admins.manage")).toBe(role === "SUPER_ADMIN");
    }
  });

  it("catalog & pricing are ADMIN/SUPER_ADMIN only", () => {
    for (const role of ROLES) {
      const expected = role === "ADMIN" || role === "SUPER_ADMIN";
      expect(can(role, "catalog.manage")).toBe(expected);
      expect(can(role, "pricing.manage")).toBe(expected);
    }
  });
});

describe("maker-checker", () => {
  it("blocks self-approval even for SUPER_ADMIN", () => {
    expect(
      canDecideApproval({
        deciderId: "u1",
        deciderRole: "SUPER_ADMIN",
        requesterId: "u1",
        approvalPermission: "wallet.adjust.approve",
      }),
    ).toEqual({ ok: false, reason: "SELF_APPROVAL" });
  });

  it("blocks deciders without the approval permission", () => {
    expect(
      canDecideApproval({
        deciderId: "u2",
        deciderRole: "ADMIN",
        requesterId: "u1",
        approvalPermission: "wallet.adjust.approve",
      }),
    ).toEqual({ ok: false, reason: "FORBIDDEN" });
  });

  it("allows a different SUPER_ADMIN to approve", () => {
    expect(
      canDecideApproval({
        deciderId: "u2",
        deciderRole: "SUPER_ADMIN",
        requesterId: "u1",
        approvalPermission: "wallet.adjust.approve",
      }),
    ).toEqual({ ok: true });
  });
});

describe("role policies", () => {
  it("2FA is mandatory for ADMIN and SUPER_ADMIN only", () => {
    expect(requiresTwoFactor("ADMIN")).toBe(true);
    expect(requiresTwoFactor("SUPER_ADMIN")).toBe(true);
    expect(requiresTwoFactor("SUPPORT")).toBe(false);
    expect(requiresTwoFactor("CUSTOMER")).toBe(false);
  });

  it("staff sessions are shorter than customer sessions", () => {
    expect(isStaff("CUSTOMER")).toBe(false);
    expect(sessionMaxAgeSeconds("ADMIN")).toBeLessThan(sessionMaxAgeSeconds("CUSTOMER"));
    expect(sessionMaxAgeSeconds("SUPPORT")).toBe(12 * 60 * 60);
  });

  it("sensitive actions require re-authentication", () => {
    expect(requiresReauth("wallet.adjust.approve")).toBe(true);
    expect(requiresReauth("refund.process")).toBe(true);
    expect(requiresReauth("payments.configure")).toBe(true);
    expect(requiresReauth("delivery.reveal")).toBe(true);
    expect(requiresReauth("orders.view")).toBe(false);
  });
});
