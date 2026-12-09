import "server-only";
import { render } from "@react-email/render";
import { createElement, type ComponentType } from "react";
import { Resend } from "resend";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { getLogger } from "@/server/observability/logger";
import { maskEmail } from "@/server/observability/redact";
import { EMAIL_TEMPLATES, type EmailTemplateName, type EmailTemplateProps } from "./templates";

const log = getLogger({ module: "email" });

let resend: Resend | undefined;

/**
 * Kirim email transaksional dan catat di EmailLog (PRD 6.7).
 *
 * Tidak pernah melempar error: kegagalan email tidak boleh membatalkan transaksi.
 * Email gagal berstatus FAILED dan akan dikirim ulang oleh job retry-emails (Phase 4).
 */
export async function sendEmail<T extends EmailTemplateName>(params: {
  to: string;
  template: T;
  props: EmailTemplateProps<T>;
}): Promise<{ ok: boolean; emailLogId?: string }> {
  const { APP_URL, EMAIL_PROVIDER, EMAIL_FROM, EMAIL_REPLY_TO, RESEND_API_KEY, APP_ENV } = env();
  const def = EMAIL_TEMPLATES[params.template];
  const subject = def.subject(params.props as never);

  let emailLogId: string | undefined;
  try {
    const entry = await db.emailLog.create({
      data: { to: params.to, template: params.template, subject, provider: EMAIL_PROVIDER },
      select: { id: true },
    });
    emailLogId = entry.id;

    const element = createElement(def.component as ComponentType<Record<string, unknown>>, {
      ...(params.props as Record<string, unknown>),
      appUrl: APP_URL,
    });
    const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);

    let providerMessageId: string | undefined;
    if (EMAIL_PROVIDER === "resend") {
      // Tanpa API key hanya email yang gagal (status FAILED), aplikasi lain tetap berjalan.
      if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY belum diset");
      resend ??= new Resend(RESEND_API_KEY);
      const res = await resend.emails.send(
        {
          from: EMAIL_FROM,
          to: params.to,
          subject,
          html,
          text,
          replyTo: EMAIL_REPLY_TO,
          tags: [{ name: "template", value: params.template }],
        },
        { idempotencyKey: `email-${emailLogId}` },
      );
      if (res.error) throw new Error(`${res.error.name}: ${res.error.message}`);
      providerMessageId = res.data?.id;
    } else {
      // Mode development: tampilkan versi teks di log server (tidak dipakai di production).
      if (APP_ENV !== "development") throw new Error("Provider email console hanya untuk development");
      console.info(`\n──── EMAIL (dev) → ${params.to}\nSubjek: ${subject}\n\n${text}\n────\n`);
    }

    await db.emailLog.update({
      where: { id: emailLogId },
      data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, providerMessageId },
    });
    return { ok: true, emailLogId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error({ to: maskEmail(params.to), template: params.template, error: message }, "email gagal");
    if (emailLogId) {
      await db.emailLog
        .update({
          where: { id: emailLogId },
          data: { status: "FAILED", attempts: { increment: 1 }, lastError: message.slice(0, 500) },
        })
        .catch(() => undefined);
    }
    return { ok: false, emailLogId };
  }
}
