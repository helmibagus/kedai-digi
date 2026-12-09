import "server-only";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";

const log = getLogger({ module: "jobs" });

/**
 * Jalankan pekerjaan terjadwal dengan pencatatan JobRun (PRD 7: cron + JobRun logging).
 * Kegagalan dicatat & dikembalikan sebagai { error } tanpa menggagalkan pekerjaan lain.
 */
export async function runJob<T extends object>(
  job: string,
  fn: () => Promise<T & { itemCount?: number }>,
  opts: { requestId?: string } = {},
): Promise<T | { error: string }> {
  const run = await db.jobRun
    .create({ data: { job, requestId: opts.requestId }, select: { id: true } })
    .catch((error: unknown) => {
      log.warn({ err: error, job }, "gagal mencatat JobRun");
      return null;
    });
  try {
    const result = await fn();
    if (run) {
      await db.jobRun
        .update({
          where: { id: run.id },
          data: { status: "SUCCEEDED", finishedAt: new Date(), itemCount: result.itemCount ?? null },
        })
        .catch(() => {});
    }
    return result;
  } catch (error) {
    log.error({ err: error, job }, "job gagal");
    const message = error instanceof Error ? error.message : String(error);
    if (run) {
      await db.jobRun
        .update({
          where: { id: run.id },
          data: { status: "FAILED", finishedAt: new Date(), error: message.slice(0, 500) },
        })
        .catch(() => {});
    }
    return { error: `${job} gagal` };
  }
}
