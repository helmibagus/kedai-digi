import { expect, test } from "@playwright/test";
import { E2E } from "./support/fixtures";
import { login, walletBalance } from "./support/helpers";

test.describe.configure({ mode: "serial" });

const [gmail, snapchat] = E2E.products;

test("registrasi: akun baru diminta verifikasi email", async ({ page }) => {
  await page.goto("/register");
  await page.fill("#name", "Pendaftar Baru");
  await page.fill("#email", `baru-${Date.now()}@kedaidigi.test`);
  await page.fill("#password", "PendaftarKuat-123");
  await page.fill("#confirmPassword", "PendaftarKuat-123");
  await page.check("input[name=acceptTerms]");
  await page.click("button[type=submit]");
  await expect(page.getByText(/cek (inbox|email)/i).first()).toBeVisible();
});

test("login gagal menampilkan pesan generik", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", E2E.users.buyer.email);
  await page.fill("#password", "password-salah-sekali");
  await page.click("button[type=submit]");
  await expect(page.getByText("Email atau password salah")).toBeVisible();
});

test("deposit QRIS → saldo masuk sekali, lalu checkout dan buka data pesanan", async ({ page }) => {
  await login(page, "buyer");
  expect(await walletBalance(page)).toBe(0);

  await page.goto("/dashboard/deposit");
  await page.fill("#custom", "50000");
  await page.click("button:has-text('dengan QRIS')");
  await page.waitForURL(/\/dashboard\/deposit\/[0-9a-f-]{36}$/);
  const toPay = await page.getByTestId("amount-to-pay").innerText();
  expect(toPay.replace(/\s/g, "")).toMatch(/^Rp50\.0(0[1-9]|1\d|20)$/);
  await page.click("button:has-text('Simulasikan pembayaran')");
  await expect(page.getByText("Deposit berhasil")).toBeVisible();
  const funded = await walletBalance(page);
  expect(funded).toBeGreaterThan(50_000);
  expect(funded).toBeLessThanOrEqual(50_020);

  // Checkout wajib menyetujui "tanpa garansi".
  await page.goto(`/produk/${gmail.slug}`);
  await page.click("button:has-text('Beli sekarang')");
  await page.waitForURL(/\/checkout\//);
  await expect(page.getByTestId("checkout-total")).toContainText("20.000");
  await page.click("button:has-text('Bayar Rp')");
  await expect(page).toHaveURL(/\/checkout\//);
  await page.check("input[name=ack]");
  await page.click("button:has-text('Bayar Rp')");
  await page.waitForURL(/\/dashboard\/pesanan\/KD-\d{6}-[A-Z2-9]{6}$/, { timeout: 45_000 });
  await expect(page.getByText("Selesai", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Pw-/)).toHaveCount(0);
  await page.click("button:has-text('Lihat data')");
  await expect(page.getByText(/Pw-\d+-1/).first()).toBeVisible();

  await page.click("a:has-text('Invoice')");
  await expect(page.getByText(/INV-/).first()).toBeVisible();

  expect(await walletBalance(page)).toBe(funded - 20_000);
});

test("supplier menolak → pesanan gagal dan dana kembali ke saldo", async ({ page }) => {
  await login(page, "buyer");
  const before = await walletBalance(page);
  await page.goto(`/checkout/${snapchat.slug}?jumlah=1`);
  await page.check("input[name=ack]");
  await page.click("button:has-text('Bayar Rp')");
  await page.waitForURL(/\/dashboard\/pesanan\/KD-/, { timeout: 45_000 });
  await expect(page.getByText("Gagal, dana dikembalikan").first()).toBeVisible();
  expect(await walletBalance(page)).toBe(before);
});

test("checkout langsung dengan QRIS tanpa isi saldo dulu", async ({ page }) => {
  await login(page, "other");
  expect(await walletBalance(page)).toBe(0);
  await page.goto(`/checkout/${gmail.slug}?jumlah=1`);
  // Saldo kosong → saldo tidak bisa dipilih, QRIS terpilih otomatis.
  await expect(page.locator("input[name=method][value=saldo]")).toBeDisabled();
  await expect(page.locator("input[name=method][value=qris]")).toBeChecked();
  await page.check("input[name=ack]");
  await page.click("button:has-text('Buat kode QRIS')");
  await page.waitForURL(/\/dashboard\/pesanan\/KD-\d{6}-[A-Z2-9]{6}$/);
  const toPay = await page.getByTestId("amount-to-pay").innerText();
  expect(toPay.replace(/\s/g, "")).toMatch(/^Rp20\.0(0[1-9]|1\d|20)$/);
  await page.click("button:has-text('Simulasikan pembayaran')");
  await expect(page.getByText("Selesai", { exact: true }).first()).toBeVisible({ timeout: 45_000 });
  // Hanya kode unik yang tersisa sebagai saldo.
  const left = await walletBalance(page);
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThanOrEqual(20);
});
