import Link from "next/link";
import { APP } from "@skillbridge/constants";

const groups = [
  { title: "Marketplace", links: [
    { href: "/services", label: "Services" },
    { href: "/projects", label: "Projects" },
    { href: "/products", label: "Products" },
    { href: "/appointments", label: "Appointments" },
    { href: "/local", label: "Local businesses" },
  ]},
  { title: "Company", links: [
    { href: "/#how-it-works", label: "How it works" },
    { href: "/#categories", label: "Categories" },
    { href: "/register", label: "Create account" },
    { href: "/login", label: "Sign in" },
    { href: "/demo", label: "Test Mode Demo" },
  ]},
];

export function SiteFooter(): React.JSX.Element {
  return (
    <footer className="border-t border-border bg-white">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-sm font-bold text-white">SB</span>
            <span className="text-navy text-lg font-bold tracking-tight">{APP.name}</span>
          </div>
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">
            A Bangladesh-first marketplace for services, projects, products, appointments, and local businesses.
          </p>
        </div>
        {groups.map((g) => (
          <div key={g.title}>
            <p className="text-sm font-semibold text-navy">{g.title}</p>
            <ul className="mt-4 space-y-2.5">
              {g.links.map((l) => (
                <li key={l.href}><Link href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-navy">{l.label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="container-page flex flex-col gap-3 py-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {APP.name}. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="transition-colors hover:text-navy">Terms</Link>
            <Link href="/privacy" className="transition-colors hover:text-navy">Privacy</Link>
            <span className="hidden sm:inline">Built for trusted local and global work.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
