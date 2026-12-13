import type { MetadataRoute } from "next";
import { getApiBaseUrl } from "@/lib/auth/server";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://skillbridge-eight-umber.vercel.app").replace(/\/+$/, "");

type Slim = { slug?: string; id?: string; updatedAt?: string; createdAt?: string };

async function fetchSlugs(path: string, pick: (item: Slim) => string | null): Promise<Array<{ url: string; lastModified: string | undefined }>> {
  try {
    const res = await fetch(`${getApiBaseUrl()}${path}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => null)) as { items?: Slim[] } | Slim[] | null;
    const items = Array.isArray(data) ? data : data?.items ?? [];
    return items
      .map((item) => {
        const suffix = pick(item);
        if (!suffix) return null;
        return { url: `${siteUrl}${suffix}`, lastModified: item.updatedAt ?? item.createdAt };
      })
      .filter((x): x is { url: string; lastModified: string | undefined } => x !== null);
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = ["/", "/services", "/products", "/projects", "/appointments", "/local", "/login", "/register"].map((path) => ({
    url: `${siteUrl}${path}`,
  }));
  const [services, products, businesses, categories] = await Promise.all([
    fetchSlugs("/api/services?limit=100", (s) => (s.slug ? `/services/${s.slug}` : null)),
    fetchSlugs("/api/products?limit=100", (p) => (p.id ? `/products/${p.id}` : null)),
    fetchSlugs("/api/local-businesses?limit=100", (b) => (b.slug ? `/local/${b.slug}` : null)),
    fetchSlugs("/api/categories", (c) => (c.slug ? `/categories/${c.slug}` : null)),
  ]);
  return [...staticRoutes, ...services, ...products, ...businesses, ...categories];
}
