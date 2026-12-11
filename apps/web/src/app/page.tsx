"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { APP } from "@skillbridge/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ServiceCard } from "@/components/marketplace/service-card";
import { listCategories, listServices } from "@/lib/marketplace/client";
import type { Service, ServiceCategory } from "@/lib/marketplace/types";

const steps = [
  { step: "01", title: "Find it", desc: "Search services and categories. Compare price and delivery time before you commit." },
  { step: "02", title: "Book or order", desc: "Book a service or appointment, send a proposal on a project, or order a product. Messages stay in one thread." },
  { step: "03", title: "Track it to done", desc: "Bookings, orders, and appointments update in your dashboard until the work is finished." },
];

const trustPoints = [
  { title: "Book services and appointments", desc: "Search local and remote services, pick a time slot, and pay in SkillBridge. Providers confirm, reschedule, or complete from their own dashboard." },
  { title: "Hire for a project", desc: "Post a project, compare freelancer proposals, and manage the contract and delivery in one place." },
  { title: "Buy from local sellers", desc: "Order products from Bangladeshi sellers and local businesses, and follow each order from payment to delivery." },
];

const heroLinks = [
  { label: "Services", href: "/services" },
  { label: "Projects", href: "/projects" },
  { label: "Products", href: "/products" },
  { label: "Appointments", href: "/appointments" },
  { label: "Local businesses", href: "/local" },
  { label: "Dashboards", href: "/dashboard" },
];

