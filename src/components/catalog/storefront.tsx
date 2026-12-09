import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd } from "@/server/seo/json-ld";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

/** Kerangka halaman toko (header + konten + footer). */
export function Storefront({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="konten" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

/** Breadcrumb visual + BreadcrumbList JSON-LD (PRD 17). */
export function Breadcrumbs({
  items,
  path,
}: {
  items: Array<{ href?: string; label: string }>;
  path?: string;
}) {
  return (
    <>
      <JsonLd data={breadcrumbLd(items, path)} />
      <nav aria-label="Breadcrumb" className="text-caption text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          {items.map((item, i) => (
            <li key={i} className="flex items-center gap-1">
              {i > 0 ? <span aria-hidden="true">/</span> : null}
              {item.href ? (
                <a href={item.href} className="hover:text-foreground hover:underline">
                  {item.label}
                </a>
              ) : (
                <span aria-current="page" className="text-foreground">
                  {item.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
