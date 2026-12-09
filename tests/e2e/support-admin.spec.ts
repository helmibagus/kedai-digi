import { expect, test, type Browser } from "@playwright/test";
import { login } from "./support/helpers";

test.describe.configure({ mode: "serial" });

async function as(browser: Browser, key: Parameters<typeof login>[1]) {
  const page = await (await browser.newContext()).newPage();
  await login(page, key);
  return page;
}

let ticketUrl = "";
let orderUrl = "";

test("tiket: pelanggan membuat, support membalas, catatan internal tidak bocor", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  await buyer.goto("/dashboard/pesanan");
  orderUrl = (await buyer.locator("a[href^='/dashboard/pesanan/KD-']").first().getAttribute("href")) ?? "";
  expect(orderUrl).toMatch(/KD-/);

  await buyer.goto("/dashboard/bantuan/baru");
  await buyer.fill("#subject", "Pertanyaan soal pesanan saya");
  await buyer.check("input[value=ORDER]");
  await buyer.fill("#body", "Halo, saya ingin memastikan pesanan saya sudah lengkap. Terima kasih.");
  await buyer.click("button:has-text('Kirim tiket')");
  await buyer.waitForURL(/\/dashboard\/bantuan\/TCK-/);
  ticketUrl = new URL(buyer.url()).pathname;
  const ticket = ticketUrl.split("/").pop()!;

  const support = await as(browser, "support");
  await support.goto(`/admin/tiket/${ticket}`);
  await support.fill("#staff-body", "Sudah kami cek, pesanan kamu lengkap dan selesai.");
  await support.click("button:has-text('Kirim')");
  await expect(support.getByText("Balasan terkirim")).toBeVisible();
  await support.fill("#staff-body", "Catatan internal: aman.");
  await support.check("input[name=internal]");
  await support.click("button:has-text('Kirim')");
  await expect(support.getByText("Catatan internal disimpan")).toBeVisible();

  await buyer.goto(ticketUrl);
  await expect(buyer.getByText("pesanan kamu lengkap")).toBeVisible();
  await expect(buyer.getByText("Catatan internal: aman.")).toHaveCount(0);
});

test("IDOR: pelanggan lain tidak bisa membuka pesanan atau tiket orang lain", async ({ browser }) => {
  const other = await as(browser, "other");
  for (const path of [orderUrl, `${orderUrl}/invoice`, ticketUrl]) {
    const res = await other.goto(path);
    // Halaman di-stream (PPR) sehingga status bisa 200; isi harus halaman "tidak ditemukan".
    if (res?.status() !== 404) await expect(other.getByText(/tidak ditemukan/i).first()).toBeVisible();
    await expect(other.getByText(/Pw-/)).toHaveCount(0);
    await expect(other.getByText("Pertanyaan soal pesanan saya")).toHaveCount(0);
  }
});

test("permission: SUPPORT tidak bisa membuka halaman saldo/adjustment & pengaturan", async ({ browser }) => {
  const support = await as(browser, "support");
  for (const path of ["/admin/wallet", "/admin/pengaturan", "/admin/laporan"]) {
    await support.goto(path);
    await expect(support.getByRole("button", { name: /Ajukan|Simpan pengaturan/ })).toHaveCount(0);
    await expect(support.getByText(/tidak punya akses|Halaman ini untuk/i).first()).toBeVisible();
  }
});

test("pelanggan tidak bisa masuk area admin", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  await buyer.goto("/admin");
  await expect(buyer).not.toHaveURL(/\/admin$/);
});

test("SUPER_ADMIN: login dengan 2FA dan melihat ringkasan", async ({ browser }) => {
  const admin = await as(browser, "admin");
  await admin.goto("/admin");
  await expect(admin.getByText("Perlu tindakan sekarang").first()).toBeVisible();
  await expect(admin.getByText("Penjualan bersih").first()).toBeVisible();
  await admin.goto("/admin/pesanan?filter=ALL");
  await expect(admin.locator("text=/KD-\\d{6}-/").first()).toBeVisible();
});
