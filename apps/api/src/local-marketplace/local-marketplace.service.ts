import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { LocalBusinessInquiryStatus, LocalBusinessStatus, NotificationType, Prisma, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

const businessInclude = {
  category: true,
  hours: { orderBy: [{ dayOfWeek: "asc" as const }, { openTime: "asc" as const }] },
  overrides: { orderBy: { date: "asc" as const } },
  sellerProfile: { select: { id: true, displayName: true, slug: true } },
  appointmentProviderProfile: { select: { id: true, displayName: true, slug: true } },
} satisfies Prisma.LocalBusinessInclude;

export const INQUIRY_TRANSITIONS: Record<LocalBusinessInquiryStatus, LocalBusinessInquiryStatus[]> = {
  [LocalBusinessInquiryStatus.OPEN]: [LocalBusinessInquiryStatus.RESPONDED, LocalBusinessInquiryStatus.CLOSED, LocalBusinessInquiryStatus.SPAM],
  [LocalBusinessInquiryStatus.RESPONDED]: [LocalBusinessInquiryStatus.OPEN, LocalBusinessInquiryStatus.CLOSED, LocalBusinessInquiryStatus.SPAM],
  [LocalBusinessInquiryStatus.CLOSED]: [LocalBusinessInquiryStatus.OPEN],
  [LocalBusinessInquiryStatus.SPAM]: [],
};

export function assertInquiryTransition(from: LocalBusinessInquiryStatus, to: LocalBusinessInquiryStatus) {
  if (from === to) return; // note-only updates stay allowed in any state
  if (!INQUIRY_TRANSITIONS[from]?.includes(to)) {
    throw new ConflictException(`Cannot move inquiry from ${from} to ${to}`);
  }
}

function slugify(v: string) { return v.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "business"; }
function assertTimezone(tz: string) { try { Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date()); } catch { throw new BadRequestException("Invalid timezone"); } }
function validateCoords(lat?: number, lon?: number) {
  if ((lat === undefined) !== (lon === undefined)) throw new BadRequestException("latitude and longitude must be provided together");
  if (lat !== undefined && (lat < -90 || lat > 90)) throw new BadRequestException("Invalid latitude");
  if (lon !== undefined && (lon < -180 || lon > 180)) throw new BadRequestException("Invalid longitude");
}

@Injectable()
export class LocalMarketplaceService {
  public constructor(private readonly prisma: PrismaService, private readonly audit: AdminAuditService) {}

  private async uniqueSlug(name: string) { const base = slugify(name); let slug = base, n = 1; while (await this.prisma.localBusiness.findUnique({ where: { slug } })) { n++; slug = `${base}-${n}`; } return slug; }
  private async requireOwnedBusiness(userId: string, id: string) { const b = await this.prisma.localBusiness.findUnique({ where: { id }, include: businessInclude }); if (!b || b.ownerId !== userId) throw new NotFoundException("Business not found"); return b; }

  public async listCategories() {
    // seed minimal defaults if empty (DB-backed, no fake businesses)
    const count = await this.prisma.localBusinessCategory.count();
    if (count === 0) {
      const defaults = ["Grocery & Daily Needs","Electronics & Gadgets","Home Appliances","Repair & Maintenance","Restaurants & Food","Pharmacy","Fashion & Clothing","Beauty & Salon","Education & Training","Health & Wellness","Fitness & Sports","Automotive","Travel & Tourism","Professional Services","Other"];
      await this.prisma.localBusinessCategory.createMany({ data: defaults.map((name, i) => ({ name, slug: slugify(name), sortOrder: i, isActive: true })) });
    }
    return this.prisma.localBusinessCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  }

