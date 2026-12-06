import { APP } from "@skillbridge/constants";
import { Button } from "@/components/ui/button";

export default function HomePage(): React.JSX.Element {
  return (
    <main className="flex min-h-screen flex-col">
      <header className="border-border bg-card border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
          <span className="text-navy text-lg font-bold tracking-tight">{APP.name}</span>
          <nav aria-label="Main navigation" className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <a href="#mission">Our mission</a>
            </Button>
          </nav>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-24">
        <p className="text-electric-blue mb-4 text-sm font-semibold uppercase tracking-[0.2em]">
          Professional services marketplace
        </p>
        <h1 className="text-navy max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
          {APP.tagline}
        </h1>
        <p className="text-muted-foreground mt-6 max-w-2xl text-lg leading-relaxed">
          SkillBridge is laying the foundation for a trusted way to discover and work with
          professionals. More details will be shared here as the platform takes shape.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button size="lg" asChild>
            <a href="#mission">Learn more</a>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <a href="http://localhost:3001/api/docs" rel="noreferrer">
              API documentation
            </a>
          </Button>
        </div>
      </section>

      <section id="mission" className="border-border bg-card border-t">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-navy text-2xl font-semibold">Our mission</h2>
          <p className="text-muted-foreground mt-3 max-w-2xl leading-relaxed">
            Build a reliable bridge between clients and skilled professionals, starting with
            Bangladesh and designed to scale globally.
          </p>
        </div>
      </section>

      <footer className="border-border border-t">
        <div className="text-muted-foreground mx-auto max-w-6xl px-6 py-8 text-sm">
          © {new Date().getFullYear()} {APP.name}. All rights reserved.
        </div>
      </footer>
    </main>
  );
}
