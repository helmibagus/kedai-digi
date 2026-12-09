"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Post = {
  id?: string;
  title: string;
  slug: string;
  slugLocked: boolean;
  excerpt: string;
  body: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED";
  publishAt: string;
  metaTitle: string;
  metaDescription: string;
};

/** Editor artikel markdown dengan penghitung meta & pratinjau hasil di Google. */
export function PostEditor({ post, action }: { post: Post; action: (formData: FormData) => Promise<void> }) {
  const [title, setTitle] = useState(post.title);
  const [metaTitle, setMetaTitle] = useState(post.metaTitle);
  const [metaDescription, setMetaDescription] = useState(post.metaDescription);
  const [excerpt, setExcerpt] = useState(post.excerpt);
  const [status, setStatus] = useState(post.status);
  const shownTitle = metaTitle || title;
  const shownDesc = metaDescription || excerpt;

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      {post.id ? <input type="hidden" name="id" value={post.id} /> : null}
      <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-garis bg-card p-5 sm:p-6">
        <Field label="Judul" htmlFor="title">
          <Input
            id="title"
            name="title"
            required
            minLength={5}
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field
          label="Slug (URL)"
          htmlFor="slug"
          hint={
            post.slugLocked
              ? "Dikunci karena artikel sudah tayang (URL harus tetap)."
              : "Kosongkan untuk dibuat dari judul."
          }
        >
          <Input
            id="slug"
            name="slug"
            defaultValue={post.slug}
            readOnly={post.slugLocked}
            maxLength={100}
            pattern="[a-z0-9-]*"
          />
        </Field>
        <Field
          label="Ringkasan"
          htmlFor="excerpt"
          hint="Tampil di daftar blog. Kosongkan untuk diambil dari isi."
        >
          <textarea
            id="excerpt"
            name="excerpt"
            rows={2}
            maxLength={300}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            className="rounded-lg border border-input bg-card px-3 py-2 text-body"
          />
        </Field>
        <Field
          label="Isi (Markdown)"
          htmlFor="body"
          hint="Gunakan ## untuk subjudul. Tautkan produk/kategori, mis. [Gmail](/produk/slug-produk) atau [Email](/kategori/slug), agar tampil sebagai 'Disebut di artikel ini'."
        >
          <textarea
            id="body"
            name="body"
            required
            minLength={50}
            maxLength={60000}
            rows={22}
            defaultValue={post.body}
            className="rounded-lg border border-input bg-card px-3 py-2 font-mono text-caption leading-relaxed"
          />
        </Field>
      </div>
      <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-8">
        <section className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-5">
          <Field label="Status" htmlFor="status">
            <select
              id="status"
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as Post["status"])}
              className="h-11 rounded-lg border border-input bg-card px-3 text-body"
            >
              <option value="DRAFT">Draf</option>
              <option value="SCHEDULED">Terjadwal</option>
              <option value="PUBLISHED">Tayang</option>
            </select>
          </Field>
          {status === "SCHEDULED" ? (
            <Field label="Waktu tayang (WIB)" htmlFor="publishAt">
              <Input
                id="publishAt"
                name="publishAt"
                type="datetime-local"
                defaultValue={post.publishAt}
                required
              />
            </Field>
          ) : (
            <input type="hidden" name="publishAt" value="" />
          )}
          <Button type="submit">Simpan</Button>
        </section>
        <section className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-5">
          <h2 className="text-label font-semibold">SEO</h2>
          <Field label={`Meta title (${metaTitle.length}/70)`} htmlFor="metaTitle">
            <Input
              id="metaTitle"
              name="metaTitle"
              maxLength={70}
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              placeholder={title}
            />
          </Field>
          <Field label={`Meta description (${metaDescription.length}/170)`} htmlFor="metaDescription">
            <textarea
              id="metaDescription"
              name="metaDescription"
              rows={3}
              maxLength={170}
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              className="rounded-lg border border-input bg-card px-3 py-2 text-body"
            />
          </Field>
          <div className="rounded-lg bg-krem p-3" aria-label="Pratinjau hasil pencarian">
            <p className="truncate text-[15px] text-[#1a0dab] dark:text-[#8ab4f8]">
              {shownTitle || "Judul artikel"} | Kedai Digi
            </p>
            <p className="line-clamp-2 text-caption text-muted-foreground">
              {shownDesc || "Ringkasan artikel tampil di sini."}
            </p>
          </div>
        </section>
      </aside>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-label">
        {label}
      </label>
      {children}
      {hint ? <p className="text-caption text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
