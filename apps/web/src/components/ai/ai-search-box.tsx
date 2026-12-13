"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AiSearchFilters = {
  q?: string;
  category?: string;
  city?: string;
  type?: string;
  deliveryMode?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
};

/**
 * AI-03 natural-language search entry point. Rendered ONLY when the build
 * flag NEXT_PUBLIC_AI_ENABLED=true (default off): the box asks the backend
 * to extract validated filters, then navigates to the normal filtered
 * listing so results always come from the existing search path.
 */
export function AiSearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (process.env.NEXT_PUBLIC_AI_ENABLED !== "true") return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = query.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: text }) });
      const data = (await res.json().catch(() => null)) as { filters?: AiSearchFilters; message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "AI search is unavailable right now.");
      const params = new URLSearchParams();
      const f = data?.filters ?? {};
      if (f.q) params.set("q", f.q);
      if (f.category) params.set("category", f.category);
      if (f.city) params.set("city", f.city);
      if (f.type) params.set("type", f.type);
      if (f.deliveryMode) params.set("deliveryMode", f.deliveryMode);
      if (f.minPriceCents !== undefined) params.set("minPrice", String(f.minPriceCents));
      if (f.maxPriceCents !== undefined) params.set("maxPrice", String(f.maxPriceCents));
      router.push(params.toString() ? `${pathname}?${params.toString()}` : pathname);
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI search is unavailable right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <form onSubmit={submit} className="space-y-2">
          <Label htmlFor="ai-search-query">Describe what you need</Label>
          <Input id="ai-search-query" placeholder="e.g. weekend wedding photographer in Dhaka under 20000" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={300} />
          <Button type="submit" className="w-full" disabled={busy || !query.trim()}>{busy ? "Searching…" : "AI search"}</Button>
        </form>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <p className="text-xs text-muted-foreground">AI turns your description into filters you can edit below. Results always come from the normal marketplace search.</p>
      </CardContent>
    </Card>
  );
}
