import { z } from "zod";

/**
 * Daftar blokir (PRD 19): email, domain email, dan IP. Disimpan di SiteSetting "blocklist"
 * agar bisa diubah admin tanpa deploy. Modul murni (tanpa DB) supaya mudah diuji.
 */
export const blocklistSchema = z.object({
  emails: z.array(z.string()),
  domains: z.array(z.string()),
  ips: z.array(z.string()),
});
export type Blocklist = z.infer<typeof blocklistSchema>;
export const EMPTY_BLOCKLIST: Blocklist = { emails: [], domains: [], ips: [] };

export function parseBlocklist(value: unknown): Blocklist {
  const r = blocklistSchema.safeParse(value);
  return r.success ? r.data : EMPTY_BLOCKLIST;
}

/** Textarea admin (satu entri per baris atau dipisah koma) → daftar unik, huruf kecil. */
export function parseEntries(raw: string, max = 500): string[] {
  return [
    ...new Set(
      raw
        .split(/[\n,]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, max);
}

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV4_PREFIX = /^(\d{1,3}\.){1,3}\*$/;
const IPV6 = /^[0-9a-f]*:[0-9a-f:]*$/;

/** Entri yang tidak sah dikembalikan agar admin bisa memperbaikinya. */
export function invalidEntries(list: Blocklist): string[] {
  const bad: string[] = [];
  for (const e of list.emails) if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) bad.push(e);
  for (const d of list.domains) if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) bad.push(d);
  for (const ip of list.ips) if (!IPV4.test(ip) && !IPV4_PREFIX.test(ip) && !IPV6.test(ip)) bad.push(ip);
  return bad;
}

/** IP cocok bila sama persis, atau cocok dengan awalan berbintang, mis. "203.0.113.*". */
function ipMatches(ip: string, rule: string): boolean {
  if (rule.endsWith("*")) return ip.startsWith(rule.slice(0, -1));
  return ip === rule;
}

export function blockedReason(list: Blocklist, input: { email?: string | null; ip?: string | null }) {
  const email = input.email?.trim().toLowerCase();
  if (email) {
    if (list.emails.includes(email)) return "email" as const;
    const domain = email.split("@")[1];
    if (domain && list.domains.some((d) => domain === d || domain.endsWith(`.${d}`)))
      return "domain" as const;
  }
  const ip = input.ip?.trim().toLowerCase();
  if (ip && ip !== "unknown" && list.ips.some((r) => ipMatches(ip, r))) return "ip" as const;
  return null;
}
