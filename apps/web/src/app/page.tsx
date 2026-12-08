import Link from "next/link";
import { APP } from "@skillbridge/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const categories = [
  { title: "Services", desc: "Find skilled professionals for digital and local work.", href: "/services", cta: "Browse services" },
  { title: "Projects", desc: "Post work, receive proposals, and hire with confidence.", href: "/projects", cta: "Explore projects" },
  { title: "Products", desc: "Buy and sell products from trusted marketplace sellers.", href: "/products", cta: "Shop products" },
  { title: "Appointments", desc: "Book sessions with providers on real availability.", href: "/appointments", cta: "Book appointments" },
  { title: "Local Businesses", desc: "Discover verified local businesses and service providers.", href: "/local-businesses", cta: "Find businesses" },
];

const steps = [
  { step: "01", title: "Discover", desc: "Search services, projects, products, appointments, and local businesses in one place." },
  { step: "02", title: "Connect", desc: "Message, book, order, or propose with clear workflows and role-aware access." },
  { step: "03", title: "Get it done", desc: "Track work, payments, and outcomes through transparent dashboards." },
];

export default function HomePage(): React.JSX.Element {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />

      <section className="border-b border-border bg-[linear-gradient(180deg,#ffffff_0%,#f6f8fb_100%)]">
        <div className="container-page grid gap-10 py-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-20">
          <div>
            <p className="inline-flex rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">
              Bangladesh-first, built for global scale
            </p>
            <h1 className="mt-5 max-w-3xl text-4xl font-bold tracking-tight text-navy sm:text-5xl lg:text-6xl">
              Everything you need, <span className="text-electric-blue">all in one place.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              {APP.name} brings services, projects, products, appointments, and local business discovery into one trusted marketplace for customers, freelancers, sellers, providers, and teams.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" asChild><Link href="/register">Create an account</Link></Button>
              <Button size="lg" variant="outline" asChild><Link href="/services">Explore marketplace</Link></Button>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <span>Services</span><span className="text-border">•</span>
              <span>Projects</span><span className="text-border">•</span>
              <span>Products</span><span className="text-border">•</span>
              <span>Appointments</span><span className="text-border">•</span>
              <span>Local businesses</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="sm:col-span-2">
              <CardContent className="p-6">
                <p className="text-sm font-semibold text-navy">One platform, multiple ways to work</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">Hire a freelancer, post a project, order a product, book an appointment, or find a local business without switching platforms.</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <p className="text-sm font-semibold text-navy">For customers</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">Discover trusted providers and manage orders, bookings, and conversations.</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <p className="text-sm font-semibold text-navy">For providers & teams</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">Offer services, sell products, manage appointments, and grow with business tools.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <section id="categories" className="container-page py-14 sm:py-16">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-electric-blue">Marketplace</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Built for every kind of need</h2>
          <p className="mt-3 text-base leading-7 text-muted-foreground">Explore the core areas of SkillBridge. Each area uses real platform workflows and account-aware actions.</p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {categories.map((c) => (
            <Card key={c.title} className="h-full transition-shadow hover:shadow-md">
              <CardContent className="flex h-full flex-col p-5">
                <p className="text-base font-semibold text-navy">{c.title}</p>
                <p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{c.desc}</p>
                <Link href={c.href} className="mt-4 inline-flex text-sm font-medium text-electric-blue hover:underline">
                  {c.cta}
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="border-y border-border bg-white">
        <div className="container-page py-14 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-electric-blue">How it works</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Simple, transparent, and practical</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {steps.map((s) => (
              <div key={s.step} className="rounded-2xl border border-border bg-background p-6">
                <p className="text-sm font-semibold text-electric-blue">{s.step}</p>
                <h3 className="mt-3 text-lg font-semibold text-navy">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-14 sm:py-16">
        <div className="rounded-3xl border border-border bg-navy px-6 py-10 text-white sm:px-10">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-200">Ready to start</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Build, buy, book, or hire on SkillBridge.</h2>
            <p className="mt-3 text-sm leading-7 text-blue-100 sm:text-base">Create an account to access the right dashboard for your role and start using the marketplace.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button size="lg" asChild className="bg-white text-navy hover:bg-blue-50"><Link href="/register">Get started</Link></Button>
              <Button size="lg" variant="outline" asChild className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"><Link href="/login">Sign in</Link></Button>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
