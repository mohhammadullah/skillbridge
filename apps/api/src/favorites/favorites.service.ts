import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { AppointmentServiceStatus, FavoriteTargetType, Prisma, ProductStatus, ServiceStatus } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

const MAX_LIST_SCAN = 200;

@Injectable()
export class FavoritesService {
  public constructor(private readonly prisma: PrismaService) {}

  /** Resolve a favorite target's visibility + owner. Throws 404 when missing/not public, 400 for self-favorite. */
  private async assertVisibleTarget(userId: string, targetType: FavoriteTargetType, targetId: string): Promise<void> {
    switch (targetType) {
      case FavoriteTargetType.SERVICE: {
        const s = await this.prisma.service.findFirst({ where: { id: targetId, status: ServiceStatus.APPROVED, isActive: true }, select: { ownerId: true } });
        if (!s) throw new NotFoundException("Service not found");
        if (s.ownerId === userId) throw new BadRequestException("You cannot favorite your own service");
        return;
      }
      case FavoriteTargetType.PRODUCT: {
        const p = await this.prisma.product.findFirst({ where: { id: targetId, status: { in: [ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK] } }, select: { sellerId: true } });
        if (!p) throw new NotFoundException("Product not found");
        if (p.sellerId === userId) throw new BadRequestException("You cannot favorite your own product");
        return;
      }
      case FavoriteTargetType.APPOINTMENT_SERVICE: {
        const s = await this.prisma.appointmentService.findFirst({ where: { id: targetId, status: AppointmentServiceStatus.ACTIVE, providerProfile: { isActive: true } }, select: { providerUserId: true } });
        if (!s) throw new NotFoundException("Appointment service not found");
        if (s.providerUserId === userId) throw new BadRequestException("You cannot favorite your own appointment service");
        return;
      }
      case FavoriteTargetType.PROVIDER: {
        const u = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
        if (!u) throw new NotFoundException("Provider not found");
        if (u.id === userId) throw new BadRequestException("You cannot favorite yourself");
        return;
      }
      case FavoriteTargetType.LOCAL_BUSINESS: {
        const b = await this.prisma.localBusiness.findFirst({ where: { id: targetId, status: "ACTIVE" }, select: { ownerId: true } });
        if (!b) throw new NotFoundException("Business not found");
        if (b.ownerId === userId) throw new BadRequestException("You cannot favorite your own business");
        return;
      }
    }
  }

  public async toggle(user: Pick<User, "id">, targetType: FavoriteTargetType, targetId: string) {
    await this.assertVisibleTarget(user.id, targetType, targetId);
    const existing = await this.prisma.favorite.findUnique({ where: { userId_targetType_targetId: { userId: user.id, targetType, targetId } } });
    if (existing) {
      await this.prisma.favorite.delete({ where: { id: existing.id } });
      return { favorited: false, targetType, targetId };
    }
    try {
      await this.prisma.favorite.create({ data: { userId: user.id, targetType, targetId } });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return { favorited: true, targetType, targetId };
      }
      throw error;
    }
    return { favorited: true, targetType, targetId };
  }

  /** Idempotent remove: deleting a non-favorite (or a since-unpublished target) succeeds silently. */
  public async remove(user: Pick<User, "id">, targetType: FavoriteTargetType, targetId: string) {
    await this.prisma.favorite.deleteMany({ where: { userId: user.id, targetType, targetId } });
    return { favorited: false, targetType, targetId };
  }

  public async list(user: Pick<User, "id">, type?: FavoriteTargetType, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const favorites = await this.prisma.favorite.findMany({
      where: { userId: user.id, ...(type ? { targetType: type } : {}) },
      orderBy: { createdAt: "desc" },
      take: MAX_LIST_SCAN,
    });

    const byType = new Map<FavoriteTargetType, string[]>();
    for (const f of favorites) {
      const arr = byType.get(f.targetType) ?? [];
      arr.push(f.targetId);
      byType.set(f.targetType, arr);
    }

    const [services, products, appointmentServices, providers, businesses] = await Promise.all([
      byType.has(FavoriteTargetType.SERVICE)
        ? this.prisma.service.findMany({ where: { id: { in: byType.get(FavoriteTargetType.SERVICE)! }, status: ServiceStatus.APPROVED, isActive: true }, select: { id: true, title: true, slug: true, priceCents: true, currency: true } })
        : Promise.resolve([]),
      byType.has(FavoriteTargetType.PRODUCT)
        ? this.prisma.product.findMany({ where: { id: { in: byType.get(FavoriteTargetType.PRODUCT)! }, status: { in: [ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK] } }, select: { id: true, title: true, slug: true, priceCents: true, currency: true, stockQuantity: true } })
        : Promise.resolve([]),
      byType.has(FavoriteTargetType.APPOINTMENT_SERVICE)
        ? this.prisma.appointmentService.findMany({ where: { id: { in: byType.get(FavoriteTargetType.APPOINTMENT_SERVICE)! }, status: AppointmentServiceStatus.ACTIVE, providerProfile: { isActive: true } }, select: { id: true, title: true, slug: true, durationMin: true, priceMinor: true, currency: true } })
        : Promise.resolve([]),
      byType.has(FavoriteTargetType.PROVIDER)
        ? this.prisma.user.findMany({ where: { id: { in: byType.get(FavoriteTargetType.PROVIDER)! } }, select: { id: true, name: true, role: true } })
        : Promise.resolve([]),
      byType.has(FavoriteTargetType.LOCAL_BUSINESS)
        ? this.prisma.localBusiness.findMany({ where: { id: { in: byType.get(FavoriteTargetType.LOCAL_BUSINESS)! }, status: "ACTIVE" }, select: { id: true, name: true, slug: true, district: true, area: true } })
        : Promise.resolve([]),
    ]);

    const lookup = new Map<string, unknown>();
    for (const s of services) lookup.set(`SERVICE:${s.id}`, s);
    for (const p of products) lookup.set(`PRODUCT:${p.id}`, p);
    for (const s of appointmentServices) lookup.set(`APPOINTMENT_SERVICE:${s.id}`, s);
    for (const u of providers) lookup.set(`PROVIDER:${u.id}`, u);
    for (const b of businesses) lookup.set(`LOCAL_BUSINESS:${b.id}`, b);

    // Orphaned/invisible targets (deleted or unpublished since favorited) are filtered out.
    const visible = favorites
      .map((f) => ({ ...f, target: lookup.get(`${f.targetType}:${f.targetId}`) ?? null }))
      .filter((f) => f.target !== null);
    const start = (safePage - 1) * safeLimit;
    return { items: visible.slice(start, start + safeLimit), total: visible.length, page: safePage, limit: safeLimit };
  }
}
