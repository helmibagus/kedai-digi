import { describe, expect, it } from "vitest";
import { describeUserAgent } from "./user-agent";

describe("describeUserAgent", () => {
  it("Chrome di Windows", () => {
    const d = describeUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    );
    expect(d).toMatchObject({ label: "Chrome di Windows", kind: "desktop" });
  });
  it("Safari di iOS (HP)", () => {
    const d = describeUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    expect(d).toMatchObject({ label: "Safari di iOS", kind: "mobile" });
  });
  it("Edge & Samsung Internet & Android", () => {
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36 Edg/120").browser).toBe("Edge");
    const s = describeUserAgent(
      "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 SamsungBrowser/24.0 Chrome/117 Mobile Safari/537.36",
    );
    expect(s).toMatchObject({ browser: "Samsung Internet", os: "Android", kind: "mobile" });
  });
  it("kosong", () => {
    expect(describeUserAgent(null).label).toBe("Perangkat tidak dikenal");
  });
});