  public async create(user: Pick<User, "id">, dto: { name:string; description:string; categoryId?:string; subcategory?:string; logoUrl?:string; coverImageUrl?:string; phone?:string; publicEmail?:string; websiteUrl?:string; addressLine1:string; addressLine2?:string; country?:string; division?:string; district?:string; upazila?:string; area?:string; postalCode?:string; latitude?:number; longitude?:number; timezone?:string; sellerProfileId?:string; appointmentProviderProfileId?:string; }) {
    if (dto.timezone) assertTimezone(dto.timezone);
    validateCoords(dto.latitude, dto.longitude);
    if (dto.categoryId) { const cat = await this.prisma.localBusinessCategory.findUnique({ where: { id: dto.categoryId } }); if (!cat || !cat.isActive) throw new BadRequestException("Invalid category"); }
    if (dto.sellerProfileId) { const sp = await this.prisma.sellerProfile.findUnique({ where: { id: dto.sellerProfileId } }); if (!sp || sp.userId !== user.id) throw new ForbiddenException("Invalid seller profile"); }
    if (dto.appointmentProviderProfileId) { const ap = await this.prisma.appointmentProviderProfile.findUnique({ where: { id: dto.appointmentProviderProfileId } }); if (!ap || ap.userId !== user.id) throw new ForbiddenException("Invalid appointment provider profile"); }
    const slug = await this.uniqueSlug(dto.name);
    return this.prisma.localBusiness.create({
      data: { ownerId: user.id, name: dto.name.trim(), slug, description: dto.description.trim(), categoryId: dto.categoryId ?? null, subcategory: dto.subcategory?.trim() || null, logoUrl: dto.logoUrl?.trim() || null, coverImageUrl: dto.coverImageUrl?.trim() || null, phone: dto.phone?.trim() || null, publicEmail: dto.publicEmail?.trim() || null, websiteUrl: dto.websiteUrl?.trim() || null, addressLine1: dto.addressLine1.trim(), addressLine2: dto.addressLine2?.trim() || null, country: (dto.country ?? "BD").toUpperCase(), division: dto.division?.trim() || null, district: dto.district?.trim() || null, upazila: dto.upazila?.trim() || null, area: dto.area?.trim() || null, postalCode: dto.postalCode?.trim() || null, latitude: dto.latitude ?? null, longitude: dto.longitude ?? null, timezone: dto.timezone ?? "Asia/Dhaka", status: LocalBusinessStatus.DRAFT, sellerProfileId: dto.sellerProfileId ?? null, appointmentProviderProfileId: dto.appointmentProviderProfileId ?? null },
      include: businessInclude,
    });
  }

