"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getRelatedServices, getServiceBySlug } from "@/lib/marketplace/client";
import { ServiceCard } from "@/components/marketplace/service-card";
import type { Service } from "@/lib/marketplace/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FavoriteButton } from "@/components/favorite-button";
import { Card, CardContent } from "@/components/ui/card";
import { BookingPanel } from "@/components/booking/booking-panel";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

function formatPrice(priceCents: number, currency: string): string {
  const amount = priceCents / 100;
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export default function ServiceDetailPage(): React.JSX.Element {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [service, setService] = useState<Service | null>(null);
  const [related, setRelated] = useState<Service[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getServiceBySlug(slug)
      .then((res) => { if (!cancelled) setService(res); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Service not found"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    void getRelatedServices(slug)
      .then((items) => { if (!cancelled) setRelated(items); })
      .catch(() => { if (!cancelled) setRelated([]); });
    return () => { cancelled = true; };
  }, [slug]);

  if (loading) {
    return <main className="min-h-screen bg-background"><SiteHeader /><div className="container-page py-8 sm:py-10"><div className="animate-pulse motion-reduce:animate-none space-y-4"><div className="h-4 w-40 rounded bg-muted" /><div className="h-10 w-2/3 rounded bg-muted" /><div className="aspect-[16/9] max-w-4xl rounded-2xl bg-muted" /></div></div><SiteFooter /></main>;
  }
  if (error || !service) {
    return (
      <main className="min-h-screen bg-background"><SiteHeader />
        <div className="container-page py-10 space-y-4">
          <Alert variant="destructive">{error ?? "Service not found"}</Alert>
          <Button variant="outline" asChild><Link href="/services">Back to services</Link></Button>
        </div>
        <SiteFooter />
      </main>
    );
  }

  const image = service.images[0];
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page py-8 sm:py-10">
        <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Link href="/services" className="hover:text-navy">Services</Link>
          <span>/</span>
          <Link href={`/categories/${service.category.slug}`} className="hover:text-navy">{service.category.name}</Link>
          <span>/</span>
          <span className="text-foreground">{service.title}</span>
        </div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <div>
              <p className="section-kicker">{service.category.name}</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{service.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-muted px-3 py-1 font-medium text-foreground">{service.type === "DIGITAL" ? "Digital" : "Physical"}</span>
                <span className="rounded-full bg-muted px-3 py-1 font-medium text-foreground">{service.deliveryMode === "ONSITE" ? "On-site" : service.deliveryMode === "HYBRID" ? "Hybrid" : "Remote"}</span>
                {service.locationCity ? <span className="rounded-full bg-accent-soft px-3 py-1 font-medium text-primary">{service.locationCity}</span> : null}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-muted">
              {image ? (
                <img src={image.url} alt={image.altText ?? service.title} className="aspect-[16/9] w-full object-cover" />
              ) : (
                <div className="flex aspect-[16/9] items-center justify-center bg-gradient-to-br from-muted via-accent-soft/60 to-muted" aria-hidden="true"><span className="font-display text-6xl font-extrabold text-navy/25">{service.title.trim().charAt(0).toUpperCase() || "S"}</span></div>
              )}
            </div>

            <Card>
              <CardContent className="p-6 sm:p-7">
                <h2 className="text-lg font-semibold text-navy">About this service</h2>
                <p className="mt-3 whitespace-pre-line text-sm leading-7 text-muted-foreground">{service.description}</p>

              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-3">
              <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Price</p><p className="mt-2 text-lg font-semibold text-navy">{formatPrice(service.priceCents, service.currency)}</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Delivery</p><p className="mt-2 text-lg font-semibold text-navy">{service.deliveryTimeDays} day{service.deliveryTimeDays === 1 ? "" : "s"}</p></CardContent></Card>
              <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Location</p><p className="mt-2 text-lg font-semibold text-navy">{service.locationCity ?? "Remote / flexible"}</p>{service.locationCountry ? <p className="mt-1 text-sm text-muted-foreground">{service.locationCountry}</p> : null}</CardContent></Card>
            </div>

            {service.areas && service.areas.length > 0 && service.deliveryMode !== "REMOTE" ? (
              <Card><CardContent className="p-6 sm:p-7">
                <h2 className="text-lg font-semibold text-navy">Service coverage</h2>
                <p className="mt-1 text-sm text-muted-foreground">On-site bookings must be inside one of these areas.</p>
                <ul className="mt-3 space-y-2">
                  {service.areas.map((a, i) => (
                    <li key={a.id ?? i} className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <span className="font-medium text-navy">{[a.label, a.city, a.district, a.division, a.country].filter(Boolean).join(" · ") || "Service area"}</span>
                      {a.latitude != null && a.longitude != null ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-primary">{a.radiusKm ? `${a.radiusKm} km radius` : "Coordinates on file"}</span> : null}
                    </li>
                  ))}
                </ul>
              </CardContent></Card>
            ) : null}
          </div>

          <div className="space-y-4">
            <Card className="border-border/80">
              <CardContent className="p-6">
                <p className="text-sm font-medium text-muted-foreground">Starting at</p>
                <p className="mt-1 text-3xl font-bold tracking-tight text-navy">{formatPrice(service.priceCents, service.currency)}</p>
                <p className="mt-2 text-sm text-muted-foreground">{service.deliveryTimeDays} day delivery · {service.type === "DIGITAL" ? "Digital service" : "Physical service"}</p>
                <div className="mt-5 border-t border-border pt-5">
                  <p className="text-sm font-semibold text-navy">Provider</p>
                  <p className="mt-1 text-sm text-muted-foreground">{service.owner.name ?? "Freelancer"}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <FavoriteButton targetType="SERVICE" targetId={service.id} label={service.title} variant="labeled" />
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/providers/${service.owner.id}`}>View public profile</Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/providers/${service.owner.id}/reviews`}>View provider reviews</Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <BookingPanel serviceId={service.id} deliveryMode={service.deliveryMode} hasCoverageAreas={Boolean(service.areas && service.areas.length > 0)} legacyCity={service.locationCity} />
          </div>
        </div>

        {related.length > 0 ? (
          <section className="mt-10" aria-label="Related services">
            <h2 className="text-xl font-semibold text-navy">Similar services</h2>
            <p className="mt-1 text-sm text-muted-foreground">More from {service.category.name}.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {related.map((s) => <ServiceCard key={s.id} service={s} />)}
            </div>
          </section>
        ) : null}
      </div>
      <SiteFooter />
    </main>
  );
}
