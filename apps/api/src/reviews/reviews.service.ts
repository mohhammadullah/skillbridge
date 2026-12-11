import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BookingStatus, NotificationType, OrderStatus, Prisma, ProductOrderStatus, ReviewStatus, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

const reviewInclude = {
  reviewer: { select: { id: true, name: true, role: true } },
  reviewee: { select: { id: true, name: true, role: true } },
  order: { select: { id: true, orderNumber: true, status: true } },
  booking: { select: { id: true, status: true, serviceId: true } },
  productOrder: { select: { id: true, orderNumber: true, status: true } },
} satisfies Prisma.ReviewInclude;

type ReviewWithRelations = Prisma.ReviewGetPayload<{ include: typeof reviewInclude }>;
export type ReviewSourceKind = "ORDER" | "BOOKING" | "PRODUCT_ORDER";
export type ReviewWithSource = ReviewWithRelations & { sourceKind: ReviewSourceKind; verifiedTransaction: boolean };

function withSourceKind(review: ReviewWithRelations): ReviewWithSource {
  // Every review creatable through the API is gated on a completed/delivered
  // source transaction owned by the reviewer, so source presence is the
  // verified-transaction signal (REV-02). It does not claim payment state.
  const sourceKind: ReviewSourceKind = review.orderId ? "ORDER" : review.bookingId ? "BOOKING" : "PRODUCT_ORDER";
  return { ...review, sourceKind, verifiedTransaction: true };
}