  public async update(user: Pick<User, "id">, id: string, dto: Partial<{ name:string; description:string; categoryId?:string; subcategory?:string; logoUrl?:string; coverImageUrl?:string; phone?:string; publicEmail?:string; websiteUrl?:string; addressLine1:string; addressLine2?:string; country:string; division?:string; district?:string; upazila?:string; area?:string; postalCode?:string; latitude?:number; longitude?:number; timezone:string; sellerProfileId?:string; appointmentProviderProfileId?:string; }>) {
    const b = await this.requireOwnedBusiness(user.id, id);
    if (dto.timezone) assertTimezone(dto.timezone);
    validateCoords(dto.latitude ?? b.latitude ?? undefined, dto.longitude ?? b.longitude ?? undefined);
    if (dto.categoryId) { const cat = await this.prisma.localBusinessCategory.findUnique({ where: { id: dto.categoryId } }); if (!cat || !cat.isActive) throw new BadRequestException("Invalid category"); }
    if (dto.sellerProfileId) { const sp = await this.prisma.sellerProfile.findUnique({ where: { id: dto.sellerProfileId } }); if (!sp || sp.userId !== user.id) throw new ForbiddenException("Invalid seller profile"); }
    if (dto.appointmentProviderProfileId) { const ap = await this.prisma.appointmentProviderProfile.findUnique({ where: { id: dto.appointmentProviderProfileId } }); if (!ap || ap.userId !== user.id) throw new ForbiddenException("Invalid appointment provider profile"); }
    return this.prisma.localBusiness.update({ where: { id: b.id }, data: { ...(dto.name ? { name: dto.name.trim() } : {}), ...(dto.description ? { description: dto.description.trim() } : {}), ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId || null } : {}), ...(dto.subcategory !== undefined ? { subcategory: dto.subcategory?.trim() || null } : {}), ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl?.trim() || null } : {}), ...(dto.coverImageUrl !== undefined ? { coverImageUrl: dto.coverImageUrl?.trim() || null } : {}), ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}), ...(dto.publicEmail !== undefined ? { publicEmail: dto.publicEmail?.trim() || null } : {}), ...(dto.websiteUrl !== undefined ? { websiteUrl: dto.websiteUrl?.trim() || null } : {}), ...(dto.addressLine1 ? { addressLine1: dto.addressLine1.trim() } : {}), ...(dto.addressLine2 !== undefined ? { addressLine2: dto.addressLine2?.trim() || null } : {}), ...(dto.country ? { country: dto.country.toUpperCase() } : {}), ...(dto.division !== undefined ? { division: dto.division?.trim() || null } : {}), ...(dto.district !== undefined ? { district: dto.district?.trim() || null } : {}), ...(dto.upazila !== undefined ? { upazila: dto.upazila?.trim() || null } : {}), ...(dto.area !== undefined ? { area: dto.area?.trim() || null } : {}), ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode?.trim() || null } : {}), ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}), ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}), ...(dto.timezone ? { timezone: dto.timezone } : {}), ...(dto.sellerProfileId !== undefined ? { sellerProfileId: dto.sellerProfileId || null } : {}), ...(dto.appointmentProviderProfileId !== undefined ? { appointmentProviderProfileId: dto.appointmentProviderProfileId || null } : {}) }, include: businessInclude });
  }

  public async submitForReview(user: Pick<User, "id">, id: string) {
    const b = await this.requireOwnedBusiness(user.id, id);
    if (!([LocalBusinessStatus.DRAFT, LocalBusinessStatus.REJECTED] as LocalBusinessStatus[]).includes(b.status)) throw new BadRequestException("Only draft or rejected businesses can be submitted");
    return this.prisma.localBusiness.update({ where: { id: b.id }, data: { status: LocalBusinessStatus.PENDING_REVIEW, moderationReason: null }, include: businessInclude });
  }
  public async archive(user: Pick<User, "id">, id: string) { const b = await this.requireOwnedBusiness(user.id, id); return this.prisma.localBusiness.update({ where: { id: b.id }, data: { status: LocalBusinessStatus.ARCHIVED }, include: businessInclude }); }
  public async listMine(user: Pick<User, "id">) { return this.prisma.localBusiness.findMany({ where: { ownerId: user.id }, include: businessInclude, orderBy: { createdAt: "desc" } }); }

  public async getPublicBySlug(slug: string) {
    const b = await this.prisma.localBusiness.findFirst({ where: { slug, status: LocalBusinessStatus.ACTIVE }, include: { ...businessInclude, sellerProfile: { select: { id: true, displayName: true, slug: true, products: { where: { status: "ACTIVE" }, take: 12, orderBy: { createdAt: "desc" }, select: { id: true, title: true, slug: true, priceCents: true, currency: true } } } }, appointmentProviderProfile: { select: { id: true, displayName: true, slug: true, services: { where: { status: "ACTIVE" }, take: 12, orderBy: { createdAt: "desc" }, select: { id: true, title: true, durationMin: true, priceMinor: true, currency: true } } } } } });
    if (!b) throw new NotFoundException("Business not found");
    return b;
  }

  public async searchPublic(q: { q?: string; category?: string; division?: string; district?: string; upazila?: string; area?: string; page?: number; limit?: number; lat?: number; lng?: number; radiusKm?: number }) {
    const page = Math.max(1, q.page ?? 1); const limit = Math.min(50, Math.max(1, q.limit ?? 20));
    const where: Prisma.LocalBusinessWhereInput = { status: LocalBusinessStatus.ACTIVE, ...(q.q ? { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { description: { contains: q.q, mode: "insensitive" } }, { area: { contains: q.q, mode: "insensitive" } }] } : {}), ...(q.category ? { category: { slug: q.category } } : {}), ...(q.division ? { division: { equals: q.division, mode: "insensitive" } } : {}), ...(q.district ? { district: { equals: q.district, mode: "insensitive" } } : {}), ...(q.upazila ? { upazila: { equals: q.upazila, mode: "insensitive" } } : {}), ...(q.area ? { area: { equals: q.area, mode: "insensitive" } } : {}) };

    // Optional proximity filter using Haversine in SQL (safe bounded params). No PostGIS dependency.
    if (q.lat !== undefined || q.lng !== undefined || q.radiusKm !== undefined) {
      if (q.lat === undefined || q.lng === undefined) throw new BadRequestException("lat and lng are required together");
      validateCoords(q.lat, q.lng);
      const radiusKm = Math.min(100, Math.max(1, q.radiusKm ?? 10));
      // Pre-filter bounding box (~1 deg lat = 111km) then exact haversine in DB.
      const latDelta = radiusKm / 111;
      const lngDelta = radiusKm / (111 * Math.max(Math.cos((q.lat * Math.PI) / 180), 0.2));
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM "local_businesses"
        WHERE "status" = 'ACTIVE'
          AND "latitude" IS NOT NULL AND "longitude" IS NOT NULL
          AND "latitude" BETWEEN ${q.lat - latDelta} AND ${q.lat + latDelta}
          AND "longitude" BETWEEN ${q.lng - lngDelta} AND ${q.lng + lngDelta}
          AND (6371 * acos(least(1, greatest(-1,
            cos(radians(${q.lat})) * cos(radians("latitude")) * cos(radians("longitude") - radians(${q.lng})) +
            sin(radians(${q.lat})) * sin(radians("latitude"))
          )))) <= ${radiusKm}
      `);
      const ids = rows.map(r => r.id);
      where.id = { in: ids.length ? ids : ["__none__"] };
    }

    const [items, total] = await Promise.all([
      this.prisma.localBusiness.findMany({ where, include: { category: true, sellerProfile: { select: { id: true, displayName: true } }, appointmentProviderProfile: { select: { id: true, displayName: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      this.prisma.localBusiness.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  // Hours. Id-scoped variants resolve the exact business (owner-only);
  // the legacy /me variants keep resolving the owner's first business.
  private async resolveHoursBusiness(userId: string, businessId?: string) {
    if (businessId) return this.requireOwnedBusiness(userId, businessId);
    const b = await this.prisma.localBusiness.findFirst({ where: { ownerId: userId } });
    if (!b) throw new NotFoundException("Business not found");
    return b;
  }

  public async getHours(user: Pick<User, "id">, businessId: string) {
    const b = await this.requireOwnedBusiness(user.id, businessId);
    const [hours, overrides] = await Promise.all([
      this.prisma.localBusinessHour.findMany({ where: { businessId: b.id }, orderBy: [{ dayOfWeek: "asc" }, { openTime: "asc" }] }),
      this.prisma.localBusinessHourOverride.findMany({ where: { businessId: b.id }, orderBy: { date: "asc" } }),
    ]);
    return { businessId: b.id, hours, overrides };
  }

  public async upsertHours(user: Pick<User, "id">, rules: Array<{ dayOfWeek: number; openTime: string; closeTime: string; isClosed?: boolean }>, businessId?: string) {
    const b = await this.resolveHoursBusiness(user.id, businessId);
    const seenDays = new Set<number>();
    for (const r of rules) {
      if (seenDays.has(r.dayOfWeek)) throw new BadRequestException("Only one rule per day of week is allowed");
      seenDays.add(r.dayOfWeek);
      if (!r.isClosed && (!r.openTime || !r.closeTime)) throw new BadRequestException("open/close required");
      if (!r.isClosed && r.openTime === r.closeTime) throw new BadRequestException("openTime and closeTime cannot be the same");
      if (!r.isClosed && r.openTime > r.closeTime) throw new BadRequestException("openTime must be before closeTime");
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.localBusinessHour.deleteMany({ where: { businessId: b.id } });
      if (rules.length) await tx.localBusinessHour.createMany({ data: rules.map(r => ({ businessId: b.id, dayOfWeek: r.dayOfWeek, openTime: r.openTime, closeTime: r.closeTime, isClosed: r.isClosed ?? false })) });
      return tx.localBusinessHour.findMany({ where: { businessId: b.id }, orderBy: [{ dayOfWeek: "asc" }, { openTime: "asc" }] });
    });
  }
  public async addHourOverride(user: Pick<User, "id">, dto: { date: string; isClosed: boolean; openTime?: string; closeTime?: string; reason?: string }, businessId?: string) {
    const b = await this.resolveHoursBusiness(user.id, businessId);
    if (!dto.isClosed && (!dto.openTime || !dto.closeTime)) throw new BadRequestException("openTime/closeTime required for open overrides");
    if (!dto.isClosed && dto.openTime && dto.closeTime && dto.openTime >= dto.closeTime) throw new BadRequestException("openTime must be before closeTime");
    const date = new Date(`${dto.date}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) throw new BadRequestException("Invalid date");
    // One override per date (replace semantics keep the public page unambiguous).
    return this.prisma.$transaction(async (tx) => {
      await tx.localBusinessHourOverride.deleteMany({ where: { businessId: b.id, date } });
      return tx.localBusinessHourOverride.create({ data: { businessId: b.id, date, isClosed: dto.isClosed, openTime: dto.isClosed ? null : dto.openTime ?? null, closeTime: dto.isClosed ? null : dto.closeTime ?? null, reason: dto.reason?.trim() || null } });
    });
  }
  public async removeHourOverride(user: Pick<User, "id">, id: string, businessId?: string) {
    const b = await this.resolveHoursBusiness(user.id, businessId);
    const row = await this.prisma.localBusinessHourOverride.findUnique({ where: { id } }); if (!row || row.businessId !== b.id) throw new NotFoundException("Override not found");
    await this.prisma.localBusinessHourOverride.delete({ where: { id } }); return { ok: true };
  }

  // Team / permissions
  private async getMembership(businessId: string, userId: string) {
    return this.prisma.localBusinessMember.findUnique({ where: { businessId_userId: { businessId, userId } } });
  }
  private async requireBusinessPermission(userId: string, businessId: string, opts: { ownerOnly?: boolean; manageTeam?: boolean; manageInquiries?: boolean; view?: boolean }) {
    const b = await this.prisma.localBusiness.findUnique({ where: { id: businessId } });
    if (!b) throw new NotFoundException("Business not found");
    const m = await this.getMembership(businessId, userId);
    const isOwner = b.ownerId === userId || m?.role === "OWNER";
    const isManager = m?.role === "MANAGER";
    const isStaff = m?.role === "STAFF";
    const member = isOwner || isManager || isStaff;
    if (!member) throw new ForbiddenException("You do not have access to this business");
    if (opts.ownerOnly && !isOwner) throw new ForbiddenException("Owner access required");
    if (opts.manageTeam && !isOwner) throw new ForbiddenException("Only owner can manage team");
    if (opts.manageInquiries && !(isOwner || isManager || (isStaff && m?.canManageInquiries))) throw new ForbiddenException("No permission to manage inquiries");
    return { business: b, membership: m, isOwner, isManager, isStaff };
  }

  public async listMembers(user: Pick<User, "id">, businessId: string) {
    await this.requireBusinessPermission(user.id, businessId, { view: true });
    return this.prisma.localBusinessMember.findMany({ where: { businessId }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: [{ role: "asc" }, { createdAt: "asc" }] });
  }
  public async listInvitations(user: Pick<User, "id">, businessId: string) {
    await this.requireBusinessPermission(user.id, businessId, { manageTeam: true });
    return this.prisma.localBusinessInvitation.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, select: { id: true, email: true, role: true, canManageInquiries: true, status: true, expiresAt: true, createdAt: true, acceptedAt: true, revokedAt: true } });
  }
  public async inviteMember(user: Pick<User, "id">, businessId: string, dto: { email: string; role: "MANAGER" | "STAFF"; canManageInquiries?: boolean }) {
    const { business } = await this.requireBusinessPermission(user.id, businessId, { manageTeam: true });
    const email = dto.email.trim().toLowerCase();
    if (!email) throw new BadRequestException("Email is required");
    if (dto.role !== "MANAGER" && dto.role !== "STAFF") throw new BadRequestException("Invalid role");
    const target = await this.prisma.user.findUnique({ where: { email } });
    if (!target) throw new NotFoundException("User not found");
    if (target.id === business.ownerId) throw new BadRequestException("Owner is already the primary owner");
    const existingMember = await this.prisma.localBusinessMember.findUnique({ where: { businessId_userId: { businessId, userId: target.id } } });
    if (existingMember) throw new BadRequestException("User is already a member");
    const pending = await this.prisma.localBusinessInvitation.findFirst({ where: { businessId, email, status: "PENDING", expiresAt: { gt: new Date() } } });
    if (pending) throw new BadRequestException("An active invitation already exists for this email");

    const token = (await import("node:crypto")).randomBytes(32).toString("hex");
    const tokenHash = (await import("node:crypto")).createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const invitation = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.localBusinessInvitation.create({ data: { businessId, email, role: dto.role, canManageInquiries: dto.canManageInquiries ?? false, tokenHash, status: "PENDING", expiresAt, invitedById: user.id } });
      await tx.notification.create({ data: { recipientId: target.id, actorId: user.id, type: NotificationType.LOCAL_BUSINESS_INQUIRY_CREATED, title: "Business invitation", body: `You were invited to join ${business.name} as ${dto.role}.`, resourceType: "LOCAL_BUSINESS_INVITATION", resourceId: inv.id } });
      return inv;
    });
    return { invitation: { id: invitation.id, email: invitation.email, role: invitation.role, status: invitation.status, expiresAt: invitation.expiresAt }, inviteToken: token };
  }
  public async acceptInvitation(user: Pick<User, "id" | "email">, token: string) {
    const tokenHash = (await import("node:crypto")).createHash("sha256").update(token).digest("hex");
    return this.prisma.$transaction(async (tx) => {
      const inv = await tx.localBusinessInvitation.findUnique({ where: { tokenHash } });
      if (!inv) throw new NotFoundException("Invitation not found");
      if (inv.status !== "PENDING") throw new BadRequestException("Invitation is no longer active");
      if (inv.expiresAt <= new Date()) { await tx.localBusinessInvitation.update({ where: { id: inv.id }, data: { status: "EXPIRED" } }); throw new BadRequestException("Invitation has expired"); }
      const me = await tx.user.findUnique({ where: { id: user.id } });
      if (!me || me.email.toLowerCase() !== inv.email.toLowerCase()) throw new ForbiddenException("This invitation is not for your account");
      const business = await tx.localBusiness.findUnique({ where: { id: inv.businessId } });
      if (!business) throw new NotFoundException("Business not found");
      if (business.ownerId === user.id) throw new BadRequestException("Owner cannot accept member invitation");
      const existing = await tx.localBusinessMember.findUnique({ where: { businessId_userId: { businessId: inv.businessId, userId: user.id } } });
      if (existing) { await tx.localBusinessInvitation.update({ where: { id: inv.id }, data: { status: "ACCEPTED", acceptedById: user.id, acceptedAt: new Date() } }); return existing; }
      const member = await tx.localBusinessMember.create({ data: { businessId: inv.businessId, userId: user.id, role: inv.role, canManageInquiries: inv.canManageInquiries } });
      await tx.localBusinessInvitation.update({ where: { id: inv.id }, data: { status: "ACCEPTED", acceptedById: user.id, acceptedAt: new Date() } });
      await tx.notification.create({ data: { recipientId: business.ownerId, actorId: user.id, type: NotificationType.LOCAL_BUSINESS_INQUIRY_CREATED, title: "Invitation accepted", body: `${me.email} accepted the business invitation.`, resourceType: "LOCAL_BUSINESS_MEMBER", resourceId: member.id } });
      return member;
    });
  }
  public async revokeInvitation(user: Pick<User, "id">, businessId: string, invitationId: string) {
    await this.requireBusinessPermission(user.id, businessId, { manageTeam: true });
    const inv = await this.prisma.localBusinessInvitation.findUnique({ where: { id: invitationId } });
    if (!inv || inv.businessId !== businessId) throw new NotFoundException("Invitation not found");
    if (inv.status !== "PENDING") throw new BadRequestException("Only pending invitations can be revoked");
    return this.prisma.localBusinessInvitation.update({ where: { id: inv.id }, data: { status: "REVOKED", revokedAt: new Date() } });
  }
  public async removeMember(user: Pick<User, "id">, businessId: string, memberId: string) {
    const { business } = await this.requireBusinessPermission(user.id, businessId, { manageTeam: true });
    const member = await this.prisma.localBusinessMember.findUnique({ where: { id: memberId } });
    if (!member || member.businessId !== businessId) throw new NotFoundException("Member not found");
    if (member.role === "OWNER" || member.userId === business.ownerId) throw new BadRequestException("Owner cannot be removed");
    await this.prisma.localBusinessMember.delete({ where: { id: member.id } });
    return { ok: true };
  }
  public async changeMemberRole(user: Pick<User, "id">, businessId: string, memberId: string, role: "MANAGER" | "STAFF", canManageInquiries?: boolean) {
    const { business } = await this.requireBusinessPermission(user.id, businessId, { manageTeam: true });
    const member = await this.prisma.localBusinessMember.findUnique({ where: { id: memberId } });
    if (!member || member.businessId !== businessId) throw new NotFoundException("Member not found");
    if (member.role === "OWNER" || member.userId === business.ownerId) throw new BadRequestException("Owner role cannot be changed here");
    if (role !== "MANAGER" && role !== "STAFF") throw new BadRequestException("Invalid role");
    return this.prisma.localBusinessMember.update({ where: { id: member.id }, data: { role, canManageInquiries: role === "STAFF" ? (canManageInquiries ?? member.canManageInquiries) : true } });
  }

  // Inquiries
  public async createInquiry(user: Pick<User, "id">, businessId: string, dto: { subject: string; message: string; contactPhone?: string }) {
    const b = await this.prisma.localBusiness.findUnique({ where: { id: businessId } });
    if (!b || b.status !== LocalBusinessStatus.ACTIVE) throw new NotFoundException("Business not found");
    if (b.ownerId === user.id) throw new BadRequestException("Cannot inquire on your own business");
    // simple abuse control: limit recent open inquiries
    const recentCount = await this.prisma.localBusinessInquiry.count({ where: { senderId: user.id, businessId, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
    if (recentCount >= 3) throw new BadRequestException("Too many inquiries. Please wait before sending another.");
    const inquiry = await this.prisma.localBusinessInquiry.create({ data: { businessId, senderId: user.id, subject: dto.subject.trim(), message: dto.message.trim(), contactPhone: dto.contactPhone?.trim() || null } });
    await this.prisma.notification.create({ data: { recipientId: b.ownerId, actorId: user.id, type: NotificationType.LOCAL_BUSINESS_INQUIRY_CREATED, title: "New business inquiry", body: `New inquiry for ${b.name}: ${dto.subject.trim()}`, resourceType: "LOCAL_BUSINESS_INQUIRY", resourceId: inquiry.id } }).catch(() => undefined);
    return inquiry;
  }
  public async listMyInquiries(user: Pick<User, "id">, businessId?: string) {
    let bId = businessId;
    if (!bId) {
      const owned = await this.prisma.localBusiness.findFirst({ where: { ownerId: user.id } });
      if (owned) bId = owned.id;
      else {
        const membership = await this.prisma.localBusinessMember.findFirst({ where: { userId: user.id, role: { in: ["OWNER","MANAGER"] } } });
        if (!membership) { const staff = await this.prisma.localBusinessMember.findFirst({ where: { userId: user.id, canManageInquiries: true } }); if (!staff) throw new NotFoundException("Business not found"); bId = staff.businessId; }
        else bId = membership.businessId;
      }
    }
    await this.requireBusinessPermission(user.id, bId, { manageInquiries: true });
    return this.prisma.localBusinessInquiry.findMany({ where: { businessId: bId }, orderBy: { createdAt: "desc" }, select: { id: true, subject: true, message: true, contactPhone: true, status: true, ownerNote: true, createdAt: true, sender: { select: { id: true, name: true } } } });
  }
  public async listBusinessInquiries(user: Pick<User, "id">, businessId: string) {
    await this.requireBusinessPermission(user.id, businessId, { manageInquiries: true });
    return this.prisma.localBusinessInquiry.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, select: { id: true, subject: true, message: true, contactPhone: true, status: true, ownerNote: true, createdAt: true, sender: { select: { id: true, name: true } } } });
  }

  public async updateInquiryStatus(user: Pick<User, "id">, inquiryId: string, status: LocalBusinessInquiryStatus, ownerNote?: string) {
    const inq = await this.prisma.localBusinessInquiry.findUnique({ where: { id: inquiryId } }); if (!inq) throw new NotFoundException("Inquiry not found");
    await this.requireBusinessPermission(user.id, inq.businessId, { manageInquiries: true });
    assertInquiryTransition(inq.status, status);
    return this.prisma.localBusinessInquiry.update({ where: { id: inquiryId }, data: { status, ownerNote: ownerNote?.trim() || inq.ownerNote } });
  }

  // Admin moderation
  private assertAdmin(role: UserRole) { if (role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required"); }
  public async adminList(admin: Pick<User, "role">, status?: LocalBusinessStatus) { this.assertAdmin(admin.role); return this.prisma.localBusiness.findMany({ where: { ...(status ? { status } : {}) }, include: businessInclude, orderBy: { createdAt: "desc" }, take: 100 }); }
  public async adminModerate(admin: Pick<User, "id" | "role">, id: string, action: "approve" | "reject" | "suspend", reason?: string) {
    this.assertAdmin(admin.role);
    const b = await this.prisma.localBusiness.findUnique({ where: { id } }); if (!b) throw new NotFoundException("Business not found");
    const status = action === "approve" ? LocalBusinessStatus.ACTIVE : action === "reject" ? LocalBusinessStatus.REJECTED : LocalBusinessStatus.SUSPENDED;
    const isVerified = action === "approve" ? true : b.isVerified; // only explicit approval sets verified badge
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.localBusiness.update({ where: { id }, data: { status, isVerified, verifiedAt: action === "approve" ? new Date() : b.verifiedAt, verificationNote: action === "approve" ? (reason?.trim() || "Approved") : b.verificationNote, moderationReason: reason?.trim() || null, reviewedById: admin.id, reviewedAt: new Date() }, include: businessInclude });
      await this.audit.log(tx, { actorId: admin.id, action: `local_business.${action}`, entityType: "LocalBusiness", entityId: id, summary: `Local business ${action}d`, metadata: { status, reason: reason?.trim() || null } });
      return updated;
    });
    const nType = action === "approve" ? NotificationType.LOCAL_BUSINESS_APPROVED : action === "reject" ? NotificationType.LOCAL_BUSINESS_REJECTED : NotificationType.LOCAL_BUSINESS_SUSPENDED;
    await this.prisma.notification.create({ data: { recipientId: b.ownerId, actorId: admin.id, type: nType, title: `Business ${action}d`, body: `Your business "${b.name}" was ${action}d.`, resourceType: "LOCAL_BUSINESS", resourceId: b.id } }).catch(() => undefined);
    return result;
  }
}
