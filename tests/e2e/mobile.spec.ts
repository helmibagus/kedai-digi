import { expect, test } from "@playwright/test";
import { E2E } from "./support/fixtures";

test("mobile: halaman utama tanpa scroll horizontal", async ({ page }) => {
  for (const path of ["/", "/produk", `/produk/${E2E.products[0].slug}`, "/login", "/register", "/faq"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} melebar ${overflow}px`).toBeLessThanOrEqual(1);
  }
});

test("mobile: navigasi utama & pencarian terjangkau", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navigasi utama" });
  await expect(nav.getByRole("link", { name: "Masuk" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Daftar" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Cari produk" }).fill("gmail");
  await page.getByRole("button", { name: "Cari" }).click();
  await expect(page).toHaveURL(/\/produk\?q=gmail/);
  await expect(page.getByRole("link", { name: /Gmail USA E2E/ }).first()).toBeVisible();
});
