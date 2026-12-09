import { connection } from "next/server";
import { exportPersonalData } from "@/server/account/privacy";
import { hit } from "@/server/auth/rate-limit";
import { getCurrentUser } from "@/server/auth/session";

/** GET /dashboard/security/ekspor — unduh data pribadi (JSON), hak subjek data UU PDP. */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Tidak diizinkan", { status: 401 });
  if (!(await hit(`export:${user.id}`, { limit: 5, windowSec: 3600 })).ok) {
    return new Response("Terlalu sering. Coba lagi dalam 1 jam.", { status: 429 });
  }
  const data = await exportPersonalData(user.id);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="kedai-digi-data-saya-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
