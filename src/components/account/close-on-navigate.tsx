"use client";

import type { MouseEvent, ReactNode } from "react";

/** <details> yang menutup sendiri saat salah satu link di dalamnya diklik (menu lipat di ponsel). */
export function CloseOnNavigate({ className, children }: { className?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent<HTMLDetailsElement>) => {
    if ((e.target as HTMLElement).closest("a")) e.currentTarget.open = false;
  };
  return (
    <details className={className} onClick={onClick}>
      {children}
    </details>
  );
}
