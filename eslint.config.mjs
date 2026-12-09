import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // ── Batas lapisan (lihat docs/arsitektur.md) ──────────────────────────────
  // Frontend (src/app, src/components) tidak boleh menyentuh database langsung:
  // semua query lewat fungsi di src/server. Tipe enum/model Prisma tetap boleh (import type).
  {
    files: ["src/app/**", "src/components/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "@/server/db", message: "Query database lewat fungsi di src/server, bukan dari UI." },
          ],
          patterns: [
            { group: ["@prisma/*"], message: "Prisma hanya dipakai di src/server." },
            {
              group: ["@/generated/prisma/*"],
              allowTypeImports: true,
              message: "Dari UI hanya boleh `import type` dari Prisma; query lewat src/server.",
            },
          ],
        },
      ],
    },
  },
  // Kode bersama (src/shared) harus aman dijalankan di browser.
  {
    files: ["src/shared/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [{ name: "server-only", message: "src/shared harus aman untuk browser." }],
          patterns: [
            {
              group: ["@/server/*", "@/app/*", "@/components/*"],
              message: "src/shared tidak bergantung ke lapisan lain.",
            },
            { group: ["node:*"], message: "src/shared harus aman untuk browser." },
          ],
        },
      ],
    },
  },
  // Backend (src/server) tidak bergantung pada UI.
  {
    files: ["src/server/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@/app/*"], message: "src/server tidak boleh mengimpor halaman/route." }] },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Kode hasil generate Prisma.
    "src/generated/**",
  ]),
]);

export default eslintConfig;
