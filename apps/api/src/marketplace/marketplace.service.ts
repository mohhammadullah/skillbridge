import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, ServiceStatus } from "@skillbridge/prisma";
import type { DeliveryMode, ServiceType, User } from "@skillbridge/prisma";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";
import type { CreateServiceDto } from "./dto/create-service.dto";
import type { ListServicesQueryDto } from "./dto/list-services-query.dto";
import { ServiceSort } from "./dto/list-services-query.dto";
import type { UpdateServiceDto } from "./dto/update-service.dto";
import { validateAreasInput, hasAnyAreaInput } from "../location/service-area.util";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { SavedSearchesService } from "../saved-searches/saved-searches.service";

const serviceInclude = {
  category: true,
  owner: { select: { id: true, name: true, role: true } },
  images: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }] },
  areas: { orderBy: [{ createdAt: "asc" as const }] },
} satisfies Prisma.ServiceInclude;

type ServiceWithRelations = Prisma.ServiceGetPayload<{ include: typeof serviceInclude }>;

export interface PaginatedResult<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

@Injectable()
export class MarketplaceService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AdminAuditService,
    private readonly savedSearchAlerts?: SavedSearchesService,
  ) {}

  public async listCategories() {
    return this.prisma.serviceCategory.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { services: true } } },
    });
  }

  public async createCategory(actor: Pick<User, "id">, input: { name: string; slug?: string; description?: string }) {
    const name = input.name.trim();
    if (!name) {
      throw new BadRequestException("Category name is required");
    }
    const slug = this.slugify(input.slug?.trim() || name);
    if (!slug) {
      throw new BadRequestException("Category slug is invalid");
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const category = await tx.serviceCategory.create({
          data: { name, slug, description: this.nullable(input.description) },
        });
        await this.audit.log(tx, { actorId: actor.id, action: "SERVICE_CATEGORY_CREATED", entityType: "ServiceCategory", entityId: category.id, summary: `Service category ${category.id} created`, metadata: { name: category.name, slug: category.slug } });
        return category;
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Category slug already exists");
      }
      throw error;
    }
  }

  public async deleteCategorySafely(actor: Pick<User, "id">, id: string): Promise<{ id: string; deleted: true }> {
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.serviceCategory.findUnique({
        where: { id },
        select: { id: true, name: true, slug: true, _count: { select: { services: true } } },
      });
      if (!category) {
        throw new NotFoundException("Category not found");
      }
      if (category._count.services > 0) {
        throw new ConflictException(
          `Category cannot be deleted because it has ${category._count.services} service(s). Reassign or remove services first.`,
        );
      }

      await tx.serviceCategory.delete({ where: { id: category.id } });
      await this.audit.log(tx, { actorId: actor.id, action: "SERVICE_CATEGORY_DELETED", entityType: "ServiceCategory", entityId: category.id, summary: `Service category ${category.id} deleted`, metadata: { name: category.name, slug: category.slug, serviceCount: category._count.services } });
      return { id: category.id, deleted: true as const };
    });
  }

  public async listPublicServices(query: ListServicesQueryDto): Promise<PaginatedResult<ServiceWithRelations>> {
    const where = await this.buildPublicWhereWithGeo(query);
    return this.listWhere(where, query);
  }

  private async buildPublicWhereWithGeo(query: ListServicesQueryDto): Promise<Prisma.ServiceWhereInput> {
    const where = this.buildPublicWhere(query);
    const hasLat = query.lat !== undefined && query.lat !== null;
    const hasLng = query.lng !== undefined && query.lng !== null;
    if (hasLat !== hasLng) throw new BadRequestException("lat and lng must be provided together");
    if (hasLat && hasLng) {
      const radiusKm = Math.min(100, Math.max(1, query.radiusKm ?? 25));
      const ids = await this.resolveAreaRadiusIds(query.lat as number, query.lng as number, radiusKm);
      where.id = { in: ids.length ? ids : ["__none__"] };
    }
    return where;
  }

  private async resolveAreaRadiusIds(lat: number, lng: number, radiusKm: number): Promise<string[]> {
    const latDelta = radiusKm / 111;
    const lngDelta = radiusKm / (111 * Math.max(Math.cos((lat * Math.PI) / 180), 0.2));
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT DISTINCT s.id FROM "services" s
      JOIN "service_areas" a ON a."serviceId" = s.id
      WHERE s."status" = 'APPROVED' AND s."isActive" = true
        AND a."latitude" IS NOT NULL AND a."longitude" IS NOT NULL
        AND a."latitude" BETWEEN ${lat - latDelta} AND ${lat + latDelta}
        AND a."longitude" BETWEEN ${lng - lngDelta} AND ${lng + lngDelta}
        AND (6371 * acos(least(1, greatest(-1,
          sin(radians(${lat})) * sin(radians(a."latitude"))
          + cos(radians(${lat})) * cos(radians(a."latitude")) * cos(radians(${lng} - a."longitude"))
        )))) <= ${radiusKm}
    `);
    return rows.map((r) => r.id);
  }

  public async listPublicServicesByCategorySlug(categorySlug: string, query: ListServicesQueryDto): Promise<PaginatedResult<ServiceWithRelations> & { category: { id: string; name: string; slug: string; description: string | null } }> {
    const category = await this.prisma.serviceCategory.findUnique({ where: { slug: categorySlug } });
    if (!category) {
      throw new NotFoundException("Category not found");
    }
    const geoWhere = await this.buildPublicWhereWithGeo(query);
    const where = { ...geoWhere, categoryId: category.id };
    const result = await this.listWhere(where, query);
    return { ...result, category };
  }

  public async getPublicServiceBySlug(slug: string): Promise<ServiceWithRelations> {
    const service = await this.prisma.service.findFirst({
      where: { slug, status: ServiceStatus.APPROVED, isActive: true },
      include: serviceInclude,
    });
    if (!service) {
      throw new NotFoundException("Service not found");
    }
    return service;
  }

  /** DSC-05 deterministic related services: same category, ranked by published booking-review rating, then recency. */
  public async listRelatedServices(slug: string, limit = 6): Promise<ServiceWithRelations[]> {
    const take = Math.min(Math.max(limit, 1), 12);
    const source = await this.getPublicServiceBySlug(slug);
    const candidates = await this.prisma.service.findMany({
      where: { categoryId: source.categoryId, status: ServiceStatus.APPROVED, isActive: true, id: { not: source.id } },
      include: serviceInclude,
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    if (candidates.length === 0) return [];
    const ids = candidates.map((c) => c.id);
    const ratingRows = await this.prisma.$queryRaw<Array<{ serviceId: string; avg: number | null }>>(Prisma.sql`
      SELECT b."serviceId" AS "serviceId", AVG(r.rating)::float AS avg
      FROM "reviews" r
      JOIN "bookings" b ON b.id = r."bookingId"
      WHERE r.status = 'PUBLISHED' AND b."serviceId" = ANY(${ids}::text[])
      GROUP BY b."serviceId"
    `);
    const ratings = new Map(ratingRows.map((r) => [r.serviceId, r.avg ?? 0]));
    return candidates
      .sort((a, b) => {
        const byRating = (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0);
        return byRating !== 0 ? byRating : b.createdAt.getTime() - a.createdAt.getTime();
      })
      .slice(0, take);
  }

  public async listMyServices(ownerId: string, query: ListServicesQueryDto): Promise<PaginatedResult<ServiceWithRelations>> {
    const where: Prisma.ServiceWhereInput = { ownerId, ...this.buildCommonFilters(query) };
    return this.listWhere(where, query);
  }

  public async createService(owner: Pick<User, "id" | "role">, dto: CreateServiceDto): Promise<ServiceWithRelations> {
    if (owner.role !== "FREELANCER") {
      throw new ForbiddenException("Only freelancers can create services");
    }

    await this.ensureCategoryExists(dto.categoryId);
    const areasError = validateAreasInput(dto.areas);
    if (areasError) throw new BadRequestException(areasError);
    this.validatePhysicalLocation(dto.type, dto.deliveryMode, dto.locationCity, dto.locationCountry, dto.locationNotes, hasAnyAreaInput(dto.areas));

    const slug = await this.generateUniqueSlug(dto.title);

    try {
      return await this.prisma.service.create({
        data: {
          title: dto.title.trim(),
          slug,
          description: dto.description.trim(),
          categoryId: dto.categoryId,
          ownerId: owner.id, // never trust client owner
          type: dto.type,
          deliveryMode: dto.deliveryMode,
          status: ServiceStatus.PENDING_APPROVAL,
          isActive: true,
          priceCents: dto.priceCents,
          currency: dto.currency ?? "BDT",
          deliveryTimeDays: dto.deliveryTimeDays,
          locationCity: this.nullable(dto.locationCity),
          locationCountry: this.nullable(dto.locationCountry),
          locationNotes: this.nullable(dto.locationNotes),
          images: dto.images?.length
            ? {
                create: dto.images.map((img, index) => ({
                  url: img.url.trim(),
                  altText: this.nullable(img.altText),
                  sortOrder: img.sortOrder ?? index,
                })),
              }
            : undefined,
          areas: dto.areas?.length
            ? {
                create: dto.areas.map((a) => ({
                  city: this.nullable(a.city),
                  district: this.nullable(a.district),
                  division: this.nullable(a.division),
                  country: this.nullable(a.country),
                  label: this.nullable(a.label),
                  latitude: a.latitude ?? null,
                  longitude: a.longitude ?? null,
                  radiusKm: a.radiusKm ?? null,
                })),
              }
            : undefined,
        },
        include: serviceInclude,
      });
    } catch (error: unknown) {
      this.handlePrismaWriteError(error);
    }
  }

  public async updateService(owner: Pick<User, "id" | "role">, serviceId: string, dto: UpdateServiceDto): Promise<ServiceWithRelations> {
    const existing = await this.getOwnedServiceOrThrow(owner, serviceId);

    if (dto.categoryId) {
      await this.ensureCategoryExists(dto.categoryId);
    }

    const nextType = dto.type ?? existing.type;
    const nextDeliveryMode = dto.deliveryMode ?? existing.deliveryMode;
    const nextCity = dto.locationCity !== undefined ? dto.locationCity : existing.locationCity;
    const nextCountry = dto.locationCountry !== undefined ? dto.locationCountry : existing.locationCountry;
    const nextNotes = dto.locationNotes !== undefined ? dto.locationNotes : existing.locationNotes;
    const areasError = validateAreasInput(dto.areas);
    if (areasError) throw new BadRequestException(areasError);
    const nextAreas = dto.areas !== undefined ? dto.areas : existing.areas;
    this.validatePhysicalLocation(nextType, nextDeliveryMode, nextCity, nextCountry, nextNotes, hasAnyAreaInput(nextAreas));

    const nextTitle = dto.title?.trim();
    const slug = nextTitle && nextTitle !== existing.title ? await this.generateUniqueSlug(nextTitle, existing.id) : undefined;

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.images) {
          await tx.serviceImage.deleteMany({ where: { serviceId: existing.id } });
        }
        if (dto.areas !== undefined) {
          await tx.serviceArea.deleteMany({ where: { serviceId: existing.id } });
        }

        return tx.service.update({
          where: { id: existing.id },
          data: {
            ...(nextTitle ? { title: nextTitle } : {}),
            ...(slug ? { slug } : {}),
            ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
            ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
            ...(dto.type ? { type: dto.type } : {}),
            ...(dto.deliveryMode ? { deliveryMode: dto.deliveryMode } : {}),
            ...(dto.priceCents !== undefined ? { priceCents: dto.priceCents } : {}),
            ...(dto.currency ? { currency: dto.currency } : {}),
            ...(dto.deliveryTimeDays !== undefined ? { deliveryTimeDays: dto.deliveryTimeDays } : {}),
            ...(dto.locationCity !== undefined ? { locationCity: this.nullable(dto.locationCity) } : {}),
            ...(dto.locationCountry !== undefined ? { locationCountry: this.nullable(dto.locationCountry) } : {}),
            ...(dto.locationNotes !== undefined ? { locationNotes: this.nullable(dto.locationNotes) } : {}),
            ...(dto.images
              ? {
                  images: {
                    create: dto.images.map((img, index) => ({
                      url: img.url.trim(),
                      altText: this.nullable(img.altText),
                      sortOrder: img.sortOrder ?? index,
                    })),
                  },
                }
              : {}),
            ...(dto.areas !== undefined && dto.areas.length
              ? {
                  areas: {
                    create: dto.areas.map((a) => ({
                      city: this.nullable(a.city),
                      district: this.nullable(a.district),
                      division: this.nullable(a.division),
                      country: this.nullable(a.country),
                      label: this.nullable(a.label),
                      latitude: a.latitude ?? null,
                      longitude: a.longitude ?? null,
                      radiusKm: a.radiusKm ?? null,
                    })),
                  },
                }
              : {}),
            // Any owner edit requires re-approval before public visibility.
            status: ServiceStatus.PENDING_APPROVAL,
          },
          include: serviceInclude,
        });
      });
    } catch (error: unknown) {
      this.handlePrismaWriteError(error);
    }
  }

  public async deleteService(owner: Pick<User, "id" | "role">, serviceId: string): Promise<void> {
    const existing = await this.getOwnedServiceOrThrow(owner, serviceId);
    // F-1: Booking.serviceId is onDelete: Restrict — a service with booking
    // history must never be hard-deleted (the DB would reject it anyway).
    // Archive instead: ARCHIVED + isActive=false removes it from every public
    // query (public where requires APPROVED + isActive) while historical
    // bookings stay readable. Zero-booking services hard-delete as before.
    const bookingCount = await this.prisma.booking.count({ where: { serviceId: existing.id } });
    if (bookingCount > 0) {
      await this.prisma.service.update({
        where: { id: existing.id },
        data: { status: ServiceStatus.ARCHIVED, isActive: false },
      });
      return;
    }
    try {
      await this.prisma.service.delete({ where: { id: existing.id } });
    } catch (error: unknown) {
      // Backstop for the count/delete race (a booking created in between):
      // surface a meaningful 409, never an unhandled 500.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new ConflictException("Service has bookings and cannot be deleted; archive it instead");
      }
      throw error;
    }
  }

  public async listPendingAdminServices(query: ListServicesQueryDto): Promise<PaginatedResult<ServiceWithRelations>> {
    const where: Prisma.ServiceWhereInput = { status: ServiceStatus.PENDING_APPROVAL, ...this.buildCommonFilters(query) };
    return this.listWhere(where, query);
  }

  public async approveService(actor: Pick<User, "id">, serviceId: string): Promise<ServiceWithRelations> {
    const approved = await this.prisma.$transaction(async (tx) => {
      const service = await tx.service.findUnique({ where: { id: serviceId }, include: serviceInclude });
      if (!service) {
        throw new NotFoundException("Service not found");
      }
      if (service.status === ServiceStatus.APPROVED) {
        return service;
      }
      const updated = await tx.service.update({
        where: { id: serviceId },
        data: { status: ServiceStatus.APPROVED, isActive: true },
        include: serviceInclude,
      });
      await this.audit.log(tx, { actorId: actor.id, action: "SERVICE_APPROVED", entityType: "SERVICE", entityId: serviceId, summary: `Service ${serviceId} approved`, metadata: { fromStatus: service.status, toStatus: ServiceStatus.APPROVED, ownerId: service.ownerId } });
      return updated;
    });
    // DSC-01 saved-search alerts (best-effort: never fail the approval).
    if (approved.status === ServiceStatus.APPROVED && this.savedSearchAlerts) {
      try {
        await this.savedSearchAlerts.notifyForApprovedService(approved);
      } catch {
        /* alert failures must not break approval */
      }
    }
    return approved;
  }

  public async rejectService(actor: Pick<User, "id">, serviceId: string): Promise<ServiceWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      const service = await tx.service.findUnique({ where: { id: serviceId }, include: serviceInclude });
      if (!service) {
        throw new NotFoundException("Service not found");
      }
      if (service.status === ServiceStatus.REJECTED) {
        return service;
      }
      const updated = await tx.service.update({
        where: { id: serviceId },
        data: { status: ServiceStatus.REJECTED },
        include: serviceInclude,
      });
      await this.audit.log(tx, { actorId: actor.id, action: "SERVICE_REJECTED", entityType: "SERVICE", entityId: serviceId, summary: `Service ${serviceId} rejected`, metadata: { fromStatus: service.status, toStatus: ServiceStatus.REJECTED, ownerId: service.ownerId } });
      return updated;
    });
  }

  private async getOwnedServiceOrThrow(owner: Pick<User, "id" | "role">, serviceId: string): Promise<ServiceWithRelations> {
    const service = await this.prisma.service.findUnique({ where: { id: serviceId }, include: serviceInclude });
    if (!service) {
      throw new NotFoundException("Service not found");
    }
    if (owner.role !== "ADMIN" && service.ownerId !== owner.id) {
      throw new ForbiddenException("You do not have access to this service");
    }
    return service;
  }

  private buildPublicWhere(query: ListServicesQueryDto): Prisma.ServiceWhereInput {
    return {
      status: ServiceStatus.APPROVED,
      isActive: true,
      ...this.buildCommonFilters(query),
    };
  }

  private buildCommonFilters(query: ListServicesQueryDto): Prisma.ServiceWhereInput {
    const where: Prisma.ServiceWhereInput = {};

    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: "insensitive" } },
        { description: { contains: query.q, mode: "insensitive" } },
      ];
    }
    if (query.category) {
      where.category = { is: { slug: query.category } };
    }
    if (query.type) {
      where.type = query.type;
    }
    if (query.deliveryMode) {
      where.deliveryMode = query.deliveryMode;
    }
    if (query.city) {
      const cityCondition: Prisma.ServiceWhereInput = {
        OR: [
          { locationCity: { contains: query.city, mode: "insensitive" } },
          { areas: { some: { city: { contains: query.city, mode: "insensitive" } } } },
        ],
      };
      if (where.OR) {
        where.AND = [...((where.AND as Prisma.ServiceWhereInput[]) ?? []), cityCondition];
      } else {
        Object.assign(where, cityCondition);
      }
    }
    if (query.district) {
      const districtCondition: Prisma.ServiceWhereInput = {
        areas: { some: { district: { equals: query.district, mode: "insensitive" } } },
      };
      where.AND = [...((where.AND as Prisma.ServiceWhereInput[]) ?? []), districtCondition];
    }
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const price: Prisma.IntFilter = {};
      if (query.minPrice !== undefined) {
        price.gte = query.minPrice;
      }
      if (query.maxPrice !== undefined) {
        price.lte = query.maxPrice;
      }
      where.priceCents = price;
    }

    return where;
  }

  private orderBy(sort: ServiceSort | undefined): Prisma.ServiceOrderByWithRelationInput[] {
    switch (sort) {
      case ServiceSort.PRICE_ASC:
        return [{ priceCents: "asc" }, { createdAt: "desc" }];
      case ServiceSort.PRICE_DESC:
        return [{ priceCents: "desc" }, { createdAt: "desc" }];
      case ServiceSort.NEWEST:
      default:
        return [{ createdAt: "desc" }];
    }
  }

  private async listWhere(where: Prisma.ServiceWhereInput, query: ListServicesQueryDto): Promise<PaginatedResult<ServiceWithRelations>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({ where, include: serviceInclude, orderBy: this.orderBy(query.sort), skip, take: limit }),
      this.prisma.service.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private async ensureCategoryExists(categoryId: string): Promise<void> {
    const category = await this.prisma.serviceCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!category) {
      throw new BadRequestException("Invalid category reference");
    }
  }

  private validatePhysicalLocation(
    type: ServiceType,
    deliveryMode: DeliveryMode,
    city: string | null | undefined,
    country: string | null | undefined,
    notes: string | null | undefined,
    hasAreas = false,
  ): void {
    const hasLocation = Boolean(this.nullable(city) || this.nullable(country) || this.nullable(notes) || hasAreas);

    if (type === "PHYSICAL" && !hasLocation) {
      throw new BadRequestException("Physical services must include location information");
    }
    if (deliveryMode === "ONSITE" && !hasLocation) {
      throw new BadRequestException("On-site services must include location information");
    }
    if (type === "DIGITAL" && deliveryMode === "ONSITE") {
      throw new BadRequestException("Digital services cannot use on-site delivery mode");
    }
  }

  private async generateUniqueSlug(title: string, ignoreId?: string): Promise<string> {
    const base = this.slugify(title);
    if (!base) {
      throw new BadRequestException("Title cannot produce a valid slug");
    }

    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const existing = await this.prisma.service.findUnique({ where: { slug: candidate }, select: { id: true } });
      if (!existing || existing.id === ignoreId) {
        return candidate;
      }
    }

    throw new ConflictException("Unable to generate a unique slug");
  }

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80);
  }

  private nullable(value: string | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }

  private handlePrismaWriteError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictException("A service with this slug already exists");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      throw new BadRequestException("Invalid related record reference");
    }
    throw error;
  }
}
