import {
  ArrowDownToLine,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { WalletTransactionType } from "@/generated/prisma/enums";
import { formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

/** Label & ikon mutasi untuk pembeli (admin memakai TxList dengan ID referensi). */
export const TX_CUSTOMER: Record<WalletTransactionType, { label: string; icon: LucideIcon; tone: string }> = {
  DEPOSIT: { label: "Isi saldo", icon: ArrowDownToLine, tone: "bg-secondary text-hijau-kedai" },
  PURCHASE: { label: "Pembelian", icon: ShoppingBag, tone: "bg-kunyit-muda text-tinta" },
  REFUND: { label: "Refund", icon: Undo2, tone: "bg-secondary text-hijau-daun" },
  ADJUSTMENT: { label: "Penyesuaian", icon: SlidersHorizontal, tone: "bg-muted text-muted-foreground" },
  DEPOSIT_REVERSAL: {
    label: "Pembatalan isi saldo",
    icon: RotateCcw,
    tone: "bg-destructive/10 text-destructive",
  },
};

type Tx = {
  id: string;
  type: WalletTransactionType;
  direction: "CREDIT" | "DEBIT";
  amount: bigint;
  balanceAfter: bigint;
  note: string | null;
  createdAt: Date;
};

const dayFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const timeFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
});

/** Mutasi saldo dikelompokkan per tanggal (WIB). */
export function TxTimeline({ items }: { items: Tx[] }) {
  const groups = new Map<string, Tx[]>();
  for (const t of items) {
    const key = dayFmt.format(t.createdAt);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return (
    <div className="flex flex-col gap-5">
      {[...groups.entries()].map(([day, txs]) => (
        <section key={day} className="flex flex-col gap-2">
          <h3 className="text-label text-muted-foreground">{day}</h3>
          <ul className="flex flex-col gap-2">
            {txs.map((t) => {
              const credit = t.direction === "CREDIT";
              const meta = TX_CUSTOMER[t.type];
              return (
                <li key={t.id} className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-kartu">
                  <span
                    aria-hidden="true"
                    className={cn("grid size-10 shrink-0 place-items-center rounded-xl", meta.tone)}
                  >
                    <meta.icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-label">{meta.label}</span>
                    <span className="truncate text-caption text-muted-foreground">
                      {timeFmt.format(t.createdAt)} WIB
                      {t.note && t.type !== "DEPOSIT" ? `, ${t.note}` : ""}
                    </span>
                  </span>
                  <span className="flex flex-col items-end">
                    <span
                      className={cn(
                        "text-label tabular-nums",
                        credit ? "text-hijau-daun" : "text-foreground",
                      )}
                    >
                      <span className="sr-only">{credit ? "Masuk" : "Keluar"} </span>
                      {credit ? "+" : "−"}
                      {formatRupiah(t.amount)}
                    </span>
                    <span className="text-caption text-muted-foreground tabular-nums">
                      sisa {formatRupiah(t.balanceAfter)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
