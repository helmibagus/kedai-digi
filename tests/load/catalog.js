// k6: katalog publik dalam trafik tinggi (PRD §27).
//   k6 run -e BASE_URL=https://staging.example tests/load/catalog.js
// Target awal: p95 < 800 ms, error < 1% pada 50 VU.
import http from "k6/http";
import { check, group, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3100";
const SLUG = __ENV.PRODUCT_SLUG || "gmail-usa-e2e";
// Preview Vercel terlindungi: isi header bypass bila perlu (jangan commit nilainya).
const headers = __ENV.VERCEL_BYPASS ? { "x-vercel-protection-bypass": __ENV.VERCEL_BYPASS } : {};

export const options = {
  scenarios: {
    browse: {
      executor: "ramping-vus",
      stages: [
        { duration: "30s", target: 20 },
        { duration: "1m", target: 50 },
        { duration: "30s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{page:home}": ["p(95)<800"],
    "http_req_duration{page:catalog}": ["p(95)<800"],
    "http_req_duration{page:product}": ["p(95)<800"],
    "http_req_duration{page:search}": ["p(95)<1200"],
  },
};

const get = (path, page) => http.get(`${BASE}${path}`, { headers, tags: { page } });

export default function browse() {
  group("browse", () => {
    check(get("/", "home"), { "home 200": (r) => r.status === 200 });
    check(get("/produk", "catalog"), { "catalog 200": (r) => r.status === 200 });
    check(get(`/produk/${SLUG}`, "product"), { "product 200": (r) => r.status === 200 });
    check(get("/produk?q=gmail", "search"), { "search 200": (r) => r.status === 200 });
  });
  sleep(Math.random() * 2 + 1);
}
