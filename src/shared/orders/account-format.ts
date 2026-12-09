/** Modul murni tanpa dependensi Node: dipakai juga di komponen client. */

/**
 * Pecah baris akun "login:password:extra" menjadi kolom untuk tampilan. Format supplier
 * tidak baku; bila tidak ada pemisah ":" atau "|" baris ditampilkan apa adanya.
 */
export function splitAccount(line: string): string[] {
  const sep = line.includes("|") && !line.includes(":") ? "|" : ":";
  const parts = line.split(sep).map((p) => p.trim());
  return parts.length >= 2 && parts.length <= 8 && parts.every((p) => p.length > 0) ? parts : [line];
}
