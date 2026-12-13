"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { VerifiedTransactionBadge, reviewSourceLabel, type ReviewSourceKind } from "@/components/reviews/verified-transaction-badge";
import { FavoriteButton } from "@/components/favorite-button";

type Product = {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  currency: string;
  stockQuantity: number;
  sellerId?: string;
  sellerProfile?: { id: string; displayName: string; slug: string; status: string } | null;
  images?: Array<{ id: string; url: string; altText: string | null }>;
};
type ProductReview = {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  sourceKind?: ReviewSourceKind | null;
  verifiedTransaction?: boolean | null;
  reviewer: { id: string; name: string | null };
  productOrder: { orderNumber: string } | null;
};

function money(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export default function ProductDetail() {
  const params = useParams<{ productId: string }>();
  const [p, setP] = useState<Product | null>(null);
  const [qty, setQty] = useState("1");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewSummary, setReviewSummary] = useState<{ averageRating: number | null; totalReviews: number } | null>(null);
  const [sellerSummary, setSellerSummary] = useState<{ averageRating: number | null; totalReviews: number } | null>(null);
  const [reviewsFailed, setReviewsFailed] = useState(false);
  const [related, setRelated] = useState<Product[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch(`/api/products/${params.productId}/related?limit=6`, { cache: "no-store" });
        const d = (await r.json().catch(() => null)) as Product[] | { items?: Product[] } | null;
        const items = Array.isArray(d) ? d : d?.items ?? [];
        if (!cancelled) setRelated(items.filter((x) => x.id !== params.productId));
      } catch {
        if (!cancelled) setRelated([]);
      }
    })();
    return () => { cancelled = true; };
  }, [params.productId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const r = await fetch(`/api/products/${params.productId}`, { cache: "no-store" });
        const d = await r.json().catch(() => null);
        if (!r.ok) {
          if (r.status === 404) throw new Error("Product not found.");
          if (r.status === 400) throw new Error("This product link is invalid.");
          throw new Error((d as { message?: string } | null)?.message ?? "Could not load this product.");
        }
        if (!cancelled) setP(d as Product);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Could not load this product.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [params.productId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/reviews/product/${params.productId}`, { cache: "no-store" });
        const d = (await r.json().catch(() => null)) as { items?: ProductReview[]; summary?: { averageRating: number | null; totalReviews: number } } | null;
        if (!r.ok) throw new Error("reviews unavailable");
        if (!cancelled) {
          setReviews(d?.items ?? []);
          setReviewSummary(d?.summary ?? null);
        }
      } catch {
        if (!cancelled) setReviewsFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [params.productId]);

  useEffect(() => {
    if (!p?.sellerId) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/reviews/provider/${p.sellerId}`, { cache: "no-store" });
        const d = (await r.json().catch(() => null)) as { summary?: { averageRating: number | null; totalReviews: number } } | null;
        if (!cancelled && r.ok) setSellerSummary(d?.summary ?? null);
      } catch { /* seller aggregate is decorative here */ }
    })();
    return () => { cancelled = true; };
  }, [p?.sellerId]);

  const add = async () => {
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch("/api/cart/items", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: params.productId, quantity: Number(qty) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to add to cart.");
      setMsg("Added to cart.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to add to cart.");
    }
  };

  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page space-y-6 py-8">
        <div className="flex items-center gap-2 text-sm">
          <Link href="/products" className="text-muted-foreground hover:text-navy">Products</Link>
          <span className="text-muted-foreground">/</span>
          <span className="font-medium text-navy">{p?.title ?? "Product"}</span>
        </div>
        {msg ? <Alert>{msg}</Alert> : null}
        {loading ? (
          <div className="animate-pulse rounded-2xl border bg-card p-8 motion-reduce:animate-none">
            <div className="h-8 w-2/3 rounded bg-muted" />
            <div className="mt-4 h-4 w-full rounded bg-muted" />
            <div className="mt-2 h-4 w-5/6 rounded bg-muted" />
          </div>
        ) : null}
        {!loading && err ? (
          <Card><CardContent className="space-y-4 py-10 text-center">
            <p className="text-lg font-semibold text-navy">Product unavailable</p>
            <p className="text-sm text-muted-foreground">{err}</p>
            <div><Button variant="outline" asChild><Link href="/products">Back to products</Link></Button></div>
          </CardContent></Card>
        ) : null}
        {!loading && !err && p ? (
          <>
            <Card><CardContent className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Product</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{p.title}</h1>
                {p.images?.length ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {p.images.map((img) => (
                      <div key={img.id} className="overflow-hidden rounded-2xl border border-border">
                        <img src={img.url} alt={img.altText ?? p.title} className="aspect-[4/3] w-full object-cover" />
                      </div>
                    ))}
                  </div>
                ) : null}
                <p className="mt-3 text-sm leading-7 whitespace-pre-line text-muted-foreground">{p.description}</p>
              </div>
              <div className="space-y-4 rounded-2xl border bg-background p-5">
                <div><p className="text-sm text-muted-foreground">Price</p><p className="mt-1 text-2xl font-bold text-navy">{money(p.priceCents, p.currency)}</p></div>
                <p className="text-sm text-muted-foreground">Stock available: <span className="font-medium text-foreground">{p.stockQuantity}</span></p>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-navy" htmlFor="qty">Quantity</label>
                  <Input id="qty" className="w-28" value={qty} onChange={(e) => setQty(e.target.value)} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => void add()} disabled={p.stockQuantity <= 0} className="w-full sm:w-auto">Add to cart</Button>
                  <FavoriteButton targetType="PRODUCT" targetId={p.id} label={p.title} variant="labeled" />
                </div>
                {p.sellerProfile ? (
                  <div className="border-t border-border pt-4 text-sm">
                    <p className="text-muted-foreground">Sold by</p>
                    <p className="mt-1 font-semibold text-navy">{p.sellerProfile.displayName}</p>
                    {sellerSummary && sellerSummary.totalReviews > 0 ? (
                      <p className="mt-1 text-muted-foreground">
                        {sellerSummary.averageRating ?? "—"} / 5 · {sellerSummary.totalReviews} review(s)
                        {p.sellerId ? <> · <Link className="text-electric-blue hover:underline" href={`/providers/${p.sellerId}/reviews`}>Seller reviews</Link></> : null}
                      </p>
                    ) : p.sellerId ? (
                      <p className="mt-1"><Link className="text-electric-blue hover:underline" href={`/providers/${p.sellerId}/reviews`}>Seller reviews</Link></p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </CardContent></Card>

            <Card><CardContent className="space-y-4 p-6">
              <div>
                <h2 className="text-lg font-semibold text-navy">Buyer reviews</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {reviewSummary && reviewSummary.totalReviews > 0
                    ? `${reviewSummary.averageRating ?? "—"} / 5 across ${reviewSummary.totalReviews} delivered order(s) containing this product.`
                    : "Reviews from delivered orders containing this product will appear here."}
                </p>
              </div>
              {reviewsFailed ? (
                <Alert variant="destructive">Reviews couldn&apos;t be loaded right now. The product details above are unaffected.</Alert>
              ) : reviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">No reviews yet — buyers can review after delivery.</p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-navy">{r.reviewer.name ?? "Buyer"} · {r.rating}/5</p>
                      <VerifiedTransactionBadge sourceKind={r.sourceKind} verifiedTransaction={r.verifiedTransaction} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{reviewSourceLabel(r)} · {new Date(r.createdAt).toLocaleString()}</p>
                    {r.comment ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{r.comment}</p> : null}
                  </div>
                ))
              )}
            </CardContent></Card>

            {related.length > 0 ? (
              <section aria-label="Related products">
                <h2 className="text-lg font-semibold text-navy">More like this</h2>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {related.map((rp) => (
                    <Link key={rp.id} href={`/products/${rp.id}`} className="group overflow-hidden rounded-2xl border border-border bg-white transition-shadow hover:shadow-md">
                      {rp.images?.[0] ? (
                        <img src={rp.images[0].url} alt={rp.images[0].altText ?? rp.title} className="aspect-[4/3] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-sm text-muted-foreground">Product preview</div>
                      )}
                      <div className="p-4">
                        <p className="font-semibold text-navy group-hover:text-electric-blue">{rp.title}</p>
                        <p className="mt-1 text-sm font-medium text-navy">{money(rp.priceCents, rp.currency)}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
      <SiteFooter />
    </main>
  );
}
