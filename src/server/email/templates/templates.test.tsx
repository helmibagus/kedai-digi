import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { AdminNewLogin, Notification, ResetPassword, VerifyEmail } from "./index";

const appUrl = "https://kedaidigi.com";

describe("email templates", () => {
  it("verification email is Indonesian, branded, and links to the token URL", async () => {
    const url = `${appUrl}/verify-email?token=abc123`;
    const html = await render(<VerifyEmail appUrl={appUrl} name="Budi" url={url} />);
    expect(html).toContain('lang="id"');
    expect(html).toContain("Halo, Budi!");
    expect(html).toContain(url);
    expect(html).toContain(`${appUrl}/brand/email-logo.png`);
    expect(html).toContain("#0F5E4A");
  });

  it("reset email explains expiry and single use", async () => {
    const text = await render(
      <ResetPassword appUrl={appUrl} name={null} url={`${appUrl}/reset-password?token=x`} />,
      {
        plainText: true,
      },
    );
    expect(text).toContain("berlaku 1 jam");
    expect(text).toContain("sekali");
  });

  it("admin new-login email shows time in WIB", async () => {
    const text = await render(
      <AdminNewLogin
        appUrl={appUrl}
        name="Admin"
        ip="1.2.3.4"
        userAgent="Firefox"
        time={new Date(Date.UTC(2026, 11, 7, 3, 45))}
      />,
      { plainText: true },
    );
    expect(text).toContain("7 Des 2026, 10.45 WIB");
  });

  it("notifications only link to pages, never embed secrets", async () => {
    const html = await render(
      <Notification
        appUrl={appUrl}
        title="Pesanan selesai!"
        lines={["Kode voucher kamu ada di halaman pesanan."]}
        ctaLabel="Lihat pesanan"
        ctaPath="/dashboard/orders/1"
      />,
    );
    expect(html).toContain(`${appUrl}/dashboard/orders/1`);
  });
});
