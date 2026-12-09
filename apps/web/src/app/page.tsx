"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { APP } from "@skillbridge/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ServiceCard } from "@/components/marketplace/service-card";
import { listCategories, listServices } from "@/lib/marketplace/client";
import type { Service, ServiceCategory } from "@/lib/marketplace/types";

const iconForCategory = (name: string): string => {
  const n = name.toLowerCase();
  if (n.includes("design")) return "✦";
  if (n.includes("develop") || n.includes("tech") || n.includes("web")) return "⌘";
  if (n.includes("market")) return "↗";
  if (n.includes("writ") || n.includes("content")) return "¶";
  if (n.includes("home") || n.includes("repair")) return "⌂";
  if (n.includes("health") || n.includes("beauty")) return "◎";
  if (n.includes("tutor") || n.includes("education")) return "◈";
  if (n.includes("business")) return "▣";
  return "◆";
};

const steps = [
  { step: "01", title: "Discover the right fit", desc: "Search services, explore categories, and compare real listings with clear pricing and delivery details." },
  { step: "02", title: "Connect with confidence", desc: "Book, message, or order through role-aware flows designed for customers, providers, and teams." },
  { step: "03", title: "Track work to completion", desc: "Manage orders, appointments, and updates from dashboards built for real marketplace workflows." },
];

const trustPoints = [
  { title: "Built for real workflows", desc: "Services, projects, products, appointments, and local businesses live in one connected platform." },
  { title: "Role-aware access", desc: "Customers, freelancers, sellers, providers, businesses, and admins each get the right workspace." },
  { title: "Clear next actions", desc: "From discovery to booking and order management, the path stays visible and practical." },
];