export default function HomePage(): React.JSX.Element {
  const router = useRouter();
  const { user, status: authStatus } = useAuth();
  const isAuthLoading = authStatus === "loading";
  const [q, setQ] = useState("");
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [featured, setFeatured] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadHomeData = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const [catsResult, servicesResult] = await Promise.allSettled([
      listCategories(),
      listServices({ limit: "4", sort: "newest", page: "1" }),
    ]);
    if (catsResult.status === "fulfilled") {
      setCategories(Array.isArray(catsResult.value) ? catsResult.value.slice(0, 8) : []);
    } else {
      setLoadFailed(true);
    }
    if (servicesResult.status === "fulfilled") {
      setFeatured(Array.isArray(servicesResult.value.items) ? servicesResult.value.items.slice(0, 4) : []);
    } else {
      setLoadFailed(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    router.push(query ? `/services?q=${encodeURIComponent(query)}` : "/services");
  };

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />

      {/* Hero */}
      <section className="border-b border-border bg-white">
        <div className="container-page grid gap-10 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-20">
          <div>
            <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-navy sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06]">
              Find the right help.
              <span className="block">Get real work done.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              {APP.name} is a marketplace for Bangladesh. Hire freelancers, book local providers and appointments, buy products, and post projects — all from one account.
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

            <div className="mt-5">
              {isAuthLoading ? (
                <div className="h-11 w-40 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" aria-label="Loading session" />
              ) : user ? (
                <Button size="lg" variant="outline" asChild className="rounded-xl"><Link href="/dashboard">Go to dashboard</Link></Button>
              ) : (
                <Button size="lg" variant="outline" asChild className="rounded-xl"><Link href="/register">Become a provider</Link></Button>
              )}
            </div>
          </div>

          <div>
            <h2 className="text-lg font-semibold text-navy">What you can do here</h2>
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {heroLinks.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className="flex items-center justify-between py-3.5 text-base font-medium text-navy transition-colors hover:text-electric-blue">
                    {item.label}
                    <span aria-hidden="true" className="text-muted-foreground">→</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Customers search, book, and track orders. Providers list services, set their hours, and manage work from one dashboard.
            </p>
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
          <Link href="/services" className="text-sm font-medium text-electric-blue hover:text-primary">View all services</Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(categories.length > 0 ? categories : []).map((c) => (
            <Link key={c.id} href={`/categories/${c.slug}`} className="group rounded-2xl border border-border bg-white p-5 transition-colors hover:border-blue-300">
              <p className="text-base font-semibold text-navy group-hover:text-electric-blue">{c.name}</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground line-clamp-2">{c.description || "Explore services in this category."}</p>
            </Link>
          ))}
          {!loading && loadFailed && categories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-slate-50 p-6 text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">
              Categories couldn&apos;t be loaded right now. <button type="button" onClick={() => void loadHomeData()} className="font-medium text-electric-blue hover:underline">Try again</button> or <Link href="/services" className="font-medium text-electric-blue hover:underline">browse all services</Link>.
            </div>
          ) : null}
          {!loading && !loadFailed && categories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-slate-50 p-6 text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">
              Categories will appear here when they are available. You can still <Link href="/services" className="font-medium text-electric-blue hover:underline">browse all services</Link>.
            </div>
          ) : null}
          {loading && categories.length === 0 ? Array.from({ length: 4 }).map((_, i) => (
            /* unslop-anything-ignore decorative-pulse — loading skeleton */
            <div key={i} className="h-36 animate-pulse rounded-2xl border border-border bg-white motion-reduce:animate-none" />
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
            {!loading && loadFailed && featured.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-white p-8 text-center sm:col-span-2 xl:col-span-4">
                <p className="font-semibold text-navy">Services couldn&apos;t be loaded</p>
                <p className="mt-2 text-sm text-muted-foreground">The marketplace didn&apos;t respond just now. Try again, or head straight to projects and local businesses.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button variant="outline" onClick={() => void loadHomeData()}>Try again</Button>
                  <Button asChild><Link href="/projects">Explore projects</Link></Button>
                  <Button variant="outline" asChild><Link href="/local">Find local businesses</Link></Button>
                </div>
              </div>
            ) : null}
            {!loading && !loadFailed && featured.length === 0 ? (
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
              /* unslop-anything-ignore decorative-pulse — loading skeleton */
              <div key={i} className="h-80 animate-pulse rounded-2xl border border-border bg-white motion-reduce:animate-none" />
            )) : null}
          </div>
        </div>
      </section>

      {/* Trust / why */}
      <section className="container-page py-14 sm:py-18">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div>
            <p className="section-kicker">Why SkillBridge</p>
            <h2 className="section-title">What you can do here</h2>
            <p className="section-desc">One account covers buying, selling, booking, and hiring. Each role gets its own dashboard for the work it does.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {isAuthLoading ? <div className="h-10 w-36 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" aria-label="Loading session" /> : user ? <Button asChild><Link href="/dashboard">Open dashboard</Link></Button> : <Button asChild><Link href="/register">Create an account</Link></Button>}
              <Button variant="outline" asChild><Link href="/services">Browse marketplace</Link></Button>
            </div>
          </div>
          <div className="grid gap-8 sm:grid-cols-3">
            {trustPoints.map((point) => (
              <div key={point.title} className="border-t-2 border-border pt-4">
                <h3 className="text-sm font-semibold text-navy">{point.title}</h3>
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
        <div className="rounded-3xl bg-navy px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Build, buy, book, or hire on {APP.name}.</h2>
            <p className="mt-3 text-sm leading-7 text-blue-100 sm:text-base">Create an account to post a project, offer a service, or set up your seller and provider dashboards.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              {/* unslop-anything-ignore decorative-pulse — loading skeleton */}
              {isAuthLoading ? <div className="h-11 w-32 animate-pulse rounded-xl bg-white/20 motion-reduce:animate-none" aria-label="Loading session" /> : user ? <Button size="lg" asChild className="bg-white text-navy hover:bg-blue-50"><Link href="/dashboard">Open dashboard</Link></Button> : <Button size="lg" asChild className="bg-white text-navy hover:bg-blue-50"><Link href="/register">Get started</Link></Button>}
              <Button size="lg" variant="outline" asChild className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white"><Link href="/services">Explore services</Link></Button>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
