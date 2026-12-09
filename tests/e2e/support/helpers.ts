import { expect, type Page } from "@playwright/test";
import { TOTP, Secret } from "otpauth";
import { E2E } from "./fixtures";

type UserKey = keyof typeof E2E.users;

let lastCode = "";
/** Kode TOTP yang belum pernah dipakai (server menolak replay dalam jendela 30 detik yang sama). */
export async function freshTotp(): Promise<string> {
  const totp = new TOTP({ secret: Secret.fromBase32(E2E.totpSecret), digits: 6, period: 30 });
  for (;;) {
    const code = totp.generate();
    if (code !== lastCode) {
      lastCode = code;
      return code;
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
}

export async function login(page: Page, key: UserKey) {
  const u = E2E.users[key];
  await page.goto("/login");
  await page.fill("#email", u.email);
  await page.fill("#password", u.password);
  await page.click("button[type=submit]");
  if (key === "admin") {
    await page.locator("#code").waitFor();
    await page.fill("#code", await freshTotp());
    await page.click("button[type=submit]");
  }
  await page.waitForURL(key === "admin" || key === "support" ? /\/admin/ : /\/dashboard/);
}

/** "Rp20.000" → 20000 */
export function rupiah(text: string): number {
  return Number(text.replace(/[^\d]/g, ""));
}

export async function walletBalance(page: Page): Promise<number> {
  await page.goto("/dashboard/wallet");
  const el = page.getByTestId("wallet-balance");
  await expect(el).toBeVisible();
  return rupiah(await el.innerText());
}
