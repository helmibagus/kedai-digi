import Link from "next/link";
import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";

export default function Unauthorized() {
  return (
    <StatusPage
      code="401"
      title="Silakan masuk dulu"
      description="Sesi kamu sudah berakhir atau kamu belum masuk."
      action={
        <Button asChild>
          <Link href="/login">Masuk</Link>
        </Button>
      }
    />
  );
}
