import type { OrderStatus } from "@/generated/prisma/enums";
import { ORDER_STATUS_LABEL } from "@/server/orders/rules";
import { cn } from "@/shared/utils";

export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const s = ORDER_STATUS_LABEL[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-sm px-2 py-0.5 text-caption",
        s.tone === "ok" && "bg-secondary text-primary",
        s.tone === "wait" && "bg-warning-surface text-warning",
        s.tone === "bad" && "bg-destructive/10 text-destructive",
        s.tone === "muted" && "bg-muted text-muted-foreground",
        className,
      )}
    >
      {s.label}
    </span>
  );
}
