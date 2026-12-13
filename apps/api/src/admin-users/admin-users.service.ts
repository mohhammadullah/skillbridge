import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { UserRole, UserStatus } from "@skillbridge/prisma";
import type { Prisma } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

/**
 * ADM-01 admin user operations. Every read returns explicit safe fields
 * (passwordHash is never selected). Status changes are audited, cannot
 * self-suspend, and cannot suspend the last active admin. Suspension also
 * revokes all refresh tokens; enforcement on login/refresh/API is in
 * AuthService (status checked after password verification on login).
 */
@Injectable()
export class AdminUsersService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AdminAuditService,
  ) {}

  private assertAdmin(actor: Pick<User, "role">) {
    if (actor.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
  }

  public async list(actor: Pick<User, "id" | "role">, query: { q?: string; role?: string; status?: string; page?: number; limit?: number }) {
    this.assertAdmin(actor);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const role = query.role && Object.values(UserRole).includes(query.role as UserRole) ? (query.role as UserRole) : undefined;
    const status = query.status && Object.values(UserStatus).includes(query.status as UserStatus) ? (query.status as UserStatus) : undefined;
    const where: Prisma.UserWhereInput = {
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(query.q?.trim()
        ? { OR: [{ email: { contains: query.q.trim(), mode: "insensitive" as const } }, { name: { contains: query.q.trim(), mode: "insensitive" as const } }] }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: { ...SAFE_USER_SELECT, _count: { select: { services: true, customerBookings: true, freelancerBookings: true, paymentsMade: true, paymentsReceived: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  public async detail(actor: Pick<User, "id" | "role">, id: string) {
    this.assertAdmin(actor);
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...SAFE_USER_SELECT,
        _count: { select: { services: true, customerBookings: true, freelancerBookings: true, paymentsMade: true, paymentsReceived: true, reviewsReceived: true, disputesOpened: true } },
        paymentsMade: { take: 5, orderBy: { createdAt: "desc" }, select: { id: true, amountCents: true, currency: true, status: true, isTestMode: true, createdAt: true } },
        paymentsReceived: { take: 5, orderBy: { createdAt: "desc" }, select: { id: true, amountCents: true, currency: true, status: true, isTestMode: true, createdAt: true } },
      },
    });
    if (!user) throw new NotFoundException("User not found");
    return user;
  }

  public async setStatus(actor: Pick<User, "id" | "role">, targetId: string, status: UserStatus) {
    this.assertAdmin(actor);
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetId }, select: { id: true, email: true, role: true, status: true } });
      if (!target) throw new NotFoundException("User not found");
      if (target.id === actor.id && status === UserStatus.SUSPENDED) {
        throw new BadRequestException("You cannot suspend your own account");
      }
      if (target.role === UserRole.ADMIN && status === UserStatus.SUSPENDED && target.status === UserStatus.ACTIVE) {
        const activeAdmins = await tx.user.count({ where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE } });
        if (activeAdmins <= 1) throw new BadRequestException("Cannot suspend the last active admin account");
      }
      const updated = await tx.user.update({
        where: { id: target.id },
        data: { status },
        select: SAFE_USER_SELECT,
      });
      if (status === UserStatus.SUSPENDED) {
        await tx.refreshToken.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.audit.log(tx, {
        actorId: actor.id,
        action: status === UserStatus.SUSPENDED ? "USER_SUSPENDED" : "USER_REACTIVATED",
        entityType: "USER",
        entityId: target.id,
        summary: `User ${target.id} ${status === UserStatus.SUSPENDED ? "suspended" : "reactivated"}`,
        metadata: { fromStatus: target.status, toStatus: status, targetEmail: target.email, targetRole: target.role },
      });
      return updated;
    });
  }
}
