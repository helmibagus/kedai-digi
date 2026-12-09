import { ChevronLeft, MessageSquarePlus } from "lucide-react";
import type { Metadata } from "next";
import { listRecentOrdersForTicket } from "@/server/orders/queries";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { PageHeader } from "@/components/account/page-header";
import { MessageField } from "@/components/support/message-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { TICKET_CATEGORY_LABEL } from "@/shared/support/rules";
import { createTicketAction } from "../actions";

export const metadata: Metadata = { title: "Buat tiket" };

const CATEGORIES = ["ORDER", "PAYMENT", "WARRANTY", "ACCOUNT", "OTHER"] as const;

export default function NewTicketPage({ searchParams }: PageProps<"/dashboard/bantuan/baru">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewTicket searchParams={searchParams} />
    </Suspense>
  );
}

async function NewTicket({ searchParams }: Pick<PageProps<"/dashboard/bantuan/baru">, "searchParams">) {
  const user = await requireUser("/dashboard/bantuan/baru");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const galat = one(sp.galat)?.slice(0, 300);
  const presetOrder = one(sp.pesanan);
  const presetCategory = (CATEGORIES as readonly string[]).includes(one(sp.kategori) ?? "")
    ? one(sp.kategori)
    : presetOrder
      ? "ORDER"
      : undefined;
  const orders = await listRecentOrdersForTicket(user.id);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href="/dashboard/bantuan"
          className="inline-flex w-fit items-center gap-1 text-label text-muted-foreground hover:text-primary"
        >
          <ChevronLeft aria-hidden="true" className="size-4" /> Bantuan
        </Link>
        <PageHeader
          icon={MessageSquarePlus}
          title="Buat tiket"
          description="Ceritakan kendalanya; sertakan nomor pesanan supaya kami bisa langsung mengecek."
        />
      </div>
      {galat ? <Alert variant="warning">{galat}</Alert> : null}
      <form
        action={createTicketAction}
        className="flex flex-col gap-5 rounded-2xl bg-card p-5 shadow-kartu sm:p-6"
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-label">Tentang apa?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CATEGORIES.map((c) => (
              <label
                key={c}
                className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 border-border px-3 py-2 text-body transition-colors hover:border-primary/60 has-[:checked]:border-hijau-kedai has-[:checked]:bg-secondary has-[:checked]:font-semibold"
              >
                <input
                  type="radio"
                  name="category"
                  value={c}
                  required
                  defaultChecked={presetCategory === c}
                />
                {TICKET_CATEGORY_LABEL[c]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor="orderNumber" className="text-label">
            Pesanan terkait (opsional)
          </label>
          <select
            id="orderNumber"
            name="orderNumber"
            defaultValue={presetOrder ?? ""}
            className="h-11 rounded-md border border-input bg-background px-3 text-body"
          >
            <option value="">Tidak terkait pesanan</option>
            {orders.map((o) => (
              <option key={o.orderNumber} value={o.orderNumber}>
                {o.orderNumber}
                {o.items[0] ? ` · ${presentName(o.items[0].productName).title}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="subject" className="text-label">
            Judul
          </label>
          <Input
            id="subject"
            name="subject"
            required
            minLength={5}
            maxLength={120}
            placeholder="mis. Akun tidak bisa login"
          />
        </div>
        <MessageField
          id="body"
          label="Ceritakan masalahnya"
          placeholder="Apa yang terjadi, kapan, dan apa yang sudah kamu coba. Untuk deposit, sertakan kode DEP-… dan waktu bayar."
        />
        <p className="text-caption text-muted-foreground">
          Catatan: produk dijual tanpa garansi. Pesanan yang gagal diproses dikembalikan otomatis ke saldo.
        </p>
        <Button type="submit" className="w-fit">
          Kirim tiket
        </Button>
      </form>
    </div>
  );
}
