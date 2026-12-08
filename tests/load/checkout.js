// k6: halaman checkout & pembuatan deposit di bawah beban, dengan sesi pelanggan sungguhan.
// Pembelian (debit saldo) sengaja TIDAK di-load-test lewat HTTP: jalurnya Server Action dan
// keamanan konkurensinya diuji di tests/integration (skenario 2: dua checkout paralel).
//
//   k6 run -e BASE_URL=... -e SESSION_COOKIE='<nama>=<nilai>' -e PRODUCT_SLUG=... tests/load/checkout.js
// SESSION_COOKIE diambil dari browser akun uji (bukan akun asli) dan tidak boleh di-commit.
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3100";
const SLUG = __ENV.PRODUCT_SLUG || "gmail-usa-e2e";
const headers = {
  cookie: __ENV.SESSION_COOKIE || "",
  ...(__ENV.VERCEL_BYPASS ? { "x-vercel-protection-bypass": __ENV.VERCEL_BYPASS } : {}),
};

export const options = {
  vus: 30,
  duration: "1m",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{page:checkout}": ["p(95)<1200"],
    "http_req_duration{page:wallet}": ["p(95)<1000"],
  },
};

export default function checkoutPages() {
  const c = http.get(`${BASE}/checkout/${SLUG}?jumlah=1`, {
    headers,
    tags: { page: "checkout" },
    redirects: 0,
  });
  check(c, { "checkout 200 (sesi valid)": (r) => r.status === 200 });
  const w = http.get(`${BASE}/dashboard/wallet`, { headers, tags: { page: "wallet" }, redirects: 0 });
  check(w, { "wallet 200": (r) => r.status === 200 });
  sleep(1);
}
