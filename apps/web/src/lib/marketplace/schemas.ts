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
}).superRefine((value, ctx) => {
  const hasLocation = Boolean(value.locationCity?.trim() || value.locationCountry?.trim() || value.locationNotes?.trim());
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

export function parseImageUrls(value: string | undefined): { url: string; sortOrder: number }[] {
  if (!value) return [];
  return value
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((url, index) => ({ url, sortOrder: index }));
}
