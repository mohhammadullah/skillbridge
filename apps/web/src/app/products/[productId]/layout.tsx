import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getApiBaseUrl } from "@/lib/auth/server";

type ProductLike = {
  title?: string;
  description?: string;
  images?: Array<{ url: string; altText?: string | null }>;
};

export async function generateMetadata({ params }: { params: Promise<{ productId: string }> }): Promise<Metadata> {
  const { productId } = await params;
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/products/${encodeURIComponent(productId)}`, { cache: "no-store" });
    if (!res.ok) return { title: "Product" };
    const p = (await res.json().catch(() => null)) as ProductLike | null;
    if (!p?.title) return { title: "Product" };
    const description = (p.description ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
    const image = p.images?.[0]?.url;
    return {
      title: p.title,
      description,
      alternates: { canonical: `/products/${productId}` },
      openGraph: {
        type: "website",
        title: p.title,
        description,
        url: `/products/${productId}`,
        images: image ? [{ url: image, alt: p.images?.[0]?.altText ?? p.title }] : undefined,
      },
      twitter: {
        card: image ? "summary_large_image" : "summary",
        title: p.title,
        description,
        images: image ? [image] : undefined,
      },
    };
  } catch {
    return { title: "Product" };
  }
}

export default function ProductDetailLayout({ children }: { children: ReactNode }): ReactNode {
  return <>{children}</>;
}
