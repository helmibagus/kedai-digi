import type { ReactNode } from "react";
import { cn } from "@/shared/utils";

export function Pill({ children, tone }: { children: ReactNode; tone?: "bad" | "muted" }) {
  return (
    <span
      className={cn(
        "rounded-sm px-1.5 py-0.5 text-caption",
        tone === "bad"
          ? "bg-destructive/10 text-destructive"
          : tone === "muted"
            ? "bg-muted text-muted-foreground"
            : "bg-secondary text-primary",
      )}
    >
      {children}
    </span>
  );
}
