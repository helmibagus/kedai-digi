// HStockPlus tiruan untuk E2E: API v2 berbentuk form POST yang sama dengan aslinya.
//   2001 → selesai instan (akun dikirim)   2002 → ditolak "Insufficient balance"
//   2003 → tidak pernah menjawab `add` (timeout → UNKNOWN)
import http from "node:http";

const port = Number(process.env.FAKE_HSP_PORT ?? 4555);
const orders = new Map();
let seq = 90000;

const products = [
  {
    service: 2001,
    name: "Gmail accounts | USA IP | Phone verified",
    category: "Email-Gmail",
    rate: "0.85",
    stock: 500,
  },
  { service: 2002, name: "Snapchat aged accounts", category: "Accounts-Snapchat", rate: "0.70", stock: 9 },
  {
    service: 2003,
    name: "Residential proxies 1GB",
    category: "Proxy Services-Residential",
    rate: "2.10",
    stock: 300,
  },
];

const json = (res, body) => res.end(JSON.stringify(body));

http
  .createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const p = new URLSearchParams(raw);
      res.setHeader("content-type", "application/json");
      switch (p.get("action")) {
        case "balance":
          return json(res, { balance: "50.00", currency: "USD" });
        case "products":
          return json(res, {
            products: products.map((x) => ({
              ...x,
              min: 1,
              max: 10,
              entityType: "product",
              autoDelivery: true,
              description: "<p>E2E</p>",
            })),
            page: 1,
            total_pages: 1,
          });
        case "inventory": {
          const it = products.find((x) => String(x.service) === p.get("service"));
          if (!it) return json(res, { error: "Service not found" });
          return json(res, {
            service: it.service,
            stock: it.stock,
            available: true,
            rate: it.rate,
            min: 1,
            max: 10,
            entityType: "product",
            autoDelivery: true,
          });
        }
        case "add": {
          const svc = p.get("service");
          if (svc === "2002") return json(res, { error: "Insufficient balance" });
          if (svc === "2003") return; // menggantung
          const id = String(++seq);
          orders.set(id, { qty: Number(p.get("quantity") || 1) });
          return json(res, { order: Number(id), entityType: "product", charge: "0.85" });
        }
        case "status": {
          const id = p.get("order") ?? "";
          const o = orders.get(id);
          if (!o) return json(res, { error: "Order not found" });
          const accounts = Array.from(
            { length: o.qty },
            (_, i) => `e2e${id}_${i + 1}@gmail.com:Pw-${id}-${i + 1}`,
          );
          return json(res, {
            status: "Completed",
            charge: "0.85",
            remains: 0,
            currency: "USD",
            entityType: "product",
            accounts,
          });
        }
        default:
          return json(res, { error: "Invalid action" });
      }
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`fake HStockPlus on ${port}`));
