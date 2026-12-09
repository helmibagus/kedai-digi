import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** Halaman autentikasi memakai AuthShell (tampak depan kedai + form) di masing-masing page. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return children;
}
