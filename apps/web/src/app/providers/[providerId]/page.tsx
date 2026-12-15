"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { VerifiedTransactionBadge } from "@/components/reviews/verified-transaction-badge";
import { FavoriteButton } from "@/components/favorite-button";
import { StatusBadge } from "@/components/ui/status-badge";

type Verification = {
  id: string;
  type: string;
  professionalTitle: string | null;
  bio: string;
  experienceSummary: string;
  skills: string[];
  serviceCategories: string[];
  portfolioUrl: string | null;
  profileUrl: string | null;
  reviewedAt: string | null;
};
type ServiceItem = {
  id: string;
  title: string;
  slug: string;
  description: string;
  type: string;
  deliveryMode: string;
  priceCents: number;
  currency: string;
  deliveryTimeDays: number;
  locationCity: string | null;
  locationCountry: string | null;
  images: Array<{ id: string; url: string; altText: string | null }>;
  category: { id: string; name: string } | null;
};
type AppointmentServiceItem = {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string | null;
  durationMin: number;
  priceMinor: number;
  currency: string;
  imageUrl: string | null;
  mode: string;
  locationLabel: string | null;
};
type ProductItem = {
  id: string;
  title: string;
  slug: string;
  priceCents: number;
  currency: string;
  stockQuantity: number;
  images: Array<{ id: string; url: string }>;
};
type Profile = {
  user: { id: string; name: string | null; role: string; createdAt: string };
  verified: boolean;
  verifications: Verification[];
  services: ServiceItem[];
  appointmentServices: AppointmentServiceItem[];
  sellerProfile: { id: string; displayName: string; slug: string; description: string | null } | null;
  products: ProductItem[];
  reviews: { averageRating: number | null; count: number; recent: Array<{ id: string; rating: number; comment: string | null; createdAt: string; sourceKind?: "ORDER" | "BOOKING" | "PRODUCT_ORDER" | null; verifiedTransaction?: boolean | null; reviewer: { id: string; name: string | null } }> };
};

