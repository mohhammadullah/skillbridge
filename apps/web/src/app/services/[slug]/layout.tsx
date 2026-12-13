import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getApiBaseUrl } from "@/lib/auth/server";

type ServiceLike = {
  title?: string;
  description?: string;
  priceCents?: number;
  currency?: string;
  images?: Array<{ url: string; altText?: string | null }>;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/services/${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (!res.ok) return { title: "Service" };
    const s = (await res.json().catch(() => null)) as ServiceLike | null;
    if (!s?.title) return { title: "Service" };
    const description = (s.description ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
    const image = s.images?.[0]?.url;
    return {
      title: s.title,
      description,
      alternates: { canonical: `/services/${slug}` },
      openGraph: {
        type: "website",
        title: s.title,
        description,
        url: `/services/${slug}`,
        images: image ? [{ url: image, alt: s.images?.[0]?.altText ?? s.title }] : undefined,
      },
      twitter: {
        card: image ? "summary_large_image" : "summary",
        title: s.title,
        description,
        images: image ? [image] : undefined,
      },
    };
  } catch {
    return { title: "Service" };
  }
}

export default function ServiceDetailLayout({ children }: { children: ReactNode }): ReactNode {
  return <>{children}</>;
}
