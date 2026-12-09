import { Search } from "lucide-react";
import { cn } from "@/shared/utils";

/** Form GET ke /produk — berfungsi tanpa JavaScript. */
export function SearchBar({
  defaultValue,
  className,
  size = "default",
  hidden,
}: {
  defaultValue?: string;
  className?: string;
  size?: "default" | "lg";
  hidden?: Record<string, string | undefined>;
}) {
  return (
    <form action="/produk" role="search" className={cn("relative w-full", className)}>
      {Object.entries(hidden ?? {}).map(([k, v]) =>
        v ? <input key={k} type="hidden" name={k} value={v} /> : null,
      )}
      <label htmlFor={`cari-${size}`} className="sr-only">
        Cari produk
      </label>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <input
        id={`cari-${size}`}
        name="q"
        type="search"
        defaultValue={defaultValue}
        maxLength={80}
        placeholder="Cari Gmail, Telegram, Instagram…"
        className={cn(
          "w-full rounded-md border border-input bg-card pl-10 pr-24 text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
          size === "lg" ? "h-12 text-body" : "h-11 text-body",
        )}
      />
      <button
        type="submit"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-primary px-4 py-2 text-label text-primary-foreground hover:bg-primary-hover"
      >
        Cari
      </button>
    </form>
  );
}
