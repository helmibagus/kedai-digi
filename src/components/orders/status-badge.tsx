import { Pill } from "@/components/admin/pill";
import type { OrderStatus } from "@/generated/prisma/enums";
import { ORDER_STATUS_LABEL } from "@/server/orders/rules";
import { cn } from "@/shared/utils";

export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const s = ORDER_STATUS_LABEL[status];
  return (
    <span className={cn("inline-flex shrink-0", className)}>
      <Pill tone={s.tone}>{s.label}</Pill>
    </span>
  );
}
