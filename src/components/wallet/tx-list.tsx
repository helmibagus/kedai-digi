import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { TX_LABEL } from "@/server/wallet/labels";
import { cn } from "@/shared/utils";

type Tx = {
  id: string;
  type: keyof typeof TX_LABEL;
  direction: "CREDIT" | "DEBIT";
  amount: bigint;
  balanceAfter: bigint;
  referenceType: string;
  referenceId: string;
  note: string | null;
  createdAt: Date;
};

/** Daftar mutasi saldo. `showReference` untuk admin (ID referensi lengkap). */
export function TxList({ items, showReference = false }: { items: Tx[]; showReference?: boolean }) {
  if (!items.length) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
        Belum ada mutasi saldo.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {items.map((t) => {
        const credit = t.direction === "CREDIT";
        return (
          <li key={t.id} className="flex items-start gap-3 px-4 py-3">
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full",
                credit ? "bg-secondary text-primary" : "bg-warning-surface text-warning",
              )}
            >
              {credit ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-label">{TX_LABEL[t.type]}</p>
              <p className="text-caption text-muted-foreground">
                {formatDateTimeWib(t.createdAt)}
                {t.note && t.type !== "DEPOSIT" ? ` · ${t.note}` : ""}
              </p>
              {showReference ? (
                <p className="font-mono text-kode text-muted-foreground">
                  {t.referenceType}:{t.referenceId}
                </p>
              ) : null}
            </div>
            <div className="text-right">
              <p className={cn("text-label tabular-nums", credit ? "text-primary" : "text-foreground")}>
                <span className="sr-only">{credit ? "Masuk" : "Keluar"} </span>
                {credit ? "+" : "−"}
                {formatRupiah(t.amount)}
              </p>
              <p className="text-caption text-muted-foreground tabular-nums">
                Saldo {formatRupiah(t.balanceAfter)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
