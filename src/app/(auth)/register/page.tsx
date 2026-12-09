import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getRegistrationMode } from "@/server/ops/launch";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Daftar" };

export default function RegisterPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-h2">Buat akun Kedai Digi</CardTitle>
        <CardDescription>Gratis. Cukup email dan password.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<div className="h-96 animate-pulse rounded-md bg-muted" />}>
          <Form />
        </Suspense>
      </CardContent>
    </Card>
  );
}

async function Form() {
  const mode = await getRegistrationMode();
  return <RegisterForm inviteOnly={mode === "invite"} />;
}
