import { connection } from "next/server";
import { handlePaymentWebhook } from "@/server/payment/webhook";

export const maxDuration = 30;

const MAX_BODY_BYTES = 64 * 1024;

/**
 * POST /api/webhooks/payment/{provider} — webhook gateway pembayaran (mis. QRISGate:
 * /api/webhooks/payment/qrisgate). Body dibaca MENTAH karena tanda tangan dihitung dari
 * byte aslinya. Tidak memakai sesi/cookie; keamanan sepenuhnya dari verifikasi HMAC.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/webhooks/payment/[provider]">) {
  await connection();
  const { provider } = await ctx.params;
  if (!/^[a-z0-9-]{2,32}$/.test(provider)) return reply(404, { ok: false, error: "tidak ditemukan" });

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return reply(413, { ok: false, error: "terlalu besar" });
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody) > MAX_BODY_BYTES) return reply(413, { ok: false, error: "terlalu besar" });

  const outcome = await handlePaymentWebhook(provider, rawBody, request.headers);
  return reply(outcome.status, outcome.body);
}

function reply(status: number, body: unknown) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
