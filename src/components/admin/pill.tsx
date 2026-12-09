import type { ReactNode } from "react";
import { cn } from "@/shared/utils";

/** Label status kecil dengan titik warna: hijau = beres, kunyit = menunggu, merah = bermasalah. */
export function Pill({ children, tone }: { children: ReactNode; tone?: "ok" | "bad" | "muted" | "wait" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-caption font-medium whitespace-nowrap",
        tone === "bad"
          ? "bg-destructive/10 text-destructive"
          : tone === "muted"
            ? "bg-krem text-muted-foreground ring-1 ring-garis ring-inset"
            : tone === "wait"
              ? "bg-kunyit-muda text-warning"
              : "bg-hijau-muda text-hijau-kedai",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          tone === "bad"
            ? "bg-destructive"
            : tone === "muted"
              ? "bg-tinta-redup/50"
              : tone === "wait"
                ? "bg-kunyit"
                : "bg-hijau-daun",
        )}
      />
      {children}
    </span>
  );
}
