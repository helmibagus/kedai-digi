"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermissionOrThrow } from "@/server/auth/session";
import {
  ContentError,
  deleteDraftPost,
  deleteFaq,
  faqSchema,
  postSchema,
  saveFaq,
  savePost,
  seedDefaultFaq,
} from "@/server/content/admin";

const uuid = z.string().uuid();

export async function savePostAction(formData: FormData) {
  const user = await requirePermissionOrThrow("content.manage");
  const id = uuid.safeParse(formData.get("id"));
  const target = id.success ? `/admin/konten/blog/${id.data}` : "/admin/konten/blog/baru";
  const parsed = postSchema.safeParse({
    title: formData.get("title") ?? "",
    slug: formData.get("slug") ?? "",
    excerpt: formData.get("excerpt") ?? "",
    body: formData.get("body") ?? "",
    status: formData.get("status"),
    publishAt: formData.get("publishAt") ?? "",
    metaTitle: formData.get("metaTitle") ?? "",
    metaDescription: formData.get("metaDescription") ?? "",
  });
  if (!parsed.success)
    redirect(`${target}?galat=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Isian tidak valid")}`);
  let savedId: string;
  try {
    const saved = await savePost({ ...parsed.data!, id: id.success ? id.data : undefined, actorId: user.id });
    savedId = saved.id;
  } catch (error) {
    if (error instanceof ContentError) redirect(`${target}?galat=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect(`/admin/konten/blog/${savedId}?pesan=disimpan`);
}

export async function deletePostAction(formData: FormData) {
  const user = await requirePermissionOrThrow("content.manage");
  const id = uuid.parse(formData.get("id"));
  try {
    await deleteDraftPost(id, user.id);
  } catch (error) {
    if (error instanceof ContentError)
      redirect(`/admin/konten/blog/${id}?galat=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect("/admin/konten?pesan=dihapus");
}

export async function saveFaqAction(formData: FormData) {
  await requirePermissionOrThrow("content.manage");
  const id = uuid.safeParse(formData.get("id"));
  const parsed = faqSchema.safeParse({
    question: formData.get("question") ?? "",
    answer: formData.get("answer") ?? "",
    group: formData.get("group") ?? "",
    sortOrder: formData.get("sortOrder") ?? "0",
    status: formData.get("status"),
  });
  if (!parsed.success)
    redirect(
      "/admin/konten/faq?galat=Pertanyaan%205%E2%80%93200%20karakter%2C%20jawaban%2010%E2%80%932000%20karakter.",
    );
  await saveFaq({ ...parsed.data!, id: id.success ? id.data : undefined });
  redirect("/admin/konten/faq?pesan=disimpan");
}

export async function deleteFaqAction(formData: FormData) {
  await requirePermissionOrThrow("content.manage");
  await deleteFaq(uuid.parse(formData.get("id")));
  redirect("/admin/konten/faq?pesan=dihapus");
}

export async function seedFaqAction() {
  await requirePermissionOrThrow("content.manage");
  const n = await seedDefaultFaq();
  redirect(`/admin/konten/faq?pesan=${n ? "contoh" : "sudah-ada"}`);
}