export default function HomePage(): React.JSX.Element {
  const router = useRouter();
  const { user, status: authStatus } = useAuth();
  const isAuthLoading = authStatus === "loading";
  const [q, setQ] = useState("");
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [featured, setFeatured] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [cats, services] = await Promise.all([
          listCategories().catch(() => [] as ServiceCategory[]),
          listServices({ limit: "4", sort: "newest", page: "1" }).catch(() => ({ items: [], total: 0, page: 1, limit: 4 })),
        ]);
        if (!mounted) return;
        setCategories(Array.isArray(cats) ? cats.slice(0, 8) : []);
        setFeatured(Array.isArray(services.items) ? services.items.slice(0, 4) : []);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    router.push(query ? `/services?q=${encodeURIComponent(query)}` : "/services");
  };

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border bg-[radial-gradient(ellipse_80%_60%_at_70%_20%,rgba(37,99,235,0.10),transparent_60%),linear-gradient(180deg,#ffffff_0%,#f8fafc_100%)]">
        <div className="container-page grid gap-10 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-20">
          <div className="relative z-10">
            <p className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/80 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              A trusted marketplace for Bangladesh
            </p>
            <h1 className="mt-6 max-w-3xl text-4xl font-bold tracking-tight text-navy sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06]">
              Find the right help.
              <span className="block text-electric-blue">Get real work done.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              {APP.name} connects people with services, projects, products, appointments, and local businesses — in one professional marketplace built for trust and action.
            </p>

            <form onSubmit={onSearch} className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <label htmlFor="home-search" className="sr-only">Search services</label>
                <div className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                </div>
                <Input id="home-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What service do you need?" className="h-12 rounded-xl pl-11 pr-4 bg-white shadow-sm" />
              </div>
              <Button type="submit" size="lg" className="h-12 rounded-xl px-6">Search services</Button>
            </form>

            <div className="mt-5 flex flex-wrap gap-3">
              <Button size="lg" asChild className="rounded-xl"><Link href="/services">Explore services</Link></Button>
              {isAuthLoading ? (
                <div className="h-11 w-40 animate-pulse rounded-xl bg-slate-100" aria-label="Loading session" />
              ) : user ? (
                <Button size="lg" variant="outline" asChild className="rounded-xl bg-white/70"><Link href="/dashboard">Go to dashboard</Link></Button>
              ) : (
                <Button size="lg" variant="outline" asChild className="rounded-xl bg-white/70"><Link href="/register">Become a provider</Link></Button>
              )}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <span className="font-medium text-navy">Popular:</span>
              <Link href="/services" className="hover:text-navy transition-colors">Services</Link>
              <Link href="/products" className="hover:text-navy transition-colors">Products</Link>
              <Link href="/appointments" className="hover:text-navy transition-colors">Appointments</Link>
              <Link href="/local" className="hover:text-navy transition-colors">Local businesses</Link>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-4 -z-0 rounded-[2rem] bg-gradient-to-br from-blue-100/60 via-white to-emerald-50/50 blur-2xl" />
            <div className="relative grid gap-4 sm:grid-cols-2">
              <Card className="sm:col-span-2 border-slate-200/80 bg-white/90 shadow-lg backdrop-blur">
                <CardContent className="p-6 sm:p-7">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-navy">One marketplace, many ways to work</p>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">From hiring a freelancer to booking a local provider, SkillBridge keeps the experience clear and professional.</p>
                    </div>
                    <div className="hidden sm:flex h-11 w-11 items-center justify-center rounded-2xl bg-navy text-white text-sm font-bold shadow-sm">SB</div>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[
                      { label: "Services", href: "/services" },
                      { label: "Projects", href: "/projects" },
                      { label: "Products", href: "/products" },
                      { label: "Appointments", href: "/appointments" },
                      { label: "Local businesses", href: "/local" },
                      { label: "Dashboards", href: "/dashboard" },
                    ].map((item) => (
                      <Link key={item.label} href={item.href} className="rounded-xl border border-border bg-slate-50/80 px-3 py-3 text-sm font-medium text-navy transition-colors hover:border-blue-200 hover:bg-blue-50/50 hover:text-electric-blue">
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
              <Card className="bg-white/90 backdrop-blur">
                <CardContent className="p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-electric-blue">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  </div>
                  <p className="mt-4 text-sm font-semibold text-navy">For customers</p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">Discover providers, compare options, and manage bookings and orders in one place.</p>
                </CardContent>
              </Card>
              <Card className="bg-white/90 backdrop-blur">
                <CardContent className="p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                  </div>
                  <p className="mt-4 text-sm font-semibold text-navy">For providers & teams</p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">Offer services, manage work, and grow with business-ready tools and dashboards.</p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section id="categories" className="container-page py-14 sm:py-18">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="section-kicker">Categories</p>
            <h2 className="section-title">Explore by what you need</h2>
            <p className="section-desc">Browse real marketplace categories and jump straight into relevant services.</p>
          </div>
          <Link href="/services" className="text-sm font-medium text-electric-blue hover:text-primary">View all services <span aria-hidden="true">→</span></Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(categories.length > 0 ? categories : []).map((c) => (
            <Link key={c.id} href={`/categories/${c.slug}`} className="group rounded-2xl border border-border bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-lg text-electric-blue">{iconForCategory(c.name)}</div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">Category</span>
              </div>
              <p className="mt-4 text-base font-semibold text-navy group-hover:text-electric-blue">{c.name}</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground line-clamp-2">{c.description || "Explore services in this category."}</p>
            </Link>
          ))}
          {!loading && categories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-slate-50 p-6 text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">
              Categories will appear here when they are available. You can still <Link href="/services" className="font-medium text-electric-blue hover:underline">browse all services</Link>.
            </div>
          ) : null}
          {loading && categories.length === 0 ? Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl border border-border bg-white" />
          )) : null}
        </div>
      </section>

      {/* Featured services */}
      <section className="border-y border-border bg-slate-50/70">
        <div className="container-page py-14 sm:py-18">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="section-kicker">Featured services</p>
              <h2 className="section-title">Real services from the marketplace</h2>
              <p className="section-desc">Discover recently listed services from real providers. Explore details, pricing, and delivery before you take action.</p>
            </div>
            <Button variant="outline" asChild className="w-fit"><Link href="/services">View all services</Link></Button>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {featured.map((s) => <ServiceCard key={s.id} service={s} />)}
            {!loading && featured.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-white p-8 text-center sm:col-span-2 xl:col-span-4">
                <p className="font-semibold text-navy">No services to show yet</p>
                <p className="mt-2 text-sm text-muted-foreground">When services are published, they will appear here. You can also explore projects and local businesses.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button asChild><Link href="/projects">Explore projects</Link></Button>
                  <Button variant="outline" asChild><Link href="/local">Find local businesses</Link></Button>
                </div>
              </div>
            ) : null}
            {loading && featured.length === 0 ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-80 animate-pulse rounded-2xl border border-border bg-white" />
            )) : null}
          </div>
        </div>
      </section>

      {/* Trust / why */}
      <section className="container-page py-14 sm:py-18">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div>
            <p className="section-kicker">Why SkillBridge</p>
            <h2 className="section-title">A marketplace designed for trust and clarity</h2>
            <p className="section-desc">Professional workflows, clear navigation, and role-based experiences help people move from discovery to action with confidence.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {isAuthLoading ? <div className="h-10 w-36 animate-pulse rounded-lg bg-slate-100" aria-label="Loading session" /> : user ? <Button asChild><Link href="/dashboard">Open dashboard</Link></Button> : <Button asChild><Link href="/register">Create an account</Link></Button>}
              <Button variant="outline" asChild><Link href="/services">Browse marketplace</Link></Button>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {trustPoints.map((point) => (
              <div key={point.title} className="rounded-2xl border border-border bg-white p-5 shadow-sm">
                <div className="h-9 w-9 rounded-xl bg-blue-50 flex items-center justify-center text-electric-blue">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m5 12 4 4 10-10"/></svg>
                </div>
                <p className="mt-4 text-sm font-semibold text-navy">{point.title}</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{point.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-y border-border bg-white">
        <div className="container-page py-14 sm:py-18">
          <div className="max-w-2xl">
            <p className="section-kicker">How it works</p>
            <h2 className="section-title">Simple, transparent, and practical</h2>
            <p className="section-desc">A clear path from discovery to delivery.</p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {steps.map((s) => (
              <div key={s.step} className="relative rounded-2xl border border-border bg-slate-50/60 p-6">
                <p className="text-sm font-semibold text-electric-blue">{s.step}</p>
                <h3 className="mt-3 text-lg font-semibold text-navy">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="container-page py-14 sm:py-18">
        <div className="relative overflow-hidden rounded-3xl border border-navy/10 bg-navy px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-electric-blue/20 blur-3xl" />
          <div className="absolute -bottom-16 left-1/3 h-48 w-48 rounded-full bg-emerald-400/10 blur-3xl" />
          <div className="relative max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-200">Ready when you are</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Build, buy, book, or hire on {APP.name}.</h2>
            <p className="mt-3 text-sm leading-7 text-blue-100 sm:text-base">Create an account to access the right dashboard for your role and start using the marketplace with confidence.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              {isAuthLoading ? <div className="h-11 w-32 animate-pulse rounded-xl bg-white/20" aria-label="Loading session" /> : user ? <Button size="lg" asChild className="bg-white text-navy hover:bg-blue-50"><Link href="/dashboard">Open dashboard</Link></Button> : <Button size="lg" asChild className="bg-white text-navy hover:bg-blue-50"><Link href="/register">Get started</Link></Button>}
              <Button size="lg" variant="outline" asChild className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white"><Link href="/services">Explore services</Link></Button>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
