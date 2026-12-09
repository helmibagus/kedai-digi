import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/env", () => ({
  env: () => ({ TURNSTILE_SECRET_KEY: "0x-secret-key-test", HASH_PEPPER: "p" }),
}));
vi.mock("@/server/db", () => ({ db: {} }));

const { verifyTurnstile, isTurnstileEnabled } = await import("./turnstile");

const TOKEN = "token-yang-cukup-panjang";
const reply = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body)));

describe("verifyTurnstile", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "0x-site-key";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  });

  it("passes a valid token for the expected action and sends the secret + IP", async () => {
    const fetchMock = reply({ success: true, action: "register" });
    vi.stubGlobal("fetch", fetchMock);
    expect(await verifyTurnstile(TOKEN, "203.0.113.9", "register")).toBe(true);
    const body = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as URLSearchParams;
    expect(body.get("secret")).toBe("0x-secret-key-test");
    expect(body.get("remoteip")).toBe("203.0.113.9");
  });

  it("rejects missing tokens, failed checks and tokens minted for another form", async () => {
    vi.stubGlobal("fetch", reply({ success: true, action: "login" }));
    expect(await verifyTurnstile(null, null, "register")).toBe(false);
    expect(await verifyTurnstile(TOKEN, null, "register")).toBe(false);
    vi.stubGlobal("fetch", reply({ success: false, "error-codes": ["invalid-input-response"] }));
    expect(await verifyTurnstile(TOKEN, null, "login")).toBe(false);
  });

  it("fails closed when Cloudflare cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network");
      }),
    );
    expect(await verifyTurnstile(TOKEN, null, "forgot")).toBe(false);
  });

  it("is a no-op until both keys are configured", async () => {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    expect(isTurnstileEnabled()).toBe(false);
    expect(await verifyTurnstile(null, null, "register")).toBe(true);
  });
});
