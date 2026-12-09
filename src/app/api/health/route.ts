import { connection } from "next/server";
import { pingDatabase } from "@/server/ops/health";
import { getLogger } from "@/server/observability/logger";

/**
 * GET /api/health — untuk uptime monitoring (PRD 13). Tidak membocorkan detail error.
 * Respons mengikuti konvensi API: { data } atau { error: { code, message } }.
 */
export async function GET() {
  await connection();
  const started = Date.now();
  try {
    await pingDatabase();
    return Response.json(
      { data: { status: "ok", database: "ok", latencyMs: Date.now() - started } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    getLogger({ module: "health" }).error({ error: (error as Error).message }, "health check gagal");
    return Response.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: "Database tidak dapat dihubungi" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
