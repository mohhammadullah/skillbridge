import { z } from "zod";

/** Reusable Zod schemas. Import these in both the web and API where needed. */

export const emailSchema = z.string().trim().toLowerCase().email().max(255);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const idSchema = z.string().uuid();

export function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  return schema.parse(value);
}
