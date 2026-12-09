import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge perlu tahu skala teks brand (text-body, text-label, …) adalah UKURAN font.
 * Tanpa ini, `text-body` dianggap warna dan bisa menghapus `text-accent-foreground`,
 * sehingga teks di atas kunyit jadi putih (melanggar aturan kontras design system).
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        { text: ["display", "h1", "h2", "h3", "body-lg", "body", "label", "caption", "harga", "kode"] },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
