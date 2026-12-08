import Link from "next/link";
import type { ReactNode } from "react";
import { APP } from "@skillbridge/constants";

interface AuthShellProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthShell({ eyebrow, title, description, children, footer }: AuthShellProps): React.JSX.Element {
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.10),_transparent_50%),linear-gradient(to_bottom,_#f8fafc,_#eef4ff)]">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="group inline-flex items-center gap-3">
            <span className="bg-navy text-primary-foreground flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold shadow-sm">
              SB
            </span>
            <span className="text-navy text-lg font-semibold tracking-tight">{APP.name}</span>
          </Link>
          <p className="text-muted-foreground hidden text-sm sm:block">Services, products, projects, and appointments in one place.</p>
        </header>

        <div className="grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <section className="max-w-xl">
            <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.22em]">{eyebrow}</p>
            <h1 className="text-navy mt-4 text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
            <p className="text-muted-foreground mt-5 max-w-lg text-base leading-7 sm:text-lg">{description}</p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="bg-card/70 rounded-2xl border p-4 shadow-sm backdrop-blur">
                <p className="text-navy text-sm font-semibold">Secure by default</p>
                <p className="text-muted-foreground mt-1 text-sm leading-6">Protected sessions, role-aware access, and careful account handling.</p>
              </div>
              <div className="bg-card/70 rounded-2xl border p-4 shadow-sm backdrop-blur">
                <p className="text-navy text-sm font-semibold">Built for real work</p>
                <p className="text-muted-foreground mt-1 text-sm leading-6">A clear, professional experience for customers, freelancers, sellers, providers, and teams.</p>
              </div>
            </div>
          </section>

          <section className="w-full max-w-md justify-self-center lg:justify-self-end">
            <div className="bg-card rounded-2xl border p-6 shadow-[0_20px_60px_-20px_rgba(20,33,61,0.25)] sm:p-8">
              {children}
              <div className="text-muted-foreground mt-6 text-sm">{footer}</div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
