import {
  Bot,
  Gamepad2,
  Gift,
  Heart,
  KeyRound,
  Mail,
  Megaphone,
  MonitorPlay,
  Package,
  Shield,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { brandFor, foregroundFor } from "@/server/catalog/brands";
import { cn } from "@/shared/utils";

/** Ikon kelompok untuk produk tanpa logo merek (berdasarkan kategori/judul). */
function GroupIcon({ label, className }: { label: string; className: string }) {
  const c = label.toLowerCase();
  const props = { className, strokeWidth: 1.75 };
  if (/(proxy|vpn)/.test(c)) return <Shield {...props} />;
  if (/(^|\W)ai(\W|$)|ai account|gpt|grok|gemini/.test(c)) return <Bot {...props} />;
  if (/(dating)/.test(c)) return <Heart {...props} />;
  if (/(ads|marketing)/.test(c)) return <Megaphone {...props} />;
  if (/(growth|followers|likes|views)/.test(c)) return <TrendingUp {...props} />;
  if (/(game|diamond|top ?up)/.test(c)) return <Gamepad2 {...props} />;
  if (/(voucher|gift)/.test(c)) return <Gift {...props} />;
  if (/(stream|subscription|film|musik|video)/.test(c)) return <MonitorPlay {...props} />;
  if (/(mail)/.test(c)) return <Mail {...props} />;
  if (/(tools|software|cloud|hosting|seo|aplikasi)/.test(c)) return <Wrench {...props} />;
  if (/(account|akun)/.test(c)) return <KeyRound {...props} />;
  return <Package {...props} />;
}

const SIZES = {
  xs: { box: "size-6 rounded-md", glyph: "size-3.5" },
  sm: { box: "size-10 rounded-md", glyph: "size-5" },
  md: { box: "size-12 rounded-lg", glyph: "size-6" },
  lg: { box: "size-16 rounded-xl", glyph: "size-8" },
  xl: { box: "size-20 rounded-2xl", glyph: "size-10" },
} as const;

/**
 * Logo produk: logo merek (Simple Icons) di atas warna merek, atau ikon kelompok di atas
 * latar hijau muda bila merek tidak dikenali. Dirender di server sebagai SVG inline
 * (tanpa gambar eksternal, aman untuk CSP).
 */
export function ProductLogo({
  category,
  name,
  size = "md",
  className,
}: {
  category?: string | null;
  name?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const s = SIZES[size];
  const brand = brandFor(category, name);
  if (brand) {
    const fg = foregroundFor(brand.icon.hex);
    return (
      <span
        role="img"
        aria-label={`Logo ${brand.name}`}
        title={brand.name}
        className={cn("flex shrink-0 items-center justify-center shadow-kartu", s.box, className)}
        style={{ backgroundColor: `#${brand.icon.hex}`, color: fg }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className={s.glyph} fill="currentColor">
          <path d={brand.icon.path} />
        </svg>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn("flex shrink-0 items-center justify-center bg-secondary text-primary", s.box, className)}
    >
      <GroupIcon label={`${category ?? ""} ${name ?? ""}`} className={s.glyph} />
    </span>
  );
}
