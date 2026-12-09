// k6: webhook pembayaran dalam trafik tinggi (PRD §27).
// Dua skenario:
//  - forged: banjir request dengan tanda tangan salah → semua harus 401, tanpa menulis apa pun.
//  - replay: webhook PAID valid yang SAMA dikirim berulang paralel → saldo bertambah tepat sekali.
//    Butuh deposit menunggu pembayaran (DEPOSIT_REF, PROVIDER_REF, AMOUNT) dan secret gateway
//    tiruan (WEBHOOK_SECRET). HANYA untuk staging/lokal dengan APP_ENV=development.
//
//   k6 run -e BASE_URL=http://127.0.0.1:3100 -e WEBHOOK_SECRET=... \
//          -e DEPOSIT_REF=DEP-... -e PROVIDER_REF=mock_... -e AMOUNT=50013 tests/load/webhook.js
// Setelah selesai cek: `pnpm ops:reconcile` dan jumlah WalletTransaction untuk deposit = 1.
import http from "k6/http";
import crypto from "k6/crypto";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3100";
const PROVIDER = __ENV.PROVIDER || "mock";
const replay = Boolean(__ENV.WEBHOOK_SECRET && __ENV.DEPOSIT_REF && __ENV.PROVIDER_REF && __ENV.AMOUNT);

export const options = {
  scenarios: {
    forged: {
      executor: "constant-arrival-rate",
      rate: 50,
      timeUnit: "1s",
      duration: "30s",
      preAllocatedVUs: 20,
      exec: "forged",
    },
    ...(replay
      ? {
          replay: {
            executor: "per-vu-iterations",
            vus: 20,
            iterations: 5,
            exec: "replayPaid",
            startTime: "5s",
          },
        }
      : {}),
  },
  thresholds: {
    "checks{scenario:forged}": ["rate==1"],
    "checks{scenario:replay}": ["rate==1"],
    "http_req_duration{scenario:forged}": ["p(95)<500"],
  },
};

const url = `${BASE}/api/webhooks/payment/${PROVIDER}`;

export function forged() {
  const body = JSON.stringify({
    event: "payment.paid",
    transaction_id: "x",
    external_order_id: "DEP-000000-AAAAAA",
    total_amount: 10000,
  });
  const r = http.post(url, body, {
    headers: {
      "content-type": "application/json",
      "x-qrisgate-event": "payment.paid",
      "x-qrisgate-timestamp": String(Math.floor(Date.now() / 1000)),
      "x-qrisgate-signature": "sha256=" + "0".repeat(64),
      "x-qrisgate-delivery-id": `forged-${__VU}-${__ITER}`,
    },
  });
  check(r, { "forged ditolak": (res) => [400, 401, 429].includes(res.status) });
}

export function replayPaid() {
  const body = JSON.stringify({
    event: "payment.paid",
    transaction_id: __ENV.PROVIDER_REF,
    external_order_id: __ENV.DEPOSIT_REF,
    total_amount: Number(__ENV.AMOUNT),
    paid_at: new Date().toISOString(),
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.hmac("sha256", __ENV.WEBHOOK_SECRET, `${ts}.${body}`, "hex");
  const r = http.post(url, body, {
    headers: {
      "content-type": "application/json",
      "x-qrisgate-event": "payment.paid",
      "x-qrisgate-timestamp": ts,
      "x-qrisgate-signature": `sha256=${sig}`,
      "x-qrisgate-delivery-id": `replay-${__VU}-${__ITER}`,
    },
  });
  const result = r.status === 200 ? r.json("result") : null;
  check(r, { "replay aman": () => result === "credited" || result === "already_credited" });
}
