"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { uploadImage } from "@/lib/upload-image";

type Product = {
  id: string; title: string; description: string; category: string | null; brand: string | null; sku: string | null;
  priceCents: number; compareAtPriceCents: number | null; currency: string; stockQuantity: number; status: string;
  images?: Array<{ url: string }>;
};

export default function SellerProductDetailPage() {
  const params = useParams<{ productId: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [sku, setSku] = useState("");
  const [priceCents, setPriceCents] = useState("");
  const [compareAtPriceCents, setCompareAtPriceCents] = useState("");
  const [currency, setCurrency] = useState("BDT");
  const [stockQuantity, setStockQuantity] = useState("");
  const [imageUrls, setImageUrls] = useState("");
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [imageBusy, setImageBusy] = useState(false);

  const uploadProductImage = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setImageBusy(true);
    try {
      const uploaded = await uploadImage(file);
      const lines = imageUrls.split("\n").map((s) => s.trim()).filter(Boolean);
      if (lines.length >= 10) throw new Error("Maximum 10 images per product.");
      setImageUrls([...lines, uploaded.url].join("\n"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image upload failed");
    } finally {
      setImageBusy(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  const applyProduct = (p: Product) => {
    setProduct(p);
    setTitle(p.title);
    setDescription(p.description);
    setCategory(p.category ?? "");
    setBrand(p.brand ?? "");
    setSku(p.sku ?? "");
    setPriceCents(String(p.priceCents));
    setCompareAtPriceCents(p.compareAtPriceCents == null ? "" : String(p.compareAtPriceCents));
    setCurrency(p.currency);
    setStockQuantity(String(p.stockQuantity));
    setImageUrls((p.images ?? []).map((i) => i.url).join("\n"));
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/seller/products/${encodeURIComponent(params.productId)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load product");
      applyProduct(d as Product);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load product");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [params.productId]);

  const save = async () => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const body: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim(),
        category: category.trim() || null,
        brand: brand.trim() || null,
        sku: sku.trim() || null,
        priceCents: Number(priceCents),
        currency: currency.trim().toUpperCase(),
        stockQuantity: Number(stockQuantity),
        imageUrls: imageUrls.split("\n").map((s) => s.trim()).filter(Boolean),
      };
      if (compareAtPriceCents.trim()) body.compareAtPriceCents = Number(compareAtPriceCents);
      const r = await fetch(`/api/seller/products/${encodeURIComponent(params.productId)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save product");
      applyProduct(d as Product);
      setNotice("Product saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save product");
    } finally { setBusy(false); }
  };

  const act = async (action: "publish" | "archive") => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await fetch(`/api/seller/products/${encodeURIComponent(params.productId)}/${action}`, { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Action failed");
      applyProduct(d as Product);
      setNotice(action === "publish" ? "Product published." : "Product archived.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally { setBusy(false); }
  };

  const archived = product?.status === "ARCHIVED";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Seller</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Product detail</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Edit your listing, pricing and stock. Publishing is managed here and from the products list.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert>{notice}</Alert> : null}
      {loading ? <Skeleton className="h-40 rounded-2xl border border-border" /> : null}
      {product ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle as="h2" className="text-lg">{product.title}</CardTitle>
                  <CardDescription className="mt-1">Status: {product.status.replaceAll("_", " ")} · Stock {product.stockQuantity} · {(product.priceCents / 100).toFixed(2)} {product.currency}</CardDescription>
                </div>
                <div className="flex gap-2">
                  {product.status !== "ACTIVE" ? <Button size="sm" disabled={busy} onClick={() => void act("publish")}>Publish</Button> : null}
                  {product.status !== "ARCHIVED" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmArchive(true)}>Archive</Button> : null}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {archived ? <Alert variant="destructive">This product is archived and cannot be edited. Publish it again to make changes.</Alert> : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="sp-title">Title</Label><Input id="sp-title" value={title} disabled={archived} onChange={(e) => setTitle(e.target.value)} /></div>
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="sp-desc">Description</Label><Textarea id="sp-desc" className="min-h-[110px]" value={description} disabled={archived} onChange={(e) => setDescription(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-cat">Category</Label><Input id="sp-cat" value={category} disabled={archived} onChange={(e) => setCategory(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-brand">Brand</Label><Input id="sp-brand" value={brand} disabled={archived} onChange={(e) => setBrand(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-sku">SKU</Label><Input id="sp-sku" value={sku} disabled={archived} onChange={(e) => setSku(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-cur">Currency</Label><Input id="sp-cur" value={currency} disabled={archived} onChange={(e) => setCurrency(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-price">Price (minor units)</Label><Input id="sp-price" type="number" min={0} value={priceCents} disabled={archived} onChange={(e) => setPriceCents(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-compare">Compare-at price (minor units, optional)</Label><Input id="sp-compare" type="number" min={0} value={compareAtPriceCents} disabled={archived} onChange={(e) => setCompareAtPriceCents(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="sp-stock">Stock quantity</Label><Input id="sp-stock" type="number" min={0} value={stockQuantity} disabled={archived} onChange={(e) => setStockQuantity(e.target.value)} /></div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="sp-images">Images (one URL per line, https)</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={imageBusy || archived} onClick={() => imageInputRef.current?.click()}>{imageBusy ? "Uploading…" : "Upload image"}</Button>
                    <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => void uploadProductImage(e.target.files?.[0])} />
                  </div>
                  <p className="text-xs text-muted-foreground">Upload stores the file on the server (PNG/JPEG/WEBP/GIF up to 5 MB) and appends its URL below.</p>
                  <Textarea id="sp-images" className="min-h-[90px]" value={imageUrls} disabled={archived} onChange={(e) => setImageUrls(e.target.value)} />
                </div>
              </div>
              <Button onClick={() => void save()} disabled={busy || archived}>{busy ? "Saving..." : "Save changes"}</Button>
            </CardContent>
          </Card>
          <Link className="inline-flex text-sm font-medium text-primary hover:underline" href="/dashboard/seller/products">Back to products</Link>
        </>
      ) : null}
      <Dialog open={confirmArchive} onClose={() => setConfirmArchive(false)} title="Archive this product?" description="It will no longer be visible to buyers." confirmLabel="Archive" confirmVariant="danger" onConfirm={() => { setConfirmArchive(false); void act("archive"); }} />
    </div>
  );
}