@Injectable()
export class ReviewsService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly audit: AdminAuditService,
  ) {}

  public async create(user: Pick<User, "id" | "role">, dto: { orderId?: string; bookingId?: string; productOrderId?: string; rating: number; comment?: string }): Promise<ReviewWithSource> {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("Only customers can submit reviews");
    }
    if (!Number.isInteger(dto.rating) || dto.rating < 1 || dto.rating > 5) {
      throw new BadRequestException("Rating must be an integer between 1 and 5");
    }
    const sourceCount = [dto.orderId, dto.bookingId, dto.productOrderId].filter((v) => typeof v === "string" && v.length > 0).length;
    if (sourceCount !== 1) {
      throw new BadRequestException("Exactly one review source (orderId, bookingId, or productOrderId) is required");
    }

    const review = await this.prisma.$transaction(async (tx) => {
      if (dto.orderId) {
        const order = await tx.order.findUnique({ where: { id: dto.orderId }, select: { id: true, orderNumber: true, status: true, customerId: true, freelancerId: true } });
        if (!order) throw new NotFoundException("Order not found");
        if (order.customerId !== user.id && user.role !== UserRole.ADMIN) {
          throw new ForbiddenException("You can only review your own completed orders");
        }
        if (order.status !== OrderStatus.COMPLETED) {
          throw new ConflictException("Only completed orders can be reviewed");
        }
        if (order.freelancerId === user.id) {
          throw new BadRequestException("You cannot review yourself");
        }

        try {
          return await tx.review.create({
            data: {
              orderId: order.id,
              reviewerId: order.customerId, // trusted from order, not frontend
              revieweeId: order.freelancerId, // trusted from order
              rating: dto.rating,
              comment: dto.comment?.trim() || null,
              status: ReviewStatus.PUBLISHED,
            },
            include: reviewInclude,
          });
        } catch (error: unknown) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new ConflictException("You have already reviewed this order");
          }
          throw error;
        }
      }

      if (dto.productOrderId) {
        const productOrder = await tx.productOrder.findUnique({ where: { id: dto.productOrderId }, select: { id: true, orderNumber: true, status: true, customerId: true, sellerId: true } });
        if (!productOrder) throw new NotFoundException("Product order not found");
        if (productOrder.customerId !== user.id && user.role !== UserRole.ADMIN) {
          throw new ForbiddenException("You can only review your own delivered product orders");
        }
        if (productOrder.status !== ProductOrderStatus.DELIVERED) {
          throw new ConflictException("Only delivered product orders can be reviewed");
        }
        if (productOrder.sellerId === user.id) {
          throw new BadRequestException("You cannot review yourself");
        }

        try {
          return await tx.review.create({
            data: {
              productOrderId: productOrder.id,
              reviewerId: productOrder.customerId, // trusted from product order, not frontend
              revieweeId: productOrder.sellerId, // trusted from product order
              rating: dto.rating,
              comment: dto.comment?.trim() || null,
              status: ReviewStatus.PUBLISHED,
            },
            include: reviewInclude,
          });
        } catch (error: unknown) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new ConflictException("You have already reviewed this product order");
          }
          throw error;
        }
      }

      const booking = await tx.booking.findUnique({ where: { id: dto.bookingId }, select: { id: true, status: true, customerId: true, freelancerId: true } });
      if (!booking) throw new NotFoundException("Booking not found");
      if (booking.customerId !== user.id && user.role !== UserRole.ADMIN) {
        throw new ForbiddenException("You can only review your own completed bookings");
      }
      if (booking.status !== BookingStatus.COMPLETED) {
        throw new ConflictException("Only completed bookings can be reviewed");
      }
      if (booking.freelancerId === user.id) {
        throw new BadRequestException("You cannot review yourself");
      }

      try {
        return await tx.review.create({
          data: {
            bookingId: booking.id,
            reviewerId: booking.customerId, // trusted from booking, not frontend
            revieweeId: booking.freelancerId, // trusted from booking
            rating: dto.rating,
            comment: dto.comment?.trim() || null,
            status: ReviewStatus.PUBLISHED,
          },
          include: reviewInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException("You have already reviewed this booking");
        }
        throw error;
      }
    });

    await this.notificationsService.create({
      recipientId: review.revieweeId,
      actorId: review.reviewerId,
      type: NotificationType.REVIEW_PUBLISHED,
      title: "New review received",
      body: review.order
        ? `You received a ${review.rating}-star review for order ${review.order.orderNumber}.`
        : review.productOrder
          ? `You received a ${review.rating}-star review for product order ${review.productOrder.orderNumber}.`
          : `You received a ${review.rating}-star review for a completed booking.`,
      resourceType: "REVIEW",
      resourceId: review.id,
    }).catch(() => undefined); // notification failure should not break created review; review is already persisted

    return withSourceKind(review);
  }

  public async listForProvider(providerId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.ReviewWhereInput = { revieweeId: providerId, status: ReviewStatus.PUBLISHED };
    const [items, total, agg] = await Promise.all([
      this.prisma.review.findMany({ where, include: reviewInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.review.count({ where }),
      this.prisma.review.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    ]);
    const averageRating = agg._avg.rating === null ? null : Math.round(agg._avg.rating * 10) / 10;
    return { items: items.map(withSourceKind), total, page: safePage, limit: safeLimit, summary: { averageRating, totalReviews: agg._count._all } };
  }

  /**
   * Published reviews attached to product orders containing this product.
   * Reviews are order-level (one per product order): a multi-item order's
   * review appears on each purchased product's page, always labelled with
   * its order number, and also counts toward the seller's aggregate above.
   */
  public async listForProduct(productId: string, page = 1, limit = 20) {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) throw new NotFoundException("Product not found");
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const itemsContaining = await this.prisma.productOrderItem.findMany({ where: { productId }, select: { orderId: true }, distinct: ["orderId"], take: 500 });
    const orderIds = [...new Set(itemsContaining.map((i) => i.orderId))];
    const where: Prisma.ReviewWhereInput = { productOrderId: { in: orderIds.length ? orderIds : ["__none__"] }, status: ReviewStatus.PUBLISHED };
    const [items, total, agg] = await Promise.all([
      this.prisma.review.findMany({ where, include: reviewInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.review.count({ where }),
      this.prisma.review.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    ]);
    const averageRating = agg._avg.rating === null ? null : Math.round(agg._avg.rating * 10) / 10;
    return { items: items.map(withSourceKind), total, page: safePage, limit: safeLimit, summary: { averageRating, totalReviews: agg._count._all } };
  }

  public async listMine(user: Pick<User, "id">, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.ReviewWhereInput = { reviewerId: user.id };
    const [items, total] = await Promise.all([
      this.prisma.review.findMany({ where, include: reviewInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.review.count({ where }),
    ]);
    return { items: items.map(withSourceKind), total, page: safePage, limit: safeLimit };
  }

  public async getById(id: string) {
    const review = await this.prisma.review.findUnique({ where: { id }, include: reviewInclude });
    if (!review) throw new NotFoundException("Review not found");
    if (review.status !== ReviewStatus.PUBLISHED) {
      // hidden reviews only visible to reviewer/reviewee/admin through specific endpoints; public getById treats as not found
      throw new NotFoundException("Review not found");
    }
    return withSourceKind(review);
  }

  public async adminList(page = 1, limit = 20, status?: ReviewStatus) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.ReviewWhereInput = status ? { status } : {};
    const [items, total] = await Promise.all([
      this.prisma.review.findMany({ where, include: reviewInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.review.count({ where }),
    ]);
    return { items: items.map(withSourceKind), total, page: safePage, limit: safeLimit };
  }

  public async moderate(user: Pick<User, "id" | "role">, reviewId: string, status: ReviewStatus) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.review.findUnique({ where: { id: reviewId }, include: reviewInclude });
      if (!existing) throw new NotFoundException("Review not found");
      const updated = await tx.review.update({
        where: { id: reviewId },
        data: { status, moderatedAt: new Date(), moderatedById: user.id },
        include: reviewInclude,
      });
      await this.audit.log(tx, { actorId: user.id, action: "REVIEW_MODERATED", entityType: "REVIEW", entityId: reviewId, summary: `Review ${reviewId} moderated ${existing.status} -> ${status}`, metadata: { fromStatus: existing.status, toStatus: status } });
      return withSourceKind(updated);
    });
  }
}