function money(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

export default function PublicProviderProfilePage() {
  const params = useParams<{ providerId: string }>();
  const [data, setData] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/providers/${params.providerId}`, { cache: "no-store" });
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          if (res.status === 404) throw new Error("Provider profile not found.");
          throw new Error((payload as { message?: string } | null)?.message ?? "Failed to load provider profile");
        }
        if (!cancelled) setData(payload as Profile);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load provider profile");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params.providerId]);

  const primary = data?.verifications.find((v) => v.type === "FREELANCER") ?? data?.verifications[0] ?? null;
  const portfolioImages = data ? data.services.flatMap((s) => s.images.slice(0, 1).map((img) => ({ ...img, serviceSlug: s.slug, title: s.title }))) : [];
  const hasListings = (data?.services.length ?? 0) + (data?.appointmentServices.length ?? 0) + (data?.products.length ?? 0) > 0;

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page space-y-6 py-8 sm:py-10">
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-5">
                <div className="h-4 w-1/3 rounded bg-muted" />
                <div className="mt-3 h-4 w-full rounded bg-muted" />
                <div className="mt-2 h-4 w-5/6 rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : null}

        {!loading && data ? (
          <>
            <Card>
              <CardContent className="space-y-4 p-6">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">{data.user.name ?? data.sellerProfile?.displayName ?? "Provider"}</h1>
                  {data.verified ? <StatusBadge status="VERIFIED">Verified provider</StatusBadge> : null}
                </div>
                {primary?.professionalTitle ? <p className="text-base font-medium text-navy">{primary.professionalTitle}</p> : null}
                <p className="text-sm text-muted-foreground">
                  Member since {new Date(data.user.createdAt).toLocaleDateString()} · {data.reviews.count} review(s)
                  {data.reviews.averageRating !== null ? ` · ${data.reviews.averageRating} / 5 average` : ""}
                  {data.sellerProfile ? ` · Seller: ${data.sellerProfile.displayName}` : ""}
                </p>
                {primary?.bio ? <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{primary.bio}</p> : null}
                {primary?.experienceSummary ? (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Experience</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground whitespace-pre-line">{primary.experienceSummary}</p>
                  </div>
                ) : null}
                {primary && primary.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {primary.skills.map((skill) => (
                      <span key={skill} className="rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs font-medium text-navy">{skill}</span>
                    ))}
                  </div>
                ) : null}
                {primary && primary.serviceCategories.length > 0 ? (
                  <p className="text-sm text-muted-foreground"><span className="font-medium text-navy">Service areas:</span> {primary.serviceCategories.join(", ")}</p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <FavoriteButton targetType="PROVIDER" targetId={data.user.id} label={data.user.name ?? "this provider"} variant="labeled" />
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/providers/${data.user.id}/reviews`}>Reviews & ratings</Link>
                  </Button>
                  {primary?.portfolioUrl ? (
                    <Button size="sm" variant="outline" asChild>
                      <a href={primary.portfolioUrl} target="_blank" rel="noreferrer">Portfolio</a>
                    </Button>
                  ) : null}
                  {primary?.profileUrl ? (
                    <Button size="sm" variant="outline" asChild>
                      <a href={primary.profileUrl} target="_blank" rel="noreferrer">External profile</a>
                    </Button>
                  ) : null}
                </div>
                {!data.verified && !hasListings ? (
                  <p className="text-sm text-muted-foreground">This provider has no verified profile or public listings yet.</p>
                ) : null}
              </CardContent>
            </Card>

            {portfolioImages.length > 0 ? (
              <Card>
                <CardContent className="space-y-3 p-6">
                  <h2 className="text-lg font-semibold text-navy">Portfolio</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {portfolioImages.map((img) => (
                      <Link key={img.id} href={`/services/${img.serviceSlug}`} className="overflow-hidden rounded-xl border border-border">
                        
                        <img src={img.url} alt={img.altText ?? img.title} className="aspect-[4/3] w-full object-cover" />
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {data.services.length > 0 ? (
              <Card>
                <CardContent className="space-y-3 p-6">
                  <h2 className="text-lg font-semibold text-navy">Services</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {data.services.map((s) => (
                      <Link key={s.id} href={`/services/${s.slug}`} className="rounded-xl border border-border p-4 transition-shadow hover:shadow-md">
                        <p className="font-medium text-navy">{s.title}</p>
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{s.description}</p>
                        <p className="mt-2 text-sm font-semibold text-navy">{money(s.priceCents, s.currency)}</p>
                        <p className="text-xs text-muted-foreground">{s.deliveryTimeDays} day delivery{s.locationCity ? ` · ${s.locationCity}` : ""}{s.category ? ` · ${s.category.name}` : ""}</p>
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {data.appointmentServices.length > 0 ? (
              <Card>
                <CardContent className="space-y-3 p-6">
                  <h2 className="text-lg font-semibold text-navy">Appointment services</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {data.appointmentServices.map((s) => (
                      <Link key={s.id} href={`/appointments/${s.id}`} className="rounded-xl border border-border p-4 transition-shadow hover:shadow-md">
                        {s.imageUrl ? <img src={s.imageUrl} alt="" className="mb-3 aspect-[16/9] w-full rounded-lg object-cover" /> : null}
                        <p className="font-medium text-navy">{s.title}</p>
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{s.description}</p>
                        <p className="mt-2 text-sm font-semibold text-navy">{money(s.priceMinor, s.currency)}</p>
                        <p className="text-xs text-muted-foreground">{s.durationMin} min · {s.mode}{s.locationLabel ? ` · ${s.locationLabel}` : ""}</p>
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {data.products.length > 0 ? (
              <Card>
                <CardContent className="space-y-3 p-6">
                  <h2 className="text-lg font-semibold text-navy">Products</h2>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {data.products.map((p) => (
                      <Link key={p.id} href={`/products/${p.id}`} className="rounded-xl border border-border p-4 transition-shadow hover:shadow-md">
                        <p className="font-medium text-navy">{p.title}</p>
                        <p className="mt-1 text-sm font-semibold text-navy">{money(p.priceCents, p.currency)}</p>
                        <p className="text-xs text-muted-foreground">{p.stockQuantity > 0 ? `${p.stockQuantity} in stock` : "Out of stock"}</p>
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {data.reviews.recent.length > 0 ? (
              <Card>
                <CardContent className="space-y-3 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-navy">Recent reviews</h2>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/providers/${data.user.id}/reviews`}>All reviews</Link>
                    </Button>
                  </div>
                  {data.reviews.recent.map((r) => (
                    <div key={r.id} className="rounded-xl border border-border p-4">
                      <p className="text-sm font-medium text-navy">{r.reviewer.name ?? "Customer"} · {r.rating}/5 <VerifiedTransactionBadge sourceKind={r.sourceKind} verifiedTransaction={r.verifiedTransaction} /></p>
                      <p className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</p>
                      {r.comment ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{r.comment}</p> : null}
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </>
        ) : null}
      </div>
      <SiteFooter />
    </main>
  );
}
