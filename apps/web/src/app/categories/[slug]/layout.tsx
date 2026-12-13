import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getApiBaseUrl } from "@/lib/auth/server";

type CategoryLike = { name?: string; description?: string | null };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/categories`, { cache: "no-store" });
    if (!res.ok) return { title: "Category" };
    const data = (await res.json().catch(() => null)) as CategoryLike[] | { items?: Array<CategoryLike & { slug?: string }> } | null;
    const list = (Array.isArray(data) ? data : data?.items ?? []) as Array<CategoryLike & { slug?: string }>;
    const c = list.find((x) => x.slug === slug);
    if (!c?.name) return { title: "Category" };
    const description = (c.description ?? `Browse ${c.name} services on SkillBridge.`).replace(/\s+/g, " ").trim().slice(0, 160);
    return {
      title: c.name,
      description,
      alternates: { canonical: `/categories/${slug}` },
      openGraph: { type: "website", title: c.name, description, url: `/categories/${slug}` },
      twitter: { card: "summary", title: c.name, description },
    };
  } catch {
    return { title: "Category" };
  }
}

export default function CategoryLayout({ children }: { children: ReactNode }): ReactNode {
  return <>{children}</>;
}
