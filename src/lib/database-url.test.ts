import { describe, expect, it } from "vitest";
import { migrationDatabaseUrl, runtimeDatabaseUrl } from "./database-url";

describe("database URLs", () => {
  it("prefers explicit DATABASE_URL / DIRECT_URL", () => {
    const e = { DATABASE_URL: "a", DIRECT_URL: "b", POSTGRES_PRISMA_URL: "c", POSTGRES_URL_NON_POOLING: "d" };
    expect(runtimeDatabaseUrl(e)).toBe("a");
    expect(migrationDatabaseUrl(e)).toBe("b");
  });

  it("falls back to Supabase–Vercel integration variables", () => {
    const e = { POSTGRES_PRISMA_URL: "c", POSTGRES_URL: "p", POSTGRES_URL_NON_POOLING: "d" };
    expect(runtimeDatabaseUrl(e)).toBe("c");
    expect(migrationDatabaseUrl(e)).toBe("d");
    expect(runtimeDatabaseUrl({ POSTGRES_URL: "p" })).toBe("p");
  });

  it("ignores empty strings", () => {
    expect(runtimeDatabaseUrl({ DATABASE_URL: "", POSTGRES_URL: "p" })).toBe("p");
    expect(migrationDatabaseUrl({})).toBeUndefined();
  });
});
