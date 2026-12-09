import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAUNCH,
  goNoGo,
  hypercareDay,
  inviteCodeSchema,
  normalizeInviteCode,
  parseLaunchSettings,
  registrationGate,
} from "./launch-rules";

const invite = { mode: "invite" as const, inviteCodeHash: "h", maxCustomers: 2 };

describe("registrationGate", () => {
  it("mode publik selalu boleh", () => {
    expect(
      registrationGate(DEFAULT_LAUNCH, { codeProvided: false, codeMatches: false, customerCount: 999 }),
    ).toEqual({
      ok: true,
    });
  });

  it("mode undangan tanpa kode tersimpan menutup pendaftaran", () => {
    expect(
      registrationGate(
        { ...invite, inviteCodeHash: null },
        { codeProvided: true, codeMatches: true, customerCount: 0 },
      ),
    ).toEqual({ ok: false, reason: "invite_not_configured" });
  });

  it("wajib kode, menolak kode salah", () => {
    expect(
      registrationGate(invite, { codeProvided: false, codeMatches: false, customerCount: 0 }),
    ).toMatchObject({
      reason: "invite_required",
    });
    expect(
      registrationGate(invite, { codeProvided: true, codeMatches: false, customerCount: 0 }),
    ).toMatchObject({
      reason: "invite_invalid",
    });
  });

  it("kuota dicek setelah kode valid", () => {
    expect(registrationGate(invite, { codeProvided: true, codeMatches: true, customerCount: 1 })).toEqual({
      ok: true,
    });
    expect(
      registrationGate(invite, { codeProvided: true, codeMatches: true, customerCount: 2 }),
    ).toMatchObject({
      reason: "quota_full",
    });
    // Kode salah tidak membocorkan status kuota.
    expect(
      registrationGate(invite, { codeProvided: true, codeMatches: false, customerCount: 2 }),
    ).toMatchObject({
      reason: "invite_invalid",
    });
  });
});

describe("kode undangan", () => {
  it("dinormalisasi", () => {
    expect(normalizeInviteCode(" kd beta-01 ")).toBe("KDBETA-01");
    expect(normalizeInviteCode(42)).toBe("");
  });

  it("validasi format", () => {
    expect(inviteCodeSchema.safeParse("kd-beta").success).toBe(true);
    expect(inviteCodeSchema.safeParse("abc").success).toBe(false);
    expect(inviteCodeSchema.safeParse("kode!salah").success).toBe(false);
  });
});

describe("parseLaunchSettings", () => {
  it("nilai rusak jatuh ke bawaan publik", () => {
    expect(parseLaunchSettings({ mode: "rahasia" })).toEqual(DEFAULT_LAUNCH);
    expect(parseLaunchSettings(null)).toEqual(DEFAULT_LAUNCH);
  });
});

describe("hypercare", () => {
  const start = "2026-12-10T00:00:00.000Z";
  it("menghitung hari ke-N", () => {
    expect(hypercareDay(null, new Date())).toBeNull();
    expect(hypercareDay(start, new Date("2026-12-10T05:00:00Z"))).toBe(1);
    expect(hypercareDay(start, new Date("2026-12-23T23:00:00Z"))).toBe(14);
  });

  it("go/no-go", () => {
    const clean = { day: 14, reconcileMismatchDays: 0, unknownOrdersOpen: 0, reviewDepositsOpen: 0 };
    expect(goNoGo(clean)).toEqual({ ready: true, blockers: [] });
    const r = goNoGo({ ...clean, day: 5, reconcileMismatchDays: 1, unknownOrdersOpen: 2 });
    expect(r.ready).toBe(false);
    expect(r.blockers).toHaveLength(3);
  });
});
