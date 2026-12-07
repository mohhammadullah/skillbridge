import { Injectable } from "@nestjs/common";
import type { Prisma } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

export interface AuditLogInput {
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const SENSITIVE_KEYS = /password|token|secret|authorization|cookie|api[-_]?key|credential|nid|passport/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return "[TRUNCATED]";
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeValue(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
      out[k] = SENSITIVE_KEYS.test(k) ? "[REDACTED]" : sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function sanitizeAuditMetadata(input: Record<string, unknown> | null | undefined): Prisma.InputJsonValue | undefined {
  if (!input) return undefined;
  return sanitizeValue(input) as Prisma.InputJsonValue;
}

@Injectable()
export class AdminAuditService {
  public constructor(private readonly prisma: PrismaService) {}

  public async log(db: Prisma.TransactionClient | PrismaService, input: AuditLogInput) {
    return db.adminAuditLog.create({
      data: {
        actorId: input.actorId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        summary: input.summary.slice(0, 500),
        metadata: sanitizeAuditMetadata(input.metadata),
        ipAddress: input.ipAddress?.slice(0, 100) ?? null,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
      },
    });
  }

  public async list(filters: { actorId?: string; action?: string; entityType?: string; entityId?: string; from?: Date; to?: Date; page?: number; limit?: number }) {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(filters.actorId ? { actorId: filters.actorId } : {}),
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.entityType ? { entityType: filters.entityType } : {}),
      ...(filters.entityId ? { entityId: filters.entityId } : {}),
      ...((filters.from || filters.to) ? { createdAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.adminAuditLog.findMany({ where, include: { actor: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      this.prisma.adminAuditLog.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  public async getById(id: string) {
    return this.prisma.adminAuditLog.findUnique({ where: { id }, include: { actor: { select: { id: true, name: true, email: true, role: true } } } });
  }

  public async listForEntity(entityType: string, entityId: string, page = 1, limit = 20) {
    return this.list({ entityType, entityId, page, limit });
  }
}
