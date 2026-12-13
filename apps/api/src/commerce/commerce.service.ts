import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { LedgerEntryType, NotificationType, Prisma, ProductOrderStatus, ProductStatus, SellerStatus } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";

const productInclude = {
  images: { orderBy: { sortOrder: "asc" as const } },
  sellerProfile: { select: { id: true, displayName: true, slug: true, status: true } },
} satisfies Prisma.ProductInclude;

const cartInclude = {
  items: { include: { product: { include: { images: { orderBy: { sortOrder: "asc" as const }, take: 1 }, sellerProfile: { select: { id: true, displayName: true, status: true } } } } }, orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.CartInclude;

export const LOW_STOCK_THRESHOLD = 5;

const orderInclude = {
  items: true,
  sellerProfile: { select: { id: true, displayName: true, slug: true } },
  customer: { select: { id: true, name: true } },
} satisfies Prisma.ProductOrderInclude;

@Injectable()
export class CommerceService {
  public constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  // Sellers
  public async registerSeller(user: Pick<User, "id">, dto: { displayName: string; description?: string; phone?: string; email?: string }) {
    const existing = await this.prisma.sellerProfile.findUnique({ where: { userId: user.id } });
    if (existing) return existing;
    const slug = await this.uniqueSellerSlug(dto.displayName);
    return this.prisma.sellerProfile.create({ data: { userId: user.id, displayName: dto.displayName.trim(), slug, description: dto.description?.trim() || null, phone: dto.phone?.trim() || null, email: dto.email?.trim() || null, status: SellerStatus.ACTIVE } });
  }
  public async getMySeller(user: Pick<User, "id">) {
    const profile = await this.prisma.sellerProfile.findUnique({ where: { userId: user.id } });
    if (!profile) throw new NotFoundException("Seller profile not found");
    return profile;
  }
  private async requireSeller(user: Pick<User, "id">) {
    const profile = await this.prisma.sellerProfile.findUnique({ where: { userId: user.id } });
    if (!profile) throw new ForbiddenException("Seller profile required");
    if (profile.status !== SellerStatus.ACTIVE) throw new ForbiddenException("Seller account is not active");
    return profile;
  }

  // Products
  public async createProduct(user: Pick<User, "id">, dto: { title:string; description:string; category?:string; brand?:string; sku?:string; priceCents:number; compareAtPriceCents?:number; currency?:string; stockQuantity:number; imageUrls?:string[] }) {
    const seller = await this.requireSeller(user);
    this.validatePrice(dto.priceCents, dto.compareAtPriceCents);
    this.validateStock(dto.stockQuantity);
    const slug = await this.uniqueProductSlug(dto.title);
    return this.prisma.product.create({
      data: {
        sellerId: user.id, sellerProfileId: seller.id, title: dto.title.trim(), slug, description: dto.description.trim(), category: dto.category?.trim() || null, brand: dto.brand?.trim() || null, sku: dto.sku?.trim() || null,
        priceCents: dto.priceCents, compareAtPriceCents: dto.compareAtPriceCents ?? null, currency: (dto.currency ?? "BDT").toUpperCase(), stockQuantity: dto.stockQuantity, status: dto.stockQuantity === 0 ? ProductStatus.DRAFT : ProductStatus.DRAFT,
        images: dto.imageUrls?.length ? { create: dto.imageUrls.map((url: string, i: number) => ({ url, sortOrder: i })) } : undefined,
      }, include: productInclude,
    });
  }
  public async getMyProduct(user: Pick<User, "id">, id: string) {
    const seller = await this.requireSeller(user);
    const product = await this.prisma.product.findUnique({ where: { id }, include: productInclude });
    if (!product || product.sellerProfileId !== seller.id) throw new NotFoundException("Product not found");
    return product;
  }
  public async updateProduct(user: Pick<User, "id">, id: string, dto: { title?:string; description?:string; category?:string; brand?:string; sku?:string; priceCents?:number; compareAtPriceCents?:number; currency?:string; stockQuantity?:number; imageUrls?:string[] }) {
    const seller = await this.requireSeller(user);
    const product = await this.prisma.product.findUnique({ where: { id }, include: productInclude });
    if (!product || product.sellerProfileId !== seller.id) throw new NotFoundException("Product not found");
    if (product.status === ProductStatus.ARCHIVED) throw new ConflictException("Archived product cannot be edited");
    const nextPrice = dto.priceCents ?? product.priceCents;
    const nextCompare = dto.compareAtPriceCents === undefined ? product.compareAtPriceCents : dto.compareAtPriceCents;
    this.validatePrice(nextPrice, nextCompare ?? undefined);
    const nextStock = dto.stockQuantity ?? product.stockQuantity;
    this.validateStock(nextStock);
    return this.prisma.$transaction(async (tx) => {
      if (dto.imageUrls) {
        await tx.productImage.deleteMany({ where: { productId: product.id } });
      }
      return tx.product.update({
        where: { id: product.id },
        data: {
          ...(dto.title ? { title: dto.title.trim() } : {}),
          ...(dto.description ? { description: dto.description.trim() } : {}),
          ...(dto.category !== undefined ? { category: dto.category?.trim() || null } : {}),
          ...(dto.brand !== undefined ? { brand: dto.brand?.trim() || null } : {}),
          ...(dto.sku !== undefined ? { sku: dto.sku?.trim() || null } : {}),
          ...(dto.priceCents !== undefined ? { priceCents: dto.priceCents } : {}),
          ...(dto.compareAtPriceCents !== undefined ? { compareAtPriceCents: dto.compareAtPriceCents } : {}),
          ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}),
          ...(dto.stockQuantity !== undefined ? { stockQuantity: dto.stockQuantity, status: product.status === ProductStatus.ACTIVE && dto.stockQuantity === 0 ? ProductStatus.OUT_OF_STOCK : product.status } : {}),
          ...(dto.imageUrls ? { images: { create: dto.imageUrls.map((url: string, i: number) => ({ url, sortOrder: i })) } } : {}),
        }, include: productInclude,
      });
    });
  }
  public async publishProduct(user: Pick<User, "id">, id: string) {
    const seller = await this.requireSeller(user);
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product || product.sellerProfileId !== seller.id) throw new NotFoundException("Product not found");
    if (product.status === ProductStatus.ARCHIVED) throw new ConflictException("Archived product cannot be published");
    if (product.stockQuantity <= 0) throw new ConflictException("Cannot publish product with no stock");
    return this.prisma.product.update({ where: { id }, data: { status: ProductStatus.ACTIVE }, include: productInclude });
  }
  public async archiveProduct(user: Pick<User, "id">, id: string) {
    const seller = await this.requireSeller(user);
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product || product.sellerProfileId !== seller.id) throw new NotFoundException("Product not found");
    return this.prisma.product.update({ where: { id }, data: { status: ProductStatus.ARCHIVED }, include: productInclude });
  }
  public async listMyProducts(user: Pick<User, "id">) {
    const seller = await this.requireSeller(user);
    return this.prisma.product.findMany({ where: { sellerProfileId: seller.id }, include: productInclude, orderBy: { createdAt: "desc" } });
  }
  public async listPublic(q: { q?: string; category?: string; sellerId?: string; minPrice?: number; maxPrice?: number; inStock?: string; sort?: string; page?: number; limit?: number }) {
    const page = Math.max(1, q.page ?? 1); const limit = Math.min(50, Math.max(1, q.limit ?? 20));
    const where: Prisma.ProductWhereInput = {
      status: ProductStatus.ACTIVE,
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { description: { contains: q.q, mode: "insensitive" } }] } : {}),
      ...(q.category ? { category: { equals: q.category, mode: "insensitive" } } : {}),
      ...(q.sellerId ? { sellerProfileId: q.sellerId } : {}),
      ...(q.minPrice !== undefined ? { priceCents: { gte: q.minPrice } } : {}),
      ...(q.maxPrice !== undefined ? { priceCents: { ...(q.minPrice !== undefined ? { gte: q.minPrice } : {}), lte: q.maxPrice } } : {}),
      ...(q.inStock === "true" ? { stockQuantity: { gt: 0 } } : {}),
    };
    const orderBy: Prisma.ProductOrderByWithRelationInput = q.sort === "price_asc" ? { priceCents: "asc" } : q.sort === "price_desc" ? { priceCents: "desc" } : { createdAt: "desc" };
    const [items, total] = await Promise.all([this.prisma.product.findMany({ where, include: productInclude, orderBy, skip: (page - 1) * limit, take: limit }), this.prisma.product.count({ where })]);
    return { items, total, page, limit };
  }
  public async getPublic(id: string) {
    const product = await this.prisma.product.findFirst({ where: { id, status: { in: [ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK] } }, include: productInclude });
    if (!product) throw new NotFoundException("Product not found");
    return product;
  }
  /** DSC-05 deterministic related products: same seller first, then same category. */
  public async listRelatedProducts(id: string, limit = 6) {
    const take = Math.min(Math.max(limit, 1), 12);
    const source = await this.getPublic(id);
    const bySeller = await this.prisma.product.findMany({
      where: { sellerProfileId: source.sellerProfileId, status: { in: [ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK] }, id: { not: source.id } },
      include: productInclude,
      orderBy: { createdAt: "desc" },
      take,
    });
    if (bySeller.length >= take || !source.category) return bySeller.slice(0, take);
    const seen = new Set(bySeller.map((p) => p.id));
    const byCategory = await this.prisma.product.findMany({
      where: { category: { equals: source.category, mode: "insensitive" }, status: { in: [ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK] }, id: { not: source.id }, sellerProfileId: { not: source.sellerProfileId } },
      include: productInclude,
      orderBy: { createdAt: "desc" },
      take: take - bySeller.length,
    });
    return [...bySeller, ...byCategory.filter((p) => !seen.has(p.id))].slice(0, take);
  }

  // Cart
  public async getCart(user: Pick<User, "id">) {
    const cart = await this.prisma.cart.findUnique({ where: { userId: user.id }, include: cartInclude });
    if (!cart) return { id: null, items: [], subtotalCents: 0, currency: "BDT" };
    return this.shapeCart(cart);
  }
  public async addToCart(user: Pick<User, "id">, dto: { productId: string; quantity: number }) {
    const product = await this.prisma.product.findUnique({ where: { id: dto.productId }, include: { sellerProfile: true } });
    if (!product || product.status !== ProductStatus.ACTIVE) throw new NotFoundException("Product not available");
    if (product.stockQuantity < dto.quantity) throw new ConflictException("Insufficient stock");
    const cart = await this.prisma.cart.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
    const existingItems = await this.prisma.cartItem.findMany({ where: { cartId: cart.id }, include: { product: true } });
    if (existingItems.length > 0 && existingItems.some((i) => i.product.sellerProfileId !== product.sellerProfileId)) {
      throw new ConflictException("Cart supports one seller at a time. Clear cart before adding items from another seller.");
    }
    const existing = existingItems.find((i) => i.productId === product.id);
    const newQty = (existing?.quantity ?? 0) + dto.quantity;
    if (newQty > 100 || newQty > product.stockQuantity) throw new ConflictException("Invalid quantity for available stock");
    if (existing) await this.prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: newQty } });
    else await this.prisma.cartItem.create({ data: { cartId: cart.id, productId: product.id, quantity: dto.quantity } });
    return this.getCart(user);
  }
  public async updateCartItem(user: Pick<User, "id">, itemId: string, quantity: number) {
    const cart = await this.prisma.cart.findUnique({ where: { userId: user.id } });
    if (!cart) throw new NotFoundException("Cart not found");
    const item = await this.prisma.cartItem.findUnique({ where: { id: itemId }, include: { product: true } });
    if (!item || item.cartId !== cart.id) throw new NotFoundException("Cart item not found");
    if (quantity > item.product.stockQuantity) throw new ConflictException("Insufficient stock");
    await this.prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
    return this.getCart(user);
  }
  public async removeCartItem(user: Pick<User, "id">, itemId: string) {
    const cart = await this.prisma.cart.findUnique({ where: { userId: user.id } });
    if (!cart) throw new NotFoundException("Cart not found");
    const item = await this.prisma.cartItem.findUnique({ where: { id: itemId } });
    if (!item || item.cartId !== cart.id) throw new NotFoundException("Cart item not found");
    await this.prisma.cartItem.delete({ where: { id: item.id } });
    return this.getCart(user);
  }
  public async clearCart(user: Pick<User, "id">) {
    const cart = await this.prisma.cart.findUnique({ where: { userId: user.id } });
    if (cart) await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    return this.getCart(user);
  }

  // Checkout / orders
  public async checkout(user: Pick<User, "id">, dto: { shippingName:string; shippingPhone:string; shippingAddressLine1:string; shippingAddressLine2?:string; shippingCity:string; shippingRegion?:string; shippingPostalCode?:string; shippingCountry?:string; notes?:string; idempotencyKey?:string }) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await this.prisma.productOrder.findUnique({ where: { idempotencyKey }, include: orderInclude });
      if (existing) {
        if (existing.customerId !== user.id) throw new ForbiddenException("Idempotency key conflict");
        return existing;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({ where: { userId: user.id }, include: { items: { include: { product: { include: { images: { orderBy: { sortOrder: "asc" }, take: 1 } } } } } } });
      if (!cart || cart.items.length === 0) throw new BadRequestException("Cart is empty");

      // Lock products
      const productIds = cart.items.map((i) => i.productId);
      await tx.$queryRaw`SELECT id FROM "products" WHERE id IN (${Prisma.join(productIds)}) FOR UPDATE`;
      const products = await tx.product.findMany({ where: { id: { in: productIds } }, include: { sellerProfile: true, images: { orderBy: { sortOrder: "asc" }, take: 1 } } });
      const map = new Map(products.map((p) => [p.id, p]));

      let sellerProfileId: string | null = null;
      let sellerId: string | null = null;
      let currency = "BDT";
      let subtotalCents = 0;
      const lines: Array<{ product: typeof products[number]; quantity: number; unitPriceCents: number; lineTotalCents: number }> = [];

      for (const item of cart.items) {
        const p = map.get(item.productId);
        if (!p || p.status !== ProductStatus.ACTIVE) throw new ConflictException("A cart product is no longer available");
        if (p.sellerProfile.status !== SellerStatus.ACTIVE) throw new ConflictException("Seller is not active");
        if (p.stockQuantity < item.quantity) throw new ConflictException(`Insufficient stock for ${p.title}`);
        if (sellerProfileId && sellerProfileId !== p.sellerProfileId) throw new ConflictException("Only one seller per checkout is supported");
        sellerProfileId = p.sellerProfileId;
        sellerId = p.sellerId;
        currency = p.currency;
        const unitPriceCents = p.priceCents;
        const lineTotalCents = unitPriceCents * item.quantity;
        subtotalCents += lineTotalCents;
        lines.push({ product: p, quantity: item.quantity, unitPriceCents, lineTotalCents });
      }
      if (!sellerProfileId || !sellerId) throw new BadRequestException("Cart is invalid");
      const shippingCents = 0;
      const discountCents = 0;
      const totalCents = subtotalCents + shippingCents - discountCents;
      if (totalCents < 0) throw new BadRequestException("Invalid total");

      const order = await tx.productOrder.create({
        data: {
          orderNumber: this.makeOrderNumber(),
          customerId: user.id,
          sellerId,
          sellerProfileId,
          status: ProductOrderStatus.PENDING_PAYMENT,
          currency,
          subtotalCents,
          shippingCents,
          discountCents,
          totalCents,
          shippingName: dto.shippingName.trim(),
          shippingPhone: dto.shippingPhone.trim(),
          shippingAddressLine1: dto.shippingAddressLine1.trim(),
          shippingAddressLine2: dto.shippingAddressLine2?.trim() || null,
          shippingCity: dto.shippingCity.trim(),
          shippingRegion: dto.shippingRegion?.trim() || null,
          shippingPostalCode: dto.shippingPostalCode?.trim() || null,
          shippingCountry: (dto.shippingCountry ?? "BD").toUpperCase(),
          notes: dto.notes?.trim() || null,
          idempotencyKey,
          items: {
            create: lines.map((l) => ({
              productId: l.product.id,
              sellerProfileId: l.product.sellerProfileId,
              productTitle: l.product.title,
              productSku: l.product.sku,
              productImageUrl: l.product.images[0]?.url ?? null,
              unitPriceCents: l.unitPriceCents,
              quantity: l.quantity,
              lineTotalCents: l.lineTotalCents,
              currency,
            })),
          },
        },
        include: orderInclude,
      });

      for (const l of lines) {
        const nextStock = l.product.stockQuantity - l.quantity;
        await tx.product.update({ where: { id: l.product.id }, data: { stockQuantity: nextStock, status: nextStock <= 0 ? ProductStatus.OUT_OF_STOCK : ProductStatus.ACTIVE } });
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      await tx.notification.create({ data: { recipientId: sellerId, actorId: user.id, type: NotificationType.PRODUCT_ORDER_PLACED, title: "New product order", body: `Product order ${order.orderNumber} was placed (pending payment).`, resourceType: "PRODUCT_ORDER", resourceId: order.id } });
      return order;
    });
  }

  public async listMyProductOrders(user: Pick<User, "id">) {
    return this.prisma.productOrder.findMany({ where: { customerId: user.id }, include: orderInclude, orderBy: { createdAt: "desc" } });
  }
  public async listSellerOrders(user: Pick<User, "id">) {
    const seller = await this.requireSeller(user);
    return this.prisma.productOrder.findMany({ where: { sellerProfileId: seller.id }, include: orderInclude, orderBy: { createdAt: "desc" } });
  }

  /**
   * Seller analytics-lite (SELL-03). Scoped to the caller's own ACTIVE seller
   * profile. Real and test-mode money are returned in separate blocks and
   * never summed together: test settlements (Payment.isTestMode) cannot
   * inflate real sales/earnings. Earnings net subtracts completed
   * EARNING_REVERSAL_SELLER ledger adjustments (mirrors payouts balance).
   */
  public async getSellerAnalytics(user: Pick<User, "id">) {
    const seller = await this.requireSeller(user);
    const settledStatuses = [ProductOrderStatus.PAID, ProductOrderStatus.PROCESSING, ProductOrderStatus.SHIPPED, ProductOrderStatus.DELIVERED];
    const [byStatus, awaitingReal, awaitingTest, lowStock, activeProducts, realAgg, testAgg, realReversals, testReversals, topReal, topTest] = await Promise.all([
      this.prisma.productOrder.groupBy({ by: ["status"], where: { sellerProfileId: seller.id }, _count: { _all: true } }),
      this.prisma.productOrder.count({ where: { sellerProfileId: seller.id, status: ProductOrderStatus.PAID, payment: { isTestMode: false } } }),
      this.prisma.productOrder.count({ where: { sellerProfileId: seller.id, status: ProductOrderStatus.PAID, payment: { isTestMode: true } } }),
      this.prisma.product.findMany({
        where: { sellerProfileId: seller.id, status: { in: [ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK] }, stockQuantity: { lte: LOW_STOCK_THRESHOLD } },
        orderBy: [{ stockQuantity: "asc" }, { title: "asc" }],
        take: 20,
        select: { id: true, title: true, slug: true, status: true, stockQuantity: true, priceCents: true, currency: true },
      }),
      this.prisma.product.count({ where: { sellerProfileId: seller.id, status: ProductStatus.ACTIVE } }),
      this.prisma.sellerEarning.aggregate({ where: { sellerId: user.id, payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: { _all: true } }),
      this.prisma.sellerEarning.aggregate({ where: { sellerId: user.id, payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: { _all: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { freelancerId: user.id, currency: "BDT", payment: { isTestMode: false }, type: LedgerEntryType.ADJUSTMENT, referenceType: "EARNING_REVERSAL_SELLER" }, _sum: { amountCents: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { freelancerId: user.id, currency: "BDT", payment: { isTestMode: true }, type: LedgerEntryType.ADJUSTMENT, referenceType: "EARNING_REVERSAL_SELLER" }, _sum: { amountCents: true } }),
      this.prisma.productOrderItem.groupBy({ by: ["productId", "productTitle"], where: { order: { sellerProfileId: seller.id, status: { in: settledStatuses }, payment: { isTestMode: false } } }, _sum: { quantity: true, lineTotalCents: true }, _count: { _all: true }, orderBy: { _sum: { quantity: "desc" } }, take: 50 }),
      this.prisma.productOrderItem.groupBy({ by: ["productId", "productTitle"], where: { order: { sellerProfileId: seller.id, status: { in: settledStatuses }, payment: { isTestMode: true } } }, _sum: { quantity: true, lineTotalCents: true }, _count: { _all: true }, orderBy: { _sum: { quantity: "desc" } }, take: 50 }),
    ]);

    const ordersByStatus = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Partial<Record<ProductOrderStatus, number>>;
    const topProducts = (rows: typeof topReal) =>
      rows
        .map((r) => ({ productId: r.productId, title: r.productTitle, unitsSold: r._sum.quantity ?? 0, revenueCents: r._sum.lineTotalCents ?? 0, orderLines: r._count._all }))
        .sort((a, b) => b.unitsSold - a.unitsSold || b.revenueCents - a.revenueCents)
        .slice(0, 5);
    const money = (agg: typeof realAgg, reversedCents: number) => {
      const gross = agg._sum.grossAmountCents ?? 0;
      const fee = agg._sum.platformFeeCents ?? 0;
      const net = agg._sum.netAmountCents ?? 0;
      return { grossCents: gross, platformFeeCents: fee, netCents: net, reversedCents, netAfterReversalsCents: net - reversedCents, settlements: agg._count._all };
    };

    return {
      currency: "BDT",
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      activeProducts,
      ordersByStatus,
      awaitingFulfillment: { real: awaitingReal, test: awaitingTest },
      processing: ordersByStatus[ProductOrderStatus.PROCESSING] ?? 0,
      earningsReal: money(realAgg, realReversals._sum.amountCents ?? 0),
      earningsTest: money(testAgg, testReversals._sum.amountCents ?? 0),
      lowStock,
      topProductsReal: topProducts(topReal),
      topProductsTest: topProducts(topTest),
    };
  }
  public async getProductOrder(user: Pick<User, "id">, id: string) {
    const order = await this.prisma.productOrder.findUnique({ where: { id }, include: orderInclude });
    if (!order) throw new NotFoundException("Order not found");
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId: user.id } });
    const isCustomer = order.customerId === user.id;
    const isSeller = seller?.id === order.sellerProfileId;
    if (!isCustomer && !isSeller) throw new ForbiddenException("Access denied");
    return order;
  }

  public async sellerUpdateOrderStatus(user: Pick<User, "id">, id: string, status: ProductOrderStatus, trackingCarrier?: string, trackingNumber?: string) {
    const seller = await this.requireSeller(user);
    const order = await this.prisma.productOrder.findUnique({ where: { id }, include: orderInclude });
    if (!order || order.sellerProfileId !== seller.id) throw new NotFoundException("Order not found");
    this.assertSellerTransition(order.status, status);
    if ((status === ProductOrderStatus.SHIPPED || status === ProductOrderStatus.DELIVERED) && order.status === ProductOrderStatus.PENDING_PAYMENT) {
      throw new ConflictException("Unpaid order cannot be fulfilled");
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.productOrder.update({ where: { id: order.id }, data: { status, trackingCarrier: trackingCarrier?.trim() || order.trackingCarrier, trackingNumber: trackingNumber?.trim() || order.trackingNumber, shippedAt: status === ProductOrderStatus.SHIPPED ? new Date() : order.shippedAt, deliveredAt: status === ProductOrderStatus.DELIVERED ? new Date() : order.deliveredAt, cancelledAt: status === ProductOrderStatus.CANCELLED ? new Date() : order.cancelledAt }, include: orderInclude });
      if (status === ProductOrderStatus.CANCELLED) await this.restoreStock(tx, order.id);
      return u;
    });
    await this.notifications.create({ recipientId: order.customerId, actorId: user.id, type: NotificationType.PRODUCT_ORDER_STATUS_CHANGED, title: "Product order updated", body: `Your product order ${order.orderNumber} is now ${status}.`, resourceType: "PRODUCT_ORDER", resourceId: order.id }).catch(() => undefined);
    return updated;
  }

  public async customerCancelOrder(user: Pick<User, "id">, id: string) {
    const order = await this.prisma.productOrder.findUnique({ where: { id }, include: { items: true } });
    if (!order) throw new NotFoundException("Order not found");
    if (order.customerId !== user.id) throw new ForbiddenException("Access denied");
    if (!([ProductOrderStatus.PENDING_PAYMENT, ProductOrderStatus.PAYMENT_PENDING] as ProductOrderStatus[]).includes(order.status)) throw new ConflictException("Only unpaid orders can be cancelled by customer");
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.productOrder.update({ where: { id: order.id }, data: { status: ProductOrderStatus.CANCELLED, cancelledAt: new Date() }, include: orderInclude });
      await this.restoreStock(tx, order.id);
      return u;
    });
    await this.notifications.create({ recipientId: order.sellerId, actorId: user.id, type: NotificationType.ORDER_CANCELLED, title: "Product order cancelled", body: `Product order ${order.orderNumber} was cancelled by customer.`, resourceType: "PRODUCT_ORDER", resourceId: order.id }).catch(() => undefined);
    return updated;
  }

  private async restoreStock(tx: Prisma.TransactionClient, orderId: string) {
    const items = await tx.productOrderItem.findMany({ where: { orderId } });
    for (const item of items) {
      const product = await tx.product.findUnique({ where: { id: item.productId } });
      if (!product) continue;
      const next = product.stockQuantity + item.quantity;
      await tx.product.update({ where: { id: product.id }, data: { stockQuantity: next, status: product.status === ProductStatus.ARCHIVED ? ProductStatus.ARCHIVED : (next > 0 ? ProductStatus.ACTIVE : ProductStatus.OUT_OF_STOCK) } });
    }
  }

  private assertSellerTransition(from: ProductOrderStatus, to: ProductOrderStatus) {
    const allowed: Record<ProductOrderStatus, ProductOrderStatus[]> = {
      [ProductOrderStatus.PENDING_PAYMENT]: [ProductOrderStatus.CANCELLED],
      [ProductOrderStatus.PAYMENT_PENDING]: [ProductOrderStatus.CANCELLED],
      [ProductOrderStatus.PAID]: [ProductOrderStatus.PROCESSING, ProductOrderStatus.REFUND_REQUESTED],
      [ProductOrderStatus.PROCESSING]: [ProductOrderStatus.SHIPPED, ProductOrderStatus.CANCELLED],
      [ProductOrderStatus.SHIPPED]: [ProductOrderStatus.DELIVERED],
      [ProductOrderStatus.DELIVERED]: [],
      [ProductOrderStatus.CANCELLED]: [],
      [ProductOrderStatus.REFUND_REQUESTED]: [ProductOrderStatus.REFUNDED],
      [ProductOrderStatus.REFUNDED]: [],
    };
    if (!allowed[from].includes(to)) throw new ConflictException(`Cannot transition order from ${from} to ${to}`);
  }

  private shapeCart(cart: Prisma.CartGetPayload<{ include: typeof cartInclude }>) {
    const items = cart.items.map((i) => ({ ...i, lineTotalCents: i.product.priceCents * i.quantity, currency: i.product.currency }));
    const subtotalCents = items.reduce((s: number, i) => s + i.lineTotalCents, 0);
    const currency = items[0]?.currency ?? "BDT";
    return { id: cart.id, items, subtotalCents, currency };
  }
  private validatePrice(priceCents: number, compareAtPriceCents?: number) {
    if (!Number.isInteger(priceCents) || priceCents < 0) throw new BadRequestException("Invalid price");
    if (compareAtPriceCents !== undefined && compareAtPriceCents !== null && (!Number.isInteger(compareAtPriceCents) || compareAtPriceCents < 0)) throw new BadRequestException("Invalid compare-at price");
  }
  private validateStock(stock: number) { if (!Number.isInteger(stock) || stock < 0) throw new BadRequestException("Invalid stock"); }
  private async uniqueSellerSlug(name: string) { const base = name.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,50) || 'seller'; let slug=base,n=1; while(await this.prisma.sellerProfile.findUnique({where:{slug}})){ n++; slug=`${base}-${n}`;} return slug; }
  private async uniqueProductSlug(title: string) { const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60) || 'product'; let slug=base,n=1; while(await this.prisma.product.findUnique({where:{slug}})){ n++; slug=`${base}-${n}`;} return slug; }
  private makeOrderNumber() { const d=new Date(); return `PO-${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,'0')}${String(d.getUTCDate()).padStart(2,'0')}-${Math.random().toString(36).toUpperCase().slice(2,8)}`; }
}
