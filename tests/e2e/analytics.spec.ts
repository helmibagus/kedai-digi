import { expect, test } from "@playwright/test";
import { E2E } from "./support/fixtures";

const product = E2E.products[0];

// gtag tiruan: mencatat event tanpa memuat Google Analytics.
const stubGtag = () => {
  const w = window as unknown as { __ga: unknown[][]; gtag: (...a: unknown[]) => void };
  w.__ga = [];
  w.gtag = (...a: unknown[]) => w.__ga.push(a);
};
const events = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __ga: unknown[][] }).__ga.map((a) => [a[1], a[2]]));

test("event GA4 tidak terkirim tanpa persetujuan cookie", async ({ page }) => {
  await page.addInitScript(stubGtag);
  await page.goto(`/produk/${product.slug}`);
  await page.waitForTimeout(500);
  expect(await events(page)).toEqual([]);
});

test("setelah setuju: view_item_list & view_item terkirim tanpa data pribadi", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "kd_consent", value: "granted", url: baseURL! }]);
  await page.addInitScript(stubGtag);
  await page.goto("/produk");
  await expect.poll(async () => (await events(page)).map((e) => e[0])).toContain("view_item_list");

  await page.goto(`/produk/${product.slug}`);
  await expect.poll(async () => (await events(page)).map((e) => e[0])).toContain("view_item");
  const viewItem = (await events(page)).find((e) => e[0] === "view_item")![1] as {
    currency: string;
    items: Array<{ item_id: string }>;
  };
  expect(viewItem.currency).toBe("IDR");
  expect(viewItem.items[0]!.item_id).toBe(product.slug);
  expect(JSON.stringify(await events(page))).not.toMatch(/@/);
});
