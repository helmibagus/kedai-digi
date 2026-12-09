import { describe, expect, it } from "vitest";
import { resolveAppUrl } from "./env";

describe("resolveAppUrl", () => {
  it("prefers explicit APP_URL", () => {
    expect(resolveAppUrl({ APP_URL: "https://kedaidigi.com", VERCEL_URL: "x.vercel.app" })).toBe(
      "https://kedaidigi.com",
    );
  });

  it("uses the production URL on Vercel production", () => {
    expect(
      resolveAppUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "kedai-digi.vercel.app" }),
    ).toBe("https://kedai-digi.vercel.app");
  });

  it("uses the branch URL on previews", () => {
    expect(
      resolveAppUrl({
        VERCEL_ENV: "preview",
        VERCEL_BRANCH_URL: "kedai-digi-git-x.vercel.app",
        VERCEL_URL: "y",
      }),
    ).toBe("https://kedai-digi-git-x.vercel.app");
  });

  it("returns undefined locally so the schema default applies", () => {
    expect(resolveAppUrl({})).toBeUndefined();
  });
});
