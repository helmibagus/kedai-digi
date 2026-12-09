import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/server/brand";

export default function robots(): MetadataRoute.Robots {
  const base = publicSiteUrl();
  const isProduction = process.env.NEXT_PUBLIC_APP_ENV === "production";
  return {
    // Preview & development tidak boleh diindeks.
    rules: isProduction
      ? [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/checkout", "/cari", "/api/"] }]
      : [{ userAgent: "*", disallow: "/" }],
    sitemap: isProduction ? `${base}/sitemap.xml` : undefined,
  };
}
