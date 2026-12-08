"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="min-h-screen bg-background flex items-center">
      <div className="container-page py-16">
        <div className="max-w-xl rounded-2xl border border-border bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Something went wrong</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">We couldn’t load this page</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">An unexpected error occurred. You can try again. If the problem continues, return to the homepage.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => reset()}>Try again</Button>
            <Button variant="outline" asChild><a href="/">Go to homepage</a></Button>
          </div>
        </div>
      </div>
    </main>
  );
}
