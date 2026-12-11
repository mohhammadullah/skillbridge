import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AppointmentBookingStatus, AppointmentMode, AppointmentServiceStatus, NotificationType, Prisma } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import { evaluateCoverage, validateAreasInput, type AreaLike } from "../location/service-area.util";

const serviceInclude = { providerProfile: { select: { id: true, userId: true, displayName: true, slug: true, timezone: true, bookingNoticeMins: true, maxAdvanceDays: true, bufferMin: true, acceptsOnline: true, acceptsInPerson: true, locationLabel: true, meetingInstructions: true, isActive: true } }, areas: { orderBy: { createdAt: "asc" as const } } } satisfies Prisma.AppointmentServiceInclude;
const bookingInclude = { service: { select: { id: true, title: true, durationMin: true, mode: true } }, providerProfile: { select: { id: true, displayName: true, timezone: true, userId: true } }, customer: { select: { id: true, name: true } }, providerUser: { select: { id: true, name: true } } } satisfies Prisma.AppointmentBookingInclude;

function assertTimezone(tz: string) {
  try { Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date()); } catch { throw new BadRequestException("Invalid timezone"); }
}
function pad(n: number) { return String(n).padStart(2, "0"); }
function partsInTz(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const obj = Object.fromEntries(fmt.formatToParts(date).filter(p => p.type !== "literal").map(p => [p.type, p.value]));
  return { year: Number(obj.year), month: Number(obj.month), day: Number(obj.day), hour: Number(obj.hour), minute: Number(obj.minute) };
}
function localToUtcMs(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  // iterate to find UTC instant that renders as requested local time in tz
  let guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  for (let i = 0; i < 3; i++) {
    const p = partsInTz(new Date(guess), tz);
    const want = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const got = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const diff = want - got;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}
function parseHHMM(v: string) { const [h, m] = v.split(":").map(Number); return h * 60 + m; }
function minutesToHHMM(mins: number) { return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; }
function slugify(v: string) { return v.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item"; }

@Injectable()
export class AppointmentsService {
  public constructor(private readonly prisma: PrismaService) {}

  private async uniqueProfileSlug(name: string) { const base = slugify(name); let slug = base, n = 1; while (await this.prisma.appointmentProviderProfile.findUnique({ where: { slug } })) { n++; slug = `${base}-${n}`; } return slug; }
  private async uniqueServiceSlug(title: string) { const base = slugify(title); let slug = base, n = 1; while (await this.prisma.appointmentService.findUnique({ where: { slug } })) { n++; slug = `${base}-${n}`; } return slug; }

  public async registerProvider(user: Pick<User, "id">, dto: { displayName:string; description?:string; contactEmail?:string; phone?:string; timezone:string; bookingNoticeMins?:number; maxAdvanceDays?:number; defaultDurationMin?:number; bufferMin?:number; cancellationPolicy?:string; acceptsOnline?:boolean; acceptsInPerson?:boolean; locationLabel?:string; meetingInstructions?:string }) {
    assertTimezone(dto.timezone);
    const existing = await this.prisma.appointmentProviderProfile.findUnique({ where: { userId: user.id } });
    if (existing) return existing;
    const slug = await this.uniqueProfileSlug(dto.displayName);
    return this.prisma.appointmentProviderProfile.create({ data: { userId: user.id, displayName: dto.displayName.trim(), slug, description: dto.description?.trim() || null, contactEmail: dto.contactEmail?.trim() || null, phone: dto.phone?.trim() || null, timezone: dto.timezone, bookingNoticeMins: dto.bookingNoticeMins ?? 60, maxAdvanceDays: dto.maxAdvanceDays ?? 60, defaultDurationMin: dto.defaultDurationMin ?? 30, bufferMin: dto.bufferMin ?? 0, cancellationPolicy: dto.cancellationPolicy?.trim() || null, acceptsOnline: dto.acceptsOnline ?? true, acceptsInPerson: dto.acceptsInPerson ?? false, locationLabel: dto.locationLabel?.trim() || null, meetingInstructions: dto.meetingInstructions?.trim() || null } });
  }

  public async getMyProvider(user: Pick<User, "id">) {
    const p = await this.prisma.appointmentProviderProfile.findUnique({ where: { userId: user.id } });
    if (!p) throw new NotFoundException("Appointment provider profile not found");
    return p;
  }

  public async updateMyProvider(user: Pick<User, "id">, dto: Partial<{ displayName:string; description?:string; contactEmail?:string; phone?:string; timezone:string; bookingNoticeMins:number; maxAdvanceDays:number; defaultDurationMin:number; bufferMin:number; cancellationPolicy?:string; acceptsOnline:boolean; acceptsInPerson:boolean; locationLabel?:string; meetingInstructions?:string }>) {
    const p = await this.getMyProvider(user);
    if (dto.timezone) assertTimezone(dto.timezone);
    return this.prisma.appointmentProviderProfile.update({ where: { id: p.id }, data: { ...(dto.displayName ? { displayName: dto.displayName.trim() } : {}), ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}), ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail?.trim() || null } : {}), ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}), ...(dto.timezone ? { timezone: dto.timezone } : {}), ...(dto.bookingNoticeMins !== undefined ? { bookingNoticeMins: dto.bookingNoticeMins } : {}), ...(dto.maxAdvanceDays !== undefined ? { maxAdvanceDays: dto.maxAdvanceDays } : {}), ...(dto.defaultDurationMin !== undefined ? { defaultDurationMin: dto.defaultDurationMin } : {}), ...(dto.bufferMin !== undefined ? { bufferMin: dto.bufferMin } : {}), ...(dto.cancellationPolicy !== undefined ? { cancellationPolicy: dto.cancellationPolicy?.trim() || null } : {}), ...(dto.acceptsOnline !== undefined ? { acceptsOnline: dto.acceptsOnline } : {}), ...(dto.acceptsInPerson !== undefined ? { acceptsInPerson: dto.acceptsInPerson } : {}), ...(dto.locationLabel !== undefined ? { locationLabel: dto.locationLabel?.trim() || null } : {}), ...(dto.meetingInstructions !== undefined ? { meetingInstructions: dto.meetingInstructions?.trim() || null } : {}) } });
  }

  public async createService(user: Pick<User, "id">, dto: { title:string; description:string; category?:string; durationMin:number; priceMinor:number; currency?:string; imageUrl?:string; mode?: AppointmentMode; locationLabel?:string; preparationNotes?:string; areas?: AreaLike[] }) {
    const profile = await this.getMyProvider(user);
    if (!profile.isActive) throw new ForbiddenException("Provider profile is inactive");
    const areasError = validateAreasInput(dto.areas);
    if (areasError) throw new BadRequestException(areasError);
    const slug = await this.uniqueServiceSlug(dto.title);
    return this.prisma.appointmentService.create({ data: { providerUserId: user.id, providerProfileId: profile.id, title: dto.title.trim(), slug, description: dto.description.trim(), category: dto.category?.trim() || null, durationMin: dto.durationMin, priceMinor: dto.priceMinor, currency: (dto.currency ?? "BDT").toUpperCase(), imageUrl: dto.imageUrl?.trim() || null, mode: dto.mode ?? AppointmentMode.ONLINE, locationLabel: dto.locationLabel?.trim() || null, preparationNotes: dto.preparationNotes?.trim() || null, status: AppointmentServiceStatus.DRAFT, areas: dto.areas?.length ? { create: dto.areas.map((a) => ({ city: a.city?.trim() || null, district: a.district?.trim() || null, division: a.division?.trim() || null, country: a.country?.trim() || null, label: a.label?.trim() || null, latitude: a.latitude ?? null, longitude: a.longitude ?? null, radiusKm: a.radiusKm ?? null })) } : undefined }, include: serviceInclude });
  }

  public async updateService(user: Pick<User, "id">, id: string, dto: Partial<{ title:string; description:string; category?:string; durationMin:number; priceMinor:number; currency:string; imageUrl?:string; mode: AppointmentMode; locationLabel?:string; preparationNotes?:string; areas?: AreaLike[] }>) {
    const profile = await this.getMyProvider(user);
    const svc = await this.prisma.appointmentService.findUnique({ where: { id } });
    if (!svc || svc.providerProfileId !== profile.id) throw new NotFoundException("Appointment service not found");
    const areasError = validateAreasInput(dto.areas);
    if (areasError) throw new BadRequestException(areasError);
    return this.prisma.$transaction(async (tx) => {
      if (dto.areas !== undefined) {
        await tx.serviceArea.deleteMany({ where: { appointmentServiceId: id } });
        if (dto.areas.length) {
          await tx.serviceArea.createMany({ data: dto.areas.map((a) => ({ appointmentServiceId: id, city: a.city?.trim() || null, district: a.district?.trim() || null, division: a.division?.trim() || null, country: a.country?.trim() || null, label: a.label?.trim() || null, latitude: a.latitude ?? null, longitude: a.longitude ?? null, radiusKm: a.radiusKm ?? null })) });
        }
      }
      return tx.appointmentService.update({ where: { id }, data: { ...(dto.title ? { title: dto.title.trim() } : {}), ...(dto.description ? { description: dto.description.trim() } : {}), ...(dto.category !== undefined ? { category: dto.category?.trim() || null } : {}), ...(dto.durationMin !== undefined ? { durationMin: dto.durationMin } : {}), ...(dto.priceMinor !== undefined ? { priceMinor: dto.priceMinor } : {}), ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}), ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl?.trim() || null } : {}), ...(dto.mode ? { mode: dto.mode } : {}), ...(dto.locationLabel !== undefined ? { locationLabel: dto.locationLabel?.trim() || null } : {}), ...(dto.preparationNotes !== undefined ? { preparationNotes: dto.preparationNotes?.trim() || null } : {}) }, include: serviceInclude });
    });
  }

  public async setServiceStatus(user: Pick<User, "id">, id: string, status: AppointmentServiceStatus) {
    const profile = await this.getMyProvider(user);
    const svc = await this.prisma.appointmentService.findUnique({ where: { id } });
    if (!svc || svc.providerProfileId !== profile.id) throw new NotFoundException("Appointment service not found");
    return this.prisma.appointmentService.update({ where: { id }, data: { status }, include: serviceInclude });
  }

  public async listMyServices(user: Pick<User, "id">) {
    const profile = await this.getMyProvider(user);
    return this.prisma.appointmentService.findMany({ where: { providerProfileId: profile.id }, include: serviceInclude, orderBy: { createdAt: "desc" } });
  }

  public async listPublic(q: { q?: string; category?: string; mode?: AppointmentMode; city?: string; district?: string; page?: number; limit?: number }) {
    const page = Math.max(1, q.page ?? 1); const limit = Math.min(50, Math.max(1, q.limit ?? 20));
    const where: Prisma.AppointmentServiceWhereInput = { status: AppointmentServiceStatus.ACTIVE, providerProfile: { isActive: true }, ...(q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { description: { contains: q.q, mode: "insensitive" } }] } : {}), ...(q.category ? { category: { equals: q.category, mode: "insensitive" } } : {}), ...(q.mode ? { mode: q.mode } : {}) };
    const andGroups: Prisma.AppointmentServiceWhereInput[] = [];
    if (q.city) andGroups.push({ OR: [{ locationLabel: { contains: q.city, mode: "insensitive" } }, { areas: { some: { city: { contains: q.city, mode: "insensitive" } } } }, { providerProfile: { locationLabel: { contains: q.city, mode: "insensitive" } } }] });
    if (q.district) andGroups.push({ areas: { some: { district: { equals: q.district, mode: "insensitive" } } } });
    if (andGroups.length) where.AND = andGroups;
    const [items, total] = await Promise.all([this.prisma.appointmentService.findMany({ where, include: serviceInclude, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }), this.prisma.appointmentService.count({ where })]);
    return { items, total, page, limit };
  }

  public async getPublic(id: string) {
    const svc = await this.prisma.appointmentService.findFirst({ where: { id, status: AppointmentServiceStatus.ACTIVE, providerProfile: { isActive: true } }, include: serviceInclude });
    if (!svc) throw new NotFoundException("Appointment service not found");
    return svc;
  }

  // Availability
  public async upsertAvailability(user: Pick<User, "id">, rules: Array<{ dayOfWeek: number; startTime: string; endTime: string; isActive?: boolean }>) {
    const profile = await this.getMyProvider(user);
    for (const r of rules) { if (parseHHMM(r.startTime) >= parseHHMM(r.endTime)) throw new BadRequestException("startTime must be before endTime"); }
    return this.prisma.$transaction(async (tx) => {
      await tx.appointmentAvailabilityRule.deleteMany({ where: { providerProfileId: profile.id } });
      if (rules.length) await tx.appointmentAvailabilityRule.createMany({ data: rules.map(r => ({ providerProfileId: profile.id, dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isActive: r.isActive ?? true })) });
      return tx.appointmentAvailabilityRule.findMany({ where: { providerProfileId: profile.id }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] });
    });
  }
  public async getMyAvailability(user: Pick<User, "id">) {
    const profile = await this.getMyProvider(user);
    const [rules, overrides, blockedPeriods] = await Promise.all([
      this.prisma.appointmentAvailabilityRule.findMany({ where: { providerProfileId: profile.id }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] }),
      this.prisma.appointmentAvailabilityOverride.findMany({ where: { providerProfileId: profile.id }, orderBy: { date: "asc" } }),
      this.prisma.appointmentBlockedPeriod.findMany({ where: { providerProfileId: profile.id }, orderBy: { startAt: "asc" } }),
    ]);
    return { profile, rules, overrides, blockedPeriods };
  }
  public async addOverride(user: Pick<User, "id">, dto: { date:string; isAvailable:boolean; startTime?:string; endTime?:string; reason?:string }) {
    const profile = await this.getMyProvider(user);
    if (dto.isAvailable && (!dto.startTime || !dto.endTime)) throw new BadRequestException("startTime/endTime required for available override");
    if (dto.startTime && dto.endTime && parseHHMM(dto.startTime) >= parseHHMM(dto.endTime)) throw new BadRequestException("startTime must be before endTime");
    const date = new Date(`${dto.date}T00:00:00.000Z`);
    // One override per date: replacing keeps slot generation deterministic
    // (there is no unique constraint, and findFirst would otherwise pick an
    // arbitrary row when duplicates exist).
    return this.prisma.$transaction(async (tx) => {
      await tx.appointmentAvailabilityOverride.deleteMany({ where: { providerProfileId: profile.id, date } });
      return tx.appointmentAvailabilityOverride.create({ data: { providerProfileId: profile.id, date, isAvailable: dto.isAvailable, startTime: dto.startTime ?? null, endTime: dto.endTime ?? null, reason: dto.reason?.trim() || null } });
    });
  }
  public async removeOverride(user: Pick<User, "id">, id: string) {
    const profile = await this.getMyProvider(user);
    const row = await this.prisma.appointmentAvailabilityOverride.findUnique({ where: { id } });
    if (!row || row.providerProfileId !== profile.id) throw new NotFoundException("Override not found");
    await this.prisma.appointmentAvailabilityOverride.delete({ where: { id } });
    return { ok: true };
  }
  public async addBlockedPeriod(user: Pick<User, "id">, dto: { startAt:string; endAt:string; reason?:string }) {
    const profile = await this.getMyProvider(user);
    const startAt = new Date(dto.startAt); const endAt = new Date(dto.endAt);
    if (!(startAt < endAt)) throw new BadRequestException("endAt must be after startAt");
    return this.prisma.appointmentBlockedPeriod.create({ data: { providerProfileId: profile.id, startAt, endAt, reason: dto.reason?.trim() || null } });
  }
  public async removeBlockedPeriod(user: Pick<User, "id">, id: string) {
    const profile = await this.getMyProvider(user);
    const row = await this.prisma.appointmentBlockedPeriod.findUnique({ where: { id } });
    if (!row || row.providerProfileId !== profile.id) throw new NotFoundException("Blocked period not found");
    await this.prisma.appointmentBlockedPeriod.delete({ where: { id } });
    return { ok: true };
  }

  public async getAvailableSlots(serviceId: string, dateStr: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new BadRequestException("date must be YYYY-MM-DD");
    const svc = await this.prisma.appointmentService.findUnique({ where: { id: serviceId }, include: serviceInclude });
    if (!svc || svc.status !== AppointmentServiceStatus.ACTIVE || !svc.providerProfile.isActive) throw new NotFoundException("Appointment service not found");
    const profile = svc.providerProfile;
    const tz = profile.timezone;
    const [year, month, day] = dateStr.split("-").map(Number);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) throw new BadRequestException("Invalid date");
    const now = new Date();
    const nowParts = partsInTz(now, tz);
    const todayStr = `${nowParts.year}-${pad(nowParts.month)}-${pad(nowParts.day)}`;
    if (dateStr < todayStr) return { serviceId, date: dateStr, timezone: tz, slots: [] };
    // max advance
    const maxDateMs = localToUtcMs(nowParts.year, nowParts.month, nowParts.day, 0, 0, tz) + profile.maxAdvanceDays * 86400000;
    const reqDateMs = localToUtcMs(year, month, day, 0, 0, tz);
    if (reqDateMs > maxDateMs) return { serviceId, date: dateStr, timezone: tz, slots: [] };

    const dayStartUtc = new Date(localToUtcMs(year, month, day, 0, 0, tz));
    const dayEndUtc = new Date(localToUtcMs(year, month, day, 23, 59, tz) + 60000);
    const dateOnly = new Date(`${dateStr}T00:00:00.000Z`);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0 Sun ... 6 Sat using date components

    const [rules, override, blocked, bookings] = await Promise.all([
      this.prisma.appointmentAvailabilityRule.findMany({ where: { providerProfileId: profile.id, dayOfWeek: weekday, isActive: true } }),
      this.prisma.appointmentAvailabilityOverride.findFirst({ where: { providerProfileId: profile.id, date: dateOnly } }),
      this.prisma.appointmentBlockedPeriod.findMany({ where: { providerProfileId: profile.id, startAt: { lt: dayEndUtc }, endAt: { gt: dayStartUtc } } }),
      this.prisma.appointmentBooking.findMany({ where: { providerUserId: profile.userId, status: { in: [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.CONFIRMED, AppointmentBookingStatus.RESCHEDULE_REQUESTED] }, startAt: { lt: dayEndUtc }, endAt: { gt: dayStartUtc } }, select: { startAt: true, endAt: true } }),
    ]);

    let windows: Array<{ start: number; end: number }> = [];
    if (override) {
      if (!override.isAvailable || !override.startTime || !override.endTime) return { serviceId, date: dateStr, timezone: tz, slots: [] };
      windows = [{ start: parseHHMM(override.startTime), end: parseHHMM(override.endTime) }];
    } else {
      windows = rules.map(r => ({ start: parseHHMM(r.startTime), end: parseHHMM(r.endTime) }));
    }
    if (windows.length === 0) return { serviceId, date: dateStr, timezone: tz, slots: [] };

    const noticeMs = profile.bookingNoticeMins * 60000;
    const duration = svc.durationMin;
    const buffer = profile.bufferMin;
    const slots: Array<{ startAt: string; endAt: string; label: string }> = [];
    for (const w of windows) {
      for (let m = w.start; m + duration <= w.end; m += duration + buffer) {
        const startUtcMs = localToUtcMs(year, month, day, Math.floor(m / 60), m % 60, tz);
        const endUtcMs = startUtcMs + duration * 60000;
        if (startUtcMs < now.getTime() + noticeMs) continue;
        const startAt = new Date(startUtcMs);
        const endAt = new Date(endUtcMs);
        const overlapsBooking = bookings.some(b => startAt < b.endAt && endAt > b.startAt);
        const overlapsBlocked = blocked.some(b => startAt < b.endAt && endAt > b.startAt);
        if (overlapsBooking || overlapsBlocked) continue;
        slots.push({ startAt: startAt.toISOString(), endAt: endAt.toISOString(), label: `${minutesToHHMM(m)} - ${minutesToHHMM(m + duration)}` });
      }
    }
    // Overlapping weekly rules can generate the same slot twice; dedupe.
    const seen = new Set<string>();
    const uniqueSlots = slots.filter((s) => (seen.has(s.startAt) ? false : (seen.add(s.startAt), true)));
    return { serviceId, date: dateStr, timezone: tz, slots: uniqueSlots };
  }

  public async book(user: Pick<User, "id">, dto: { serviceId:string; startAt:string; mode?: AppointmentMode; customerNotes?:string; customerCity?:string; customerDistrict?:string; customerLatitude?:number; customerLongitude?:number; idempotencyKey?:string }) {
    const startAt = new Date(dto.startAt);
    if (Number.isNaN(startAt.getTime())) throw new BadRequestException("Invalid startAt");
    if (startAt.getTime() < Date.now()) throw new BadRequestException("Cannot book in the past");

    const svc = await this.prisma.appointmentService.findUnique({ where: { id: dto.serviceId }, include: serviceInclude });
    if (!svc || svc.status !== AppointmentServiceStatus.ACTIVE || !svc.providerProfile.isActive) throw new NotFoundException("Appointment service not available");
    if (svc.providerUserId === user.id) throw new BadRequestException("Cannot book your own appointment service");
    const mode = dto.mode ?? (svc.mode === AppointmentMode.BOTH ? AppointmentMode.ONLINE : svc.mode);
    if (svc.mode !== AppointmentMode.BOTH && mode !== svc.mode) throw new BadRequestException("Selected mode is not offered");
    if (mode === AppointmentMode.ONLINE && !svc.providerProfile.acceptsOnline) throw new BadRequestException("Online appointments not available");
    if (mode === AppointmentMode.IN_PERSON && !svc.providerProfile.acceptsInPerson) throw new BadRequestException("In-person appointments not available");
    // LOC-01: in-person bookings must land inside the provider's coverage areas.
    if (mode === AppointmentMode.IN_PERSON) {
      if ((dto.customerLatitude != null) !== (dto.customerLongitude != null)) throw new BadRequestException("customerLatitude and customerLongitude must be provided together");
      const verdict = evaluateCoverage({
        areas: svc.areas ?? [],
        legacyCity: svc.locationLabel ?? svc.providerProfile.locationLabel,
        customer: { city: dto.customerCity, district: dto.customerDistrict, latitude: dto.customerLatitude, longitude: dto.customerLongitude },
      });
      if (verdict === "needs-location") throw new BadRequestException("Customer location (city or district) is required for in-person appointments");
      if (verdict === "outside") throw new BadRequestException("Outside the service area for this in-person appointment");
    }

    const endAt = new Date(startAt.getTime() + svc.durationMin * 60000);
    // availability revalidation
    const tz = svc.providerProfile.timezone;
    const local = partsInTz(startAt, tz);
    const dateStr = `${local.year}-${pad(local.month)}-${pad(local.day)}`;
    const avail = await this.getAvailableSlots(svc.id, dateStr);
    const match = avail.slots.find(s => s.startAt === startAt.toISOString());
    if (!match) throw new ConflictException("Selected slot is not available");

    try {
      const booking = await this.prisma.$transaction(async (tx) => {
        // conflict check + insert (DB exclusion constraint is final guard)
        const conflict = await tx.appointmentBooking.findFirst({ where: { providerUserId: svc.providerUserId, status: { in: [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.CONFIRMED, AppointmentBookingStatus.RESCHEDULE_REQUESTED] }, startAt: { lt: endAt }, endAt: { gt: startAt } }, select: { id: true } });
        if (conflict) throw new ConflictException("Selected slot is no longer available");
        const created = await tx.appointmentBooking.create({
          data: {
            bookingNumber: `APT-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
            customerId: user.id, providerUserId: svc.providerUserId, providerProfileId: svc.providerProfileId, serviceId: svc.id,
            startAt, endAt, timezoneSnapshot: tz, mode,
            locationSnapshot: mode === AppointmentMode.IN_PERSON ? (svc.locationLabel ?? svc.providerProfile.locationLabel) : null,
            meetingInstructionsSnapshot: mode === AppointmentMode.ONLINE ? (svc.preparationNotes ?? svc.providerProfile.meetingInstructions) : svc.preparationNotes,
            priceMinorSnapshot: svc.priceMinor, currencySnapshot: svc.currency, durationMinSnapshot: svc.durationMin,
            customerNotes: dto.customerNotes?.trim() || null,
            customerCity: dto.customerCity?.trim() || null,
            customerDistrict: dto.customerDistrict?.trim() || null,
            status: AppointmentBookingStatus.PENDING,
          }, include: bookingInclude,
        });
        await tx.notification.create({ data: { recipientId: svc.providerUserId, actorId: user.id, type: NotificationType.APPOINTMENT_BOOKED, title: "New appointment request", body: `New appointment request for ${svc.title}.`, resourceType: "APPOINTMENT_BOOKING", resourceId: created.id } });
        await tx.notification.create({ data: { recipientId: user.id, actorId: user.id, type: NotificationType.APPOINTMENT_BOOKED, title: "Appointment requested", body: `Your appointment request for ${svc.title} was submitted.`, resourceType: "APPOINTMENT_BOOKING", resourceId: created.id } });
        return created;
      });
      return booking;
    } catch (e: unknown) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2004") throw new ConflictException("Selected slot is no longer available");
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "23P01") throw new ConflictException("Selected slot is no longer available");
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("appointment_bookings_no_overlap")) throw new ConflictException("Selected slot is no longer available");
      throw e;
    }
  }

  public async listMyAppointments(user: Pick<User, "id">, role: "customer" | "provider") {
    const where = role === "provider" ? { providerUserId: user.id } : { customerId: user.id };
    return this.prisma.appointmentBooking.findMany({ where, include: bookingInclude, orderBy: { startAt: "desc" } });
  }

  public async getAppointment(user: Pick<User, "id">, id: string) {
    const appt = await this.prisma.appointmentBooking.findUnique({ where: { id }, include: bookingInclude });
    if (!appt) throw new NotFoundException("Appointment not found");
    if (appt.customerId !== user.id && appt.providerUserId !== user.id) throw new ForbiddenException("Access denied");
    return appt;
  }

  private async transition(user: Pick<User, "id">, id: string, expected: AppointmentBookingStatus[], next: AppointmentBookingStatus, opts?: { providerOnly?: boolean; customerOnly?: boolean; reason?: string; note?: string; rescheduleStart?: Date }) {
    const appt = await this.prisma.appointmentBooking.findUnique({ where: { id }, include: bookingInclude });
    if (!appt) throw new NotFoundException("Appointment not found");
    if (opts?.providerOnly && appt.providerUserId !== user.id) throw new ForbiddenException("Only provider can perform this action");
    if (opts?.customerOnly && appt.customerId !== user.id) throw new ForbiddenException("Only customer can perform this action");
    if (!opts?.providerOnly && !opts?.customerOnly && appt.customerId !== user.id && appt.providerUserId !== user.id) throw new ForbiddenException("Access denied");
    if (!expected.includes(appt.status)) throw new ConflictException(`Cannot transition appointment from ${appt.status} to ${next}`);

    if (next === AppointmentBookingStatus.RESCHEDULE_REQUESTED) {
      if (!opts?.rescheduleStart) throw new BadRequestException("startAt is required");
      const svc = await this.prisma.appointmentService.findUnique({ where: { id: appt.serviceId }, include: serviceInclude });
      if (!svc) throw new NotFoundException("Appointment service not found");
      const endAt = new Date(opts.rescheduleStart.getTime() + appt.durationMinSnapshot * 60000);
      const local = partsInTz(opts.rescheduleStart, appt.timezoneSnapshot);
      const dateStr = `${local.year}-${pad(local.month)}-${pad(local.day)}`;
      const avail = await this.getAvailableSlots(svc.id, dateStr);
      // allow current slot not relevant; need target to be in slots
      const match = avail.slots.find(s => s.startAt === opts.rescheduleStart!.toISOString());
      if (!match) throw new ConflictException("Requested reschedule slot is not available");
      return this.prisma.$transaction(async (tx) => {
        const conflict = await tx.appointmentBooking.findFirst({ where: { id: { not: appt.id }, providerUserId: appt.providerUserId, status: { in: [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.CONFIRMED, AppointmentBookingStatus.RESCHEDULE_REQUESTED] }, startAt: { lt: endAt }, endAt: { gt: opts.rescheduleStart! } }, select: { id: true } });
        if (conflict) throw new ConflictException("Requested reschedule slot is not available");
        const updated = await tx.appointmentBooking.update({ where: { id: appt.id }, data: { status: AppointmentBookingStatus.RESCHEDULE_REQUESTED, rescheduleRequestedStartAt: opts.rescheduleStart, rescheduleRequestedEndAt: endAt, rescheduleRequestedByUserId: user.id, rescheduleNote: opts.note?.trim() || null }, include: bookingInclude });
        const recipient = user.id === appt.customerId ? appt.providerUserId : appt.customerId;
        await tx.notification.create({ data: { recipientId: recipient, actorId: user.id, type: NotificationType.APPOINTMENT_RESCHEDULE_REQUESTED, title: "Appointment reschedule requested", body: `A reschedule was requested for appointment ${appt.bookingNumber}.`, resourceType: "APPOINTMENT_BOOKING", resourceId: appt.id } });
        return updated;
      });
    }

    const data: Prisma.AppointmentBookingUpdateInput = { status: next };
    if (next === AppointmentBookingStatus.CONFIRMED) { data.confirmedAt = new Date(); data.rescheduleRequestedStartAt = null; data.rescheduleRequestedEndAt = null; data.rescheduleRequestedByUserId = null; data.rescheduleNote = null; }
    if (next === AppointmentBookingStatus.CANCELLED) { data.cancelledAt = new Date(); data.cancelledByUserId = user.id; data.cancelReason = opts?.reason?.trim() || null; }
    if (next === AppointmentBookingStatus.COMPLETED) { data.completedAt = new Date(); }
    if (next === AppointmentBookingStatus.REJECTED) { data.cancelReason = opts?.reason?.trim() || null; }

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.appointmentBooking.update({ where: { id: appt.id }, data, include: bookingInclude });
      const recipient = user.id === appt.customerId ? appt.providerUserId : appt.customerId;
      const titleMap: Partial<Record<AppointmentBookingStatus, string>> = { [AppointmentBookingStatus.CONFIRMED]: "Appointment confirmed", [AppointmentBookingStatus.REJECTED]: "Appointment rejected", [AppointmentBookingStatus.CANCELLED]: "Appointment cancelled", [AppointmentBookingStatus.COMPLETED]: "Appointment completed", [AppointmentBookingStatus.NO_SHOW]: "Appointment marked no-show" };
      const typeMap: Partial<Record<AppointmentBookingStatus, NotificationType>> = { [AppointmentBookingStatus.CONFIRMED]: NotificationType.APPOINTMENT_CONFIRMED, [AppointmentBookingStatus.REJECTED]: NotificationType.APPOINTMENT_REJECTED, [AppointmentBookingStatus.CANCELLED]: NotificationType.APPOINTMENT_CANCELLED, [AppointmentBookingStatus.COMPLETED]: NotificationType.APPOINTMENT_COMPLETED, [AppointmentBookingStatus.NO_SHOW]: NotificationType.APPOINTMENT_NO_SHOW };
      await tx.notification.create({ data: { recipientId: recipient, actorId: user.id, type: typeMap[next] ?? NotificationType.APPOINTMENT_CONFIRMED, title: titleMap[next] ?? "Appointment updated", body: `Appointment ${appt.bookingNumber} is now ${next}.`, resourceType: "APPOINTMENT_BOOKING", resourceId: appt.id } });
      return u;
    });
    return updated;
  }

  public confirm(user: Pick<User, "id">, id: string) { return this.transition(user, id, [AppointmentBookingStatus.PENDING], AppointmentBookingStatus.CONFIRMED, { providerOnly: true }); }
  public reject(user: Pick<User, "id">, id: string, reason?: string) { return this.transition(user, id, [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.RESCHEDULE_REQUESTED], AppointmentBookingStatus.REJECTED, { providerOnly: true, reason }); }
  public cancel(user: Pick<User, "id">, id: string, reason?: string) { return this.transition(user, id, [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.CONFIRMED, AppointmentBookingStatus.RESCHEDULE_REQUESTED], AppointmentBookingStatus.CANCELLED, { reason }); }
  public complete(user: Pick<User, "id">, id: string) { return this.transition(user, id, [AppointmentBookingStatus.CONFIRMED], AppointmentBookingStatus.COMPLETED, { providerOnly: true }); }
  public noShow(user: Pick<User, "id">, id: string) { return this.transition(user, id, [AppointmentBookingStatus.CONFIRMED], AppointmentBookingStatus.NO_SHOW, { providerOnly: true }); }
  public reschedule(user: Pick<User, "id">, id: string, startAt: string, note?: string) { return this.transition(user, id, [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.CONFIRMED], AppointmentBookingStatus.RESCHEDULE_REQUESTED, { rescheduleStart: new Date(startAt), note }); }
  public async acceptReschedule(user: Pick<User, "id">, id: string) {
    const appt = await this.prisma.appointmentBooking.findUnique({ where: { id }, include: bookingInclude });
    if (!appt) throw new NotFoundException("Appointment not found");
    if (appt.status !== AppointmentBookingStatus.RESCHEDULE_REQUESTED || !appt.rescheduleRequestedStartAt || !appt.rescheduleRequestedEndAt) throw new ConflictException("No reschedule request pending");
    // the other party must accept
    if (appt.rescheduleRequestedByUserId === user.id) throw new ForbiddenException("Requester cannot accept their own reschedule");
    if (appt.customerId !== user.id && appt.providerUserId !== user.id) throw new ForbiddenException("Access denied");
    // Revalidate against current availability: a block/override added after
    // the request must not be silently accepted into.
    const requestedStart = appt.rescheduleRequestedStartAt;
    const local = partsInTz(requestedStart, appt.timezoneSnapshot);
    const dateStr = `${local.year}-${pad(local.month)}-${pad(local.day)}`;
    let avail: Awaited<ReturnType<AppointmentsService["getAvailableSlots"]>>;
    try {
      avail = await this.getAvailableSlots(appt.serviceId, dateStr);
    } catch (e: unknown) {
      if (e instanceof NotFoundException) throw new ConflictException("Requested reschedule slot is no longer available");
      throw e;
    }
    if (!avail.slots.some((s) => s.startAt === requestedStart.toISOString())) throw new ConflictException("Requested reschedule slot is no longer available");
    return this.prisma.$transaction(async (tx) => {
      const conflict = await tx.appointmentBooking.findFirst({ where: { id: { not: appt.id }, providerUserId: appt.providerUserId, status: { in: [AppointmentBookingStatus.PENDING, AppointmentBookingStatus.CONFIRMED, AppointmentBookingStatus.RESCHEDULE_REQUESTED] }, startAt: { lt: appt.rescheduleRequestedEndAt! }, endAt: { gt: appt.rescheduleRequestedStartAt! } }, select: { id: true } });
      if (conflict) throw new ConflictException("Requested reschedule slot is no longer available");
      const updated = await tx.appointmentBooking.update({ where: { id: appt.id }, data: { status: AppointmentBookingStatus.CONFIRMED, startAt: appt.rescheduleRequestedStartAt!, endAt: appt.rescheduleRequestedEndAt!, confirmedAt: new Date(), rescheduleRequestedStartAt: null, rescheduleRequestedEndAt: null, rescheduleRequestedByUserId: null, rescheduleNote: null }, include: bookingInclude });
      const recipient = user.id === appt.customerId ? appt.providerUserId : appt.customerId;
      await tx.notification.create({ data: { recipientId: recipient, actorId: user.id, type: NotificationType.APPOINTMENT_RESCHEDULE_ACCEPTED, title: "Reschedule accepted", body: `Appointment ${appt.bookingNumber} reschedule was accepted.`, resourceType: "APPOINTMENT_BOOKING", resourceId: appt.id } });
      return updated;
    });
  }
}
