import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page flex min-h-[60vh] items-center py-16">
        <div className="max-w-xl">
          <p className="section-kicker">404</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Page not found</h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">The page you’re looking for doesn’t exist or may have been moved. Check the URL or use the navigation to continue.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild><Link href="/">Go to homepage</Link></Button>
            <Button variant="outline" asChild><Link href="/services">Browse services</Link></Button>
          </div>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
