import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getApiBaseUrl } from "@/lib/auth/server";

type BusinessLike = {
  name?: string;
  description?: string;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/local-businesses/slug/${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (!res.ok) return { title: "Local business" };
    const b = (await res.json().catch(() => null)) as BusinessLike | null;
    if (!b?.name) return { title: "Local business" };
    const description = (b.description ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
    const image = b.coverImageUrl || b.logoUrl || undefined;
    return {
      title: b.name,
      description,
      alternates: { canonical: `/local/${slug}` },
      openGraph: {
        type: "website",
        title: b.name,
        description,
        url: `/local/${slug}`,
        images: image ? [{ url: image, alt: b.name }] : undefined,
      },
      twitter: {
        card: image ? "summary_large_image" : "summary",
        title: b.name,
        description,
        images: image ? [image] : undefined,
      },
    };
  } catch {
    return { title: "Local business" };
  }
}

export default function LocalBusinessLayout({ children }: { children: ReactNode }): ReactNode {
  return <>{children}</>;
}
