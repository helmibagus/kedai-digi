import Image from "next/image";
import { cn } from "@/shared/utils";

/**
 * Logo resmi Kedai Digi dari design system (public/brand). Jangan mengetik ulang
 * wordmark dengan font lain, mengubah warna, atau memberi efek.
 *
 * - default: di atas krem/putih
 * - reverse: di atas hijau-kedai/hijau-tua
 * - mark: ikon saja (min 24px)
 * Lebar minimum logo horizontal 120px (design system §3).
 */
type Variant = "default" | "reverse" | "mark" | "mark-reverse";

const SOURCES: Record<Variant, { src: string; w: number; h: number }> = {
  default: { src: "/brand/kedai-digi-logo.svg", w: 332, h: 64 },
  reverse: { src: "/brand/kedai-digi-logo-reverse.svg", w: 332, h: 64 },
  mark: { src: "/brand/kedai-digi-mark.svg", w: 64, h: 64 },
  "mark-reverse": { src: "/brand/kedai-digi-mark-reverse.svg", w: 64, h: 64 },
};

export function Logo({
  variant = "default",
  height = 32,
  className,
  priority,
}: {
  variant?: Variant;
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const s = SOURCES[variant];
  const isMark = variant.startsWith("mark");
  const minHeight = isMark ? 24 : Math.ceil((120 * s.h) / s.w);
  const h = Math.max(height, minHeight);
  const w = Math.round((h * s.w) / s.h);
  return (
    <Image
      src={s.src}
      width={w}
      height={h}
      alt="Kedai Digi"
      priority={priority}
      unoptimized
      className={cn("block select-none", className)}
    />
  );
}
