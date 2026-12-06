"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getServiceBySlug } from "@/lib/marketplace/client";
import type { Service } from "@/lib/marketplace/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void getServiceBySlug(slug)
      .then((s) => { if (!cancelled) setService(s); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Service not found"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug]);

  if (loading) {
    return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6"><div className="bg-card animate-pulse rounded-xl border p-8"><div className="bg-muted h-8 w-2/3 rounded" /><div className="bg-muted mt-4 h-4 w-full rounded" /><div className="bg-muted mt-2 h-4 w-5/6 rounded" /></div></main>;
  }

  if (error || !service) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Alert variant="destructive">{error ?? "Service not found"}</Alert>
        <div className="mt-4"><Button variant="outline" asChild><Link href="/services">Back to services</Link></Button></div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#eef4ff_100%)]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center gap-2 text-sm">
          <Link href="/services" className="text-muted-foreground hover:text-navy">Services</Link>
          <span className="text-muted-foreground">/</span>
          <Link href={`/categories/${service.category.slug}`} className="text-muted-foreground hover:text-navy">{service.category.name}</Link>
          <span className="text-muted-foreground">/</span>
          <span className="text-navy font-medium">{service.title}</span>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1.4fr_0.9fr]">
          <div className="space-y-6">
            <div className="bg-muted overflow-hidden rounded-2xl border">
              {service.images[0] ? (
                <img src={service.images[0].url} alt={service.images[0].altText ?? service.title} className="aspect-[16/9] w-full object-cover" />
              ) : (
                <div className="from-navy/10 to-electric-blue/10 text-muted-foreground flex aspect-[16/9] items-center justify-center bg-gradient-to-br">No image provided</div>
              )}
            </div>

            {service.images.length > 1 ? (
              <div className="grid grid-cols-4 gap-3">
                {service.images.slice(1, 5).map((img) => (
                  <img key={img.id} src={img.url} alt={img.altText ?? service.title} className="aspect-[4/3] w-full rounded-lg border object-cover" loading="lazy" />
                ))}
              </div>
            ) : null}

            <Card>
              <CardContent className="p-6 sm:p-8">
                <div className="mb-4 flex flex-wrap gap-2">
                  <span className="bg-navy/5 text-navy rounded-full px-3 py-1 text-xs font-semibold">{service.type === "DIGITAL" ? "Digital service" : "Physical service"}</span>
                  <span className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-xs font-medium">{service.deliveryMode.toLowerCase()}</span>
                  <span className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-xs font-medium">{service.category.name}</span>
                </div>
                <h1 className="text-navy text-3xl font-bold tracking-tight sm:text-4xl">{service.title}</h1>
                <p className="text-muted-foreground mt-5 whitespace-pre-line text-sm leading-7 sm:text-base">{service.description}</p>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="sticky top-6">
              <CardContent className="space-y-5 p-6">
                <div>
                  <p className="text-muted-foreground text-sm">Starting at</p>
                  <p className="text-navy mt-1 text-3xl font-bold">{formatPrice(service.priceCents, service.currency)}</p>
                </div>
                <div className="space-y-3 border-t pt-4 text-sm">
                  <div className="flex justify-between gap-4"><span className="text-muted-foreground">Delivery time</span><span className="text-navy font-medium">{service.deliveryTimeDays} day{service.deliveryTimeDays === 1 ? "" : "s"}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted-foreground">Delivery mode</span><span className="text-navy font-medium capitalize">{service.deliveryMode.toLowerCase()}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted-foreground">Location</span><span className="text-navy font-medium">{[service.locationCity, service.locationCountry].filter(Boolean).join(", ") || "Remote / not specified"}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted-foreground">Freelancer</span><span className="text-navy font-medium">{service.owner.name ?? "SkillBridge freelancer"}</span></div>
                </div>
                {service.locationNotes ? <p className="bg-muted text-muted-foreground rounded-lg p-3 text-sm leading-6">{service.locationNotes}</p> : null}
                <div className="space-y-2 pt-2">
                  <Button className="w-full" asChild><Link href="/register">Get started</Link></Button>
                  <p className="text-muted-foreground text-center text-xs">Bookings and messaging arrive in later phases.</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </main>
  );
}
