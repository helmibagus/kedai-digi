import { describe, expect, it } from "vitest";
import { migrationDatabaseUrl, pgPoolConfig, runtimeDatabaseUrl } from "./database-url";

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

describe("pgPoolConfig", () => {
  const url =
    "postgres://u:p@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true";

  it("leaves the URL untouched without a CA", () => {
    expect(pgPoolConfig(url, undefined)).toEqual({ connectionString: url });
  });

  it("verifies against the given CA and drops sslmode from the URL", () => {
    const cfg = pgPoolConfig(url, "-----BEGIN CERTIFICATE-----\\nAAA\\n-----END CERTIFICATE-----");
    expect(cfg.ssl).toEqual({
      ca: "-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----",
      rejectUnauthorized: true,
    });
    expect(cfg.connectionString).not.toContain("sslmode");
    expect(cfg.connectionString).toContain("pgbouncer=true");
  });
});
