import { Injectable, NotFoundException } from "@nestjs/common";
import { AppointmentServiceStatus, ReviewStatus, ServiceStatus, type Prisma } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

const APPROVED_VERIFICATION_SELECT = {
  id: true,
  type: true,
  professionalTitle: true,
  bio: true,
  experienceSummary: true,
  skills: true,
  serviceCategories: true,
  portfolioUrl: true,
  profileUrl: true,
  reviewedAt: true,
} satisfies Prisma.ProviderVerificationSelect;

@Injectable()
export class PublicProvidersService {
  public constructor(private readonly prisma: PrismaService) {}

  /**
   * Public freelancer/provider profile aggregate (FREE-06).
   * Exposes only already-public data with explicit safe selects:
   * never User.email, SellerProfile phone/email, appointment contact
   * email/phone, or verification admin notes/rejection reasons.
   */
  public async getPublicProvider(providerId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: providerId },
      select: { id: true, name: true, role: true, createdAt: true },
    });
    if (!user) throw new NotFoundException("Provider not found");

    const [verifications, services, appointmentServices, sellerProfile, products, reviewAgg, recentReviews] = await Promise.all([
      this.prisma.providerVerification.findMany({
        where: { applicantId: providerId, status: "APPROVED" },
        orderBy: { reviewedAt: "desc" },
        select: APPROVED_VERIFICATION_SELECT,
      }),
      this.prisma.service.findMany({
        where: { ownerId: providerId, status: ServiceStatus.APPROVED, isActive: true },
        orderBy: { updatedAt: "desc" },
        take: 12,
        select: {
          id: true,
          title: true,
          slug: true,
          description: true,
          type: true,
          deliveryMode: true,
          priceCents: true,
          currency: true,
          deliveryTimeDays: true,
          locationCity: true,
          locationCountry: true,
          images: { orderBy: { sortOrder: "asc" }, take: 4, select: { id: true, url: true, altText: true } },
          category: { select: { id: true, name: true } },
        },
      }),
      this.prisma.appointmentService.findMany({
        where: { providerUserId: providerId, status: AppointmentServiceStatus.ACTIVE, providerProfile: { isActive: true } },
        orderBy: { createdAt: "desc" },
        take: 12,
        select: {
          id: true,
          title: true,
          slug: true,
          description: true,
          category: true,
          durationMin: true,
          priceMinor: true,
          currency: true,
          imageUrl: true,
          mode: true,
          locationLabel: true,
          providerProfile: {
            select: { id: true, displayName: true, slug: true, description: true, locationLabel: true, timezone: true, acceptsOnline: true, acceptsInPerson: true },
          },
        },
      }),
      this.prisma.sellerProfile.findUnique({
        where: { userId: providerId },
        select: { id: true, displayName: true, slug: true, description: true, status: true },
      }),
      this.prisma.product.findMany({
        where: { sellerId: providerId, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 12,
        select: {
          id: true,
          title: true,
          slug: true,
          priceCents: true,
          currency: true,
          stockQuantity: true,
          images: { orderBy: { sortOrder: "asc" }, take: 1, select: { id: true, url: true } },
        },
      }),
      this.prisma.review.aggregate({
        where: { revieweeId: providerId, status: ReviewStatus.PUBLISHED },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.review.findMany({
        where: { revieweeId: providerId, status: ReviewStatus.PUBLISHED },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          orderId: true,
          bookingId: true,
          productOrderId: true,
          rating: true,
          comment: true,
          createdAt: true,
          reviewer: { select: { id: true, name: true } },
        },
      }),
    ]);

    const activeSeller = sellerProfile && sellerProfile.status === "ACTIVE" ? sellerProfile : null;

    return {
      user,
      verified: verifications.length > 0,
      verifications,
      services,
      appointmentServices,
      sellerProfile: activeSeller,
      products: activeSeller ? products : [],
      reviews: {
        averageRating: reviewAgg._avg.rating === null ? null : Math.round(reviewAgg._avg.rating * 10) / 10,
        count: reviewAgg._count._all,
        recent: recentReviews.map((r) => ({
          ...r,
          sourceKind: r.orderId ? ("ORDER" as const) : r.bookingId ? ("BOOKING" as const) : ("PRODUCT_ORDER" as const),
          verifiedTransaction: true,
        })),
      },
    };
  }
}
