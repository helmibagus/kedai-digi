import { expect, test } from "@playwright/test";
import { E2E } from "./support/fixtures";

const product = E2E.products[0];

test("beranda, katalog, dan halaman produk tampil dengan data terstruktur", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  const homeLd = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(homeLd.join()).toContain('"Organization"');

  await page.goto("/produk");
  await expect(page.getByRole("link", { name: new RegExp(product.name) }).first()).toBeVisible();

  await page.goto(`/produk/${product.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: product.name })).toBeVisible();
  await expect(page.getByText("Tanpa garansi").first()).toBeVisible();
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join();
  expect(ld).toContain('"Product"');
  expect(ld).toContain('"BreadcrumbList"');
});

test("SEO teknis: sitemap, robots, dan noindex halaman privat", async ({ page, request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`/produk/${product.slug}`);
  const robots = await (await request.get("/robots.txt")).text();
  // Di luar production semua path ditutup dari mesin pencari.
  expect(robots).toMatch(/Disallow: \//);

  await page.goto("/login");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("header keamanan terpasang", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBeTruthy();
  expect(h["x-powered-by"]).toBeUndefined();
});

test("halaman privat mengarahkan tamu ke login", async ({ page }) => {
  for (const path of ["/dashboard", "/dashboard/wallet", "/admin", "/admin/wallet"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  }
});

test("API & webhook menolak permintaan tanpa tanda tangan", async ({ request }) => {
  const webhook = await request.post("/api/webhooks/payment/mock", {
    data: { event: "payment.paid", external_order_id: "DEP-000000-AAAAAA", total_amount: 10_000 },
  });
  expect([400, 401, 403]).toContain(webhook.status());
  const cron = await request.get("/api/cron/sync-products");
  expect([401, 403]).toContain(cron.status());
});
