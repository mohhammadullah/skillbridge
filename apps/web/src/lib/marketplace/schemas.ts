import { z } from "zod";

export const serviceFormSchema = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters").max(120, "Title is too long"),
  description: z.string().trim().min(30, "Description must be at least 30 characters").max(5000, "Description is too long"),
  categoryId: z.string().uuid("Select a category"),
  type: z.enum(["DIGITAL", "PHYSICAL"]),
  deliveryMode: z.enum(["REMOTE", "ONSITE", "HYBRID"]),
  priceCents: z.coerce.number().int().min(0, "Price must be 0 or more").max(100000000, "Price is too high"),
  currency: z.string().trim().length(3, "Use a 3-letter currency code").transform((v) => v.toUpperCase()),
  deliveryTimeDays: z.coerce.number().int().min(1, "Delivery time must be at least 1 day").max(365, "Delivery time is too long"),
  locationCity: z.string().trim().max(120).optional().or(z.literal("")),
  locationCountry: z.string().trim().max(120).optional().or(z.literal("")),
  locationNotes: z.string().trim().max(500).optional().or(z.literal("")),
  imageUrls: z.string().trim().optional().or(z.literal("")), // newline-separated URLs (safe URL approach; no upload storage configured)
  areas: z.array(z.object({
    city: z.string().trim().max(120).optional().or(z.literal("")),
    district: z.string().trim().max(120).optional().or(z.literal("")),
    division: z.string().trim().max(120).optional().or(z.literal("")),
    country: z.string().trim().max(120).optional().or(z.literal("")),
    label: z.string().trim().max(200).optional().or(z.literal("")),
    latitude: z.string().trim().max(20).optional().or(z.literal("")),
    longitude: z.string().trim().max(20).optional().or(z.literal("")),
    radiusKm: z.string().trim().max(20).optional().or(z.literal("")),
  })).max(20, "Maximum 20 service areas").optional(),
}).superRefine((value, ctx) => {
  const hasAreaContent = (value.areas ?? []).some((a) => a.city?.trim() || a.district?.trim() || a.label?.trim() || a.latitude?.trim() || a.longitude?.trim());
  const hasLocation = Boolean(value.locationCity?.trim() || value.locationCountry?.trim() || value.locationNotes?.trim() || hasAreaContent);
  (value.areas ?? []).forEach((a, i) => {
    const hasText = Boolean(a.city?.trim() || a.district?.trim() || a.label?.trim());
    const hasLat = Boolean(a.latitude?.trim());
    const hasLng = Boolean(a.longitude?.trim());
    const hasRadius = Boolean(a.radiusKm?.trim());
    if (!hasText && !hasLat && !hasLng && !hasRadius && !a.division?.trim() && !a.country?.trim()) return;
    if (hasLat !== hasLng) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["areas", i, hasLat ? "longitude" : "latitude"], message: "Latitude and longitude must be provided together" });
    }
    if (hasLat && hasLng) {
      const la = Number(a.latitude); const lo = Number(a.longitude);
      if (!Number.isFinite(la) || la < -90 || la > 90) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["areas", i, "latitude"], message: "Latitude must be between -90 and 90" });
      if (!Number.isFinite(lo) || lo < -180 || lo > 180) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["areas", i, "longitude"], message: "Longitude must be between -180 and 180" });
    }
    if (hasRadius) {
      if (!hasLat || !hasLng) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["areas", i, "radiusKm"], message: "Radius requires latitude and longitude" });
      const r = Number(a.radiusKm);
      if (!Number.isFinite(r) || r <= 0 || r > 500) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["areas", i, "radiusKm"], message: "Radius must be between 0.1 and 500 km" });
    }
    if (!hasText && !hasLat && !hasLng) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["areas", i, "city"], message: "Each area needs a city, district, label, or coordinates" });
    }
  });
  if (value.type === "PHYSICAL" && !hasLocation) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["locationCity"], message: "Physical services must include location information" });
  }
  if (value.deliveryMode === "ONSITE" && !hasLocation) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["locationCity"], message: "On-site services must include location information" });
  }
  if (value.type === "DIGITAL" && value.deliveryMode === "ONSITE") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryMode"], message: "Digital services cannot use on-site delivery mode" });
  }
  if (value.imageUrls) {
    const lines = value.imageUrls.split("\n").map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      try {
        const u = new URL(line);
        if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad");
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["imageUrls"], message: `Invalid image URL: ${line}` });
        break;
      }
    }
    if (lines.length > 10) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["imageUrls"], message: "Maximum 10 images allowed" });
    }
  }
});

export type ServiceFormValues = z.infer<typeof serviceFormSchema>;

export type ServiceAreaFormValues = NonNullable<ServiceFormValues["areas"]>[number];

export function parseServiceAreas(rows: ServiceFormValues["areas"]): import("./types").ServiceAreaInput[] {
  if (!rows) return [];
  const out: import("./types").ServiceAreaInput[] = [];
  for (const a of rows) {
    const row: import("./types").ServiceAreaInput = {};
    if (a.city?.trim()) row.city = a.city.trim();
    if (a.district?.trim()) row.district = a.district.trim();
    if (a.division?.trim()) row.division = a.division.trim();
    if (a.country?.trim()) row.country = a.country.trim();
    if (a.label?.trim()) row.label = a.label.trim();
    if (a.latitude?.trim()) row.latitude = Number(a.latitude);
    if (a.longitude?.trim()) row.longitude = Number(a.longitude);
    if (a.radiusKm?.trim()) row.radiusKm = Number(a.radiusKm);
    if (Object.keys(row).length > 0) out.push(row);
  }
  return out;
}

export function parseImageUrls(value: string | undefined): { url: string; sortOrder: number }[] {
  if (!value) return [];
  return value
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((url, index) => ({ url, sortOrder: index }));
}
