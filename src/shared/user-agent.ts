/**
 * Ringkas user agent jadi bahasa manusia ("Chrome di Windows") untuk daftar sesi aktif.
 * Sengaja sederhana: cukup untuk mengenali perangkat sendiri, bukan deteksi lengkap.
 */
export type DeviceKind = "mobile" | "tablet" | "desktop";

export function describeUserAgent(ua: string | null | undefined): {
  browser: string;
  os: string;
  kind: DeviceKind;
  label: string;
} {
  const s = ua ?? "";
  const browser = /Edg\//.test(s)
    ? "Edge"
    : /OPR\/|Opera/.test(s)
      ? "Opera"
      : /SamsungBrowser/.test(s)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(s)
          ? "Firefox"
          : /CriOS|Chrome\//.test(s)
            ? "Chrome"
            : /Safari\//.test(s) && /Version\//.test(s)
              ? "Safari"
              : "Browser";
  const os = /iPad/.test(s)
    ? "iPadOS"
    : /iPhone|iPod/.test(s)
      ? "iOS"
      : /Android/.test(s)
        ? "Android"
        : /Windows NT/.test(s)
          ? "Windows"
          : /CrOS/.test(s)
            ? "ChromeOS"
            : /Mac OS X|Macintosh/.test(s)
              ? "macOS"
              : /Linux/.test(s)
                ? "Linux"
                : "perangkat lain";
  const kind: DeviceKind = /iPad|Tablet/.test(s)
    ? "tablet"
    : /Mobi|iPhone|iPod/.test(s) || (/Android/.test(s) && !/Tablet/.test(s))
      ? "mobile"
      : "desktop";
  const label = !s ? "Perangkat tidak dikenal" : `${browser} di ${os}`;
  return { browser, os, kind, label };
}
