import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/shared/utils";

/** Status tidak pernah hanya ditandai warna: selalu ikon + teks (design system §4). */
const alertVariants = cva(
  "flex gap-3 rounded-md border p-3 text-label font-normal [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        info: "border-transparent bg-secondary text-secondary-foreground",
        success: "border-success/30 bg-card text-success",
        warning: "border-transparent bg-warning-surface text-warning",
        error: "border-destructive/40 bg-card text-destructive",
      },
    },
    defaultVariants: { variant: "info" },
  },
);

const ICONS = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert };

export function Alert({
  className,
  variant,
  children,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  const Icon = ICONS[variant ?? "info"];
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon aria-hidden="true" />
      <div className="text-foreground">{children}</div>
    </div>
  );
}
