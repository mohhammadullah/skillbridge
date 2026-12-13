import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { NotificationType } from "@skillbridge/prisma";
import type { Prisma } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
import { haversineKm, matchesArea, type AreaLike } from "../location/service-area.util";
import type { SavedSearchFiltersDto } from "./dto/saved-search.dto";

export type SavedSearchFilters = {
  q?: string;
  category?: string;
  type?: string;
  deliveryMode?: string;
  city?: string;
  district?: string;
  minPrice?: number;
  maxPrice?: number;
  lat?: number;
  lng?: number;
  radiusKm?: number;
};

export type AlertableService = {
  id: string;
  title: string;
  description: string;
  type: string;
  deliveryMode: string;
  priceCents: number;
  locationCity?: string | null;
  category?: { slug: string } | null;
  areas?: AreaLike[];
};

function norm(v?: string | null): string {
  return (v ?? "").trim().toLowerCase();
}

/** Drop empty fields and validate cross-field rules; returns the stored JSON shape. */
export function normalizeSavedSearchFilters(input: SavedSearchFiltersDto): SavedSearchFilters {
  const out: SavedSearchFilters = {};
  if (input.q?.trim()) out.q = input.q.trim().slice(0, 120);
  if (input.category?.trim()) out.category = input.category.trim().toLowerCase().slice(0, 120);
  if (input.type) out.type = input.type;
  if (input.deliveryMode) out.deliveryMode = input.deliveryMode;
  if (input.city?.trim()) out.city = input.city.trim().slice(0, 120);
  if (input.district?.trim()) out.district = input.district.trim().slice(0, 120);
  if (input.minPrice !== undefined) out.minPrice = input.minPrice;
  if (input.maxPrice !== undefined) out.maxPrice = input.maxPrice;
  if (input.lat !== undefined || input.lng !== undefined) {
    if (input.lat === undefined || input.lng === undefined) {
      throw new BadRequestException("lat and lng must be provided together in saved search filters");
    }
    out.lat = input.lat;
    out.lng = input.lng;
    out.radiusKm = Math.min(100, Math.max(1, input.radiusKm ?? 25));
  }
  if (out.minPrice !== undefined && out.maxPrice !== undefined && out.maxPrice < out.minPrice) {
    throw new BadRequestException("maxPrice must be greater than or equal to minPrice");
  }
  return out;
}

/**
 * Deterministic matcher (DSC-01 alerts): mirrors the public service search
 * semantics — q contains, category slug equals, type/mode equals, price range
 * on priceCents, city contains (legacy or any area), district equals (any
 * area), radius within any coordinate area. Empty filters match everything.
 */
export function matchesSavedSearch(filters: SavedSearchFilters, service: AlertableService): boolean {
  if (filters.q) {
    const q = norm(filters.q);
    if (!norm(service.title).includes(q) && !norm(service.description).includes(q)) return false;
  }
  if (filters.category && norm(service.category?.slug) !== norm(filters.category)) return false;
  if (filters.type && service.type !== filters.type) return false;
  if (filters.deliveryMode && service.deliveryMode !== filters.deliveryMode) return false;
  if (filters.minPrice !== undefined && service.priceCents < filters.minPrice) return false;
  if (filters.maxPrice !== undefined && service.priceCents > filters.maxPrice) return false;
  const areas = service.areas ?? [];
  if (filters.city) {
    const c = norm(filters.city);
    const cityHit = norm(service.locationCity).includes(c) || areas.some((a) => norm(a.city).includes(c));
    if (!cityHit) return false;
  }
  if (filters.district) {
    const d = norm(filters.district);
    if (!areas.some((a) => norm(a.district) === d)) return false;
  }
  if (filters.lat !== undefined && filters.lng !== undefined) {
    const radius = filters.radiusKm ?? 25;
    const hit = areas.some((a) =>
      a.latitude != null && a.longitude != null ? haversineKm(filters.lat as number, filters.lng as number, a.latitude, a.longitude) <= radius : matchesArea(a, { latitude: filters.lat, longitude: filters.lng }),
    );
    if (!hit) return false;
  }
  return true;
}

@Injectable()
export class SavedSearchesService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  public async create(user: Pick<User, "id">, input: { name?: string; filters: SavedSearchFiltersDto; alertEnabled?: boolean }) {
    const filters = normalizeSavedSearchFilters(input.filters);
    return this.prisma.savedSearch.create({
      data: {
        userId: user.id,
        name: input.name?.trim() ? input.name.trim().slice(0, 120) : null,
        filters: filters as unknown as Prisma.InputJsonValue,
        alertEnabled: input.alertEnabled ?? false,
      },
    });
  }

  public async listMine(user: Pick<User, "id">) {
    return this.prisma.savedSearch.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }

  public async update(user: Pick<User, "id">, id: string, input: { name?: string; filters?: SavedSearchFiltersDto; alertEnabled?: boolean }) {
    const existing = await this.prisma.savedSearch.findFirst({ where: { id, userId: user.id }, select: { id: true } });
    if (!existing) throw new NotFoundException("Saved search not found");
    return this.prisma.savedSearch.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name?.trim() ? input.name.trim().slice(0, 120) : null } : {}),
        ...(input.filters !== undefined ? { filters: normalizeSavedSearchFilters(input.filters) as unknown as Prisma.InputJsonValue } : {}),
        ...(input.alertEnabled !== undefined ? { alertEnabled: input.alertEnabled } : {}),
      },
    });
  }

  public async remove(user: Pick<User, "id">, id: string) {
    const deleted = await this.prisma.savedSearch.deleteMany({ where: { id, userId: user.id } });
    if (deleted.count === 0) throw new NotFoundException("Saved search not found");
    return { id, deleted: true as const };
  }

  /**
   * Alert owners whose enabled saved searches match a newly approved service.
   * Each (savedSearch, service) pair alerts at most once (alertedServiceIds),
   * and email copies remain subject to per-user preferences via the mail layer.
   */
  public async notifyForApprovedService(service: AlertableService): Promise<number> {
    const candidates = await this.prisma.savedSearch.findMany({
      where: { alertEnabled: true },
      select: { id: true, userId: true, name: true, filters: true, alertedServiceIds: true },
    });
    let sent = 0;
    for (const candidate of candidates) {
      const filters = (candidate.filters ?? {}) as SavedSearchFilters;
      if (candidate.alertedServiceIds.includes(service.id)) continue;
      if (!matchesSavedSearch(filters, service)) continue;
      const created = await this.notifications.create({
        recipientId: candidate.userId,
        type: NotificationType.SEARCH_ALERT,
        title: candidate.name ? `New match for "${candidate.name}"` : "New match for your saved search",
        body: service.title,
        resourceType: "SAVED_SEARCH",
        resourceId: candidate.id,
      });
      const nextIds = [...candidate.alertedServiceIds, service.id].slice(-100);
      await this.prisma.savedSearch.update({
        where: { id: candidate.id },
        data: { alertedServiceIds: nextIds, lastAlertedAt: new Date() },
      });
      if (created) sent++;
    }
    return sent;
  }
}
