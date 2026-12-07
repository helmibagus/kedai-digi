import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const isProduction = process.env.NEXT_PUBLIC_APP_ENV === "production";
  return {
    // Preview & development tidak boleh diindeks.
    rules: isProduction
      ? [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/checkout", "/cari", "/api/"] }]
      : [{ userAgent: "*", disallow: "/" }],
    sitemap: isProduction ? `${base}/sitemap.xml` : undefined,
  };
}
