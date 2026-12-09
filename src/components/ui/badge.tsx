import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/shared/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-caption", {
  variants: {
    variant: {
      default: "bg-secondary text-secondary-foreground",
      // Label "Terlaris"/promo: kunyit dengan teks tinta.
      accent: "bg-accent text-accent-foreground",
      success: "bg-secondary text-success",
      warning: "bg-warning-surface text-warning",
      outline: "border border-border text-foreground",
    },
  },
  defaultVariants: { variant: "default" },
});

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
