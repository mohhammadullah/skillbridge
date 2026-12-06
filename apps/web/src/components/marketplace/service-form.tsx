"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { ApiClientError } from "@/lib/api/client";
import { listCategories } from "@/lib/marketplace/client";
import { parseImageUrls, serviceFormSchema, type ServiceFormValues } from "@/lib/marketplace/schemas";
import type { Service, ServiceCategory, ServicePayload } from "@/lib/marketplace/types";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  initial?: Service;
  submitLabel: string;
  onSubmit: (payload: ServicePayload) => Promise<void>;
}

export function ServiceForm({ initial, submitLabel, onSubmit }: Props): React.JSX.Element {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [rootError, setRootError] = useState<string | null>(null);
  const [loadingCategories, setLoadingCategories] = useState(true);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: {
      title: initial?.title ?? "",
      description: initial?.description ?? "",
      categoryId: initial?.category.id ?? "",
      type: initial?.type ?? "DIGITAL",
      deliveryMode: initial?.deliveryMode ?? "REMOTE",
      priceCents: initial?.priceCents ?? 0,
      currency: initial?.currency ?? "BDT",
      deliveryTimeDays: initial?.deliveryTimeDays ?? 3,
      locationCity: initial?.locationCity ?? "",
      locationCountry: initial?.locationCountry ?? "",
      locationNotes: initial?.locationNotes ?? "",
      imageUrls: initial?.images.map((i) => i.url).join("\n") ?? "",
    },
  });

  const type = watch("type");
  const deliveryMode = watch("deliveryMode");

  useEffect(() => {
    void listCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
      .finally(() => setLoadingCategories(false));
  }, []);

  const submit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      const images = parseImageUrls(values.imageUrls);
      await onSubmit({
        title: values.title.trim(),
        description: values.description.trim(),
        categoryId: values.categoryId,
        type: values.type,
        deliveryMode: values.deliveryMode,
        priceCents: values.priceCents,
        currency: values.currency,
        deliveryTimeDays: values.deliveryTimeDays,
        locationCity: values.locationCity?.trim() || undefined,
        locationCountry: values.locationCountry?.trim() || undefined,
        locationNotes: values.locationNotes?.trim() || undefined,
        images,
      });
    } catch (e: unknown) {
      setRootError(e instanceof ApiClientError ? e.message : "Something went wrong. Please try again.");
    }
  });

  return (
    <form className="space-y-6" onSubmit={(e) => void submit(e)} noValidate>
      {rootError ? <Alert variant="destructive">{rootError}</Alert> : null}

      <Card><CardContent className="grid gap-5 p-6 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="title">Service title</Label>
          <Input id="title" placeholder="e.g. Professional business website design" {...register("title")} aria-invalid={!!errors.title} />
          {errors.title ? <p className="text-sm text-red-600">{errors.title.message}</p> : null}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <textarea id="description" rows={6} className="border-input bg-card focus-visible:ring-ring w-full rounded-md border px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2" placeholder="Describe what you offer, what's included, and what the buyer should expect." {...register("description")} aria-invalid={!!errors.description} />
          {errors.description ? <p className="text-sm text-red-600">{errors.description.message}</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="categoryId">Category</Label>
          <select id="categoryId" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" {...register("categoryId")} aria-invalid={!!errors.categoryId}>
            <option value="">{loadingCategories ? "Loading categories..." : "Select a category"}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.categoryId ? <p className="text-sm text-red-600">{errors.categoryId.message}</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="type">Service type</Label>
          <select id="type" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" {...register("type")}>
            <option value="DIGITAL">Digital</option>
            <option value="PHYSICAL">Physical</option>
          </select>
          {errors.type ? <p className="text-sm text-red-600">{errors.type.message}</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="deliveryMode">Delivery mode</Label>
          <select id="deliveryMode" className="border-input bg-card flex h-10 w-full rounded-md border px-3 text-sm" {...register("deliveryMode")}>
            <option value="REMOTE">Remote</option>
            <option value="ONSITE">On-site</option>
            <option value="HYBRID">Hybrid</option>
          </select>
          {errors.deliveryMode ? <p className="text-sm text-red-600">{errors.deliveryMode.message}</p> : null}
          {type === "DIGITAL" && deliveryMode === "ONSITE" ? <p className="text-xs text-amber-700">Digital services cannot be on-site.</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="deliveryTimeDays">Estimated delivery (days)</Label>
          <Input id="deliveryTimeDays" type="number" min={1} max={365} {...register("deliveryTimeDays")} aria-invalid={!!errors.deliveryTimeDays} />
          {errors.deliveryTimeDays ? <p className="text-sm text-red-600">{errors.deliveryTimeDays.message}</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="priceCents">Starting price (minor units)</Label>
          <Input id="priceCents" type="number" min={0} {...register("priceCents")} aria-invalid={!!errors.priceCents} />
          <p className="text-muted-foreground text-xs">Example: enter 500000 for BDT 5,000.00.</p>
          {errors.priceCents ? <p className="text-sm text-red-600">{errors.priceCents.message}</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="currency">Currency</Label>
          <Input id="currency" maxLength={3} placeholder="BDT" {...register("currency")} aria-invalid={!!errors.currency} />
          {errors.currency ? <p className="text-sm text-red-600">{errors.currency.message}</p> : null}
        </div>
      </CardContent></Card>

      <Card><CardContent className="grid gap-5 p-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="text-navy text-sm font-semibold">Location (required for physical / on-site services)</p>
          <p className="text-muted-foreground mt-1 text-xs">For remote digital services, you can leave this blank.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="locationCity">City</Label>
          <Input id="locationCity" placeholder="e.g. Dhaka" {...register("locationCity")} />
          {errors.locationCity ? <p className="text-sm text-red-600">{errors.locationCity.message}</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="locationCountry">Country</Label>
          <Input id="locationCountry" placeholder="e.g. Bangladesh" {...register("locationCountry")} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="locationNotes">Location notes</Label>
          <Input id="locationNotes" placeholder="Service area, on-site availability, etc." {...register("locationNotes")} />
        </div>
      </CardContent></Card>

      <Card><CardContent className="space-y-3 p-6">
        <div>
          <Label htmlFor="imageUrls">Image URLs (one per line)</Label>
          <p className="text-muted-foreground mt-1 text-xs">Safe URL-based images only. File upload/storage is not configured in this phase; use trusted HTTPS image URLs.</p>
        </div>
        <textarea id="imageUrls" rows={4} className="border-input bg-card focus-visible:ring-ring w-full rounded-md border px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2" placeholder={"https://example.com/image-1.jpg\nhttps://example.com/image-2.jpg"} {...register("imageUrls")} />
        {errors.imageUrls ? <p className="text-sm text-red-600">{errors.imageUrls.message}</p> : null}
      </CardContent></Card>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : submitLabel}</Button>
        <p className="text-muted-foreground text-xs">Submitting creates/updates a listing and sends it for admin approval.</p>
      </div>
    </form>
  );
}
