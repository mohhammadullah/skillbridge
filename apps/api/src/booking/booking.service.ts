import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BookingStatus, NotificationType, Prisma, ServiceStatus, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import type { CreateAvailabilityExceptionDto, UpsertAvailabilityDto } from "./dto/availability.dto";
import type { CreateBookingDto, ListBookingsQueryDto } from "./dto/booking.dto";
import { evaluateCoverage } from "../location/service-area.util";

const bookingInclude = {
  service: { select: { id: true, title: true, slug: true, ownerId: true, type: true, deliveryMode: true } },
  customer: { select: { id: true, name: true, role: true } },
  freelancer: { select: { id: true, name: true, role: true } },
} satisfies Prisma.BookingInclude;

type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export interface Slot {
  startAt: string;
  endAt: string;
  label: string;
}

@Injectable()
export class BookingService {
  public constructor(private readonly prisma: PrismaService) {}

  public async getMyAvailability(user: Pick<User, "id" | "role">) {
    this.assertFreelancer(user);
    const availability = await this.prisma.freelancerAvailability.findUnique({
      where: { freelancerId: user.id },
      include: { weeklyRules: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] } },
    });
    const exceptions = await this.prisma.freelancerAvailabilityException.findMany({
      where: { freelancerId: user.id, date: { gte: this.startOfTodayUtc() } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });
    return { availability, exceptions };
  }

  public async upsertMyAvailability(user: Pick<User, "id" | "role">, dto: UpsertAvailabilityDto) {
    this.assertFreelancer(user);
    const timezone = this.normalizeTimezone(dto.timezone ?? "Asia/Dhaka");
    this.validateWeeklyRules(dto.weeklyRules);

    const availability = await this.prisma.freelancerAvailability.upsert({
      where: { freelancerId: user.id },
      create: {
        freelancerId: user.id,
        timezone,
        slotDurationMinutes: dto.slotDurationMinutes,
        bufferMinutes: dto.bufferMinutes ?? 0,
        weeklyRules: { create: dto.weeklyRules.map((r) => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isEnabled: r.isEnabled ?? true })) },
      },
      update: {
        timezone,
        slotDurationMinutes: dto.slotDurationMinutes,
        bufferMinutes: dto.bufferMinutes ?? 0,
        weeklyRules: {
          deleteMany: {},
          create: dto.weeklyRules.map((r) => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isEnabled: r.isEnabled ?? true })),
        },
      },
      include: { weeklyRules: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] } },
    });
    return availability;
  }

  public async createException(user: Pick<User, "id" | "role">, dto: CreateAvailabilityExceptionDto) {
    this.assertFreelancer(user);
    const date = this.parseDateOnly(dto.date);
    if (dto.isAvailable) {
      // Supported as an explicit available override window.
      if (!dto.startTime || !dto.endTime) throw new BadRequestException("startTime and endTime are required for available exceptions");
      this.assertTimeRange(dto.startTime, dto.endTime);
    } else if (dto.startTime || dto.endTime) {
      if (!dto.startTime || !dto.endTime) throw new BadRequestException("Both startTime and endTime are required when specifying a partial unavailable window");
      this.assertTimeRange(dto.startTime, dto.endTime);
    }
    return this.prisma.freelancerAvailabilityException.create({
      data: {
        freelancerId: user.id,
        date,
        isAvailable: dto.isAvailable ?? false,
        startTime: dto.startTime ?? null,
        endTime: dto.endTime ?? null,
        reason: this.nullable(dto.reason),
      },
    });
  }

  public async deleteException(user: Pick<User, "id" | "role">, id: string) {
    this.assertFreelancer(user);
    const existing = await this.prisma.freelancerAvailabilityException.findUnique({ where: { id } });
    if (!existing || existing.freelancerId !== user.id) throw new NotFoundException("Availability exception not found");
    await this.prisma.freelancerAvailabilityException.delete({ where: { id } });
  }

  public async getFreelancerAvailability(freelancerId: string) {
    const availability = await this.prisma.freelancerAvailability.findUnique({
      where: { freelancerId },
      include: { weeklyRules: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] } },
    });
    if (!availability) throw new NotFoundException("Freelancer availability not configured");
    return availability;
  }

  public async getAvailableSlots(serviceId: string, date: string, timezone?: string): Promise<{ serviceId: string; date: string; timezone: string; slots: Slot[] }> {
    const service = await this.prisma.service.findUnique({ where: { id: serviceId }, select: { id: true, ownerId: true, status: true, isActive: true } });
    if (!service || service.status !== ServiceStatus.APPROVED || !service.isActive) throw new NotFoundException("Service not found");
    const availability = await this.prisma.freelancerAvailability.findUnique({ where: { freelancerId: service.ownerId }, include: { weeklyRules: true } });
    const tz = this.normalizeTimezone(timezone ?? availability?.timezone ?? "Asia/Dhaka");
    if (!availability) return { serviceId, date, timezone: tz, slots: [] };

    const dateObj = this.parseDateOnly(date);
    const dayOfWeek = this.getDayOfWeekInTimezone(dateObj, tz);
    const baseRules = availability.weeklyRules.filter((r) => r.dayOfWeek === dayOfWeek && r.isEnabled);
    const exceptions = await this.prisma.freelancerAvailabilityException.findMany({ where: { freelancerId: service.ownerId, date: dateObj } });
    if (exceptions.some((e) => !e.isAvailable && !e.startTime && !e.endTime)) return { serviceId, date, timezone: tz, slots: [] };

    // Date-specific available windows override/extend schedule for that date.
    const availableWindows = exceptions.filter((e) => e.isAvailable && e.startTime && e.endTime);
    const rules = availableWindows.length > 0
      ? availableWindows.map((e) => ({ dayOfWeek, startTime: e.startTime as string, endTime: e.endTime as string, isEnabled: true }))
      : baseRules;
    if (rules.length === 0) return { serviceId, date, timezone: tz, slots: [] };

    const windowStartUtc = this.zonedDateTimeToUtc(date, "00:00", tz);
    const windowEndUtc = this.zonedDateTimeToUtc(date, "23:59", tz);
    const endOfDay = new Date(windowEndUtc.getTime() + 60_000);

    const bookings = await this.prisma.booking.findMany({
      where: { freelancerId: service.ownerId, status: { in: [BookingStatus.REQUESTED, BookingStatus.ACCEPTED] }, startAt: { lt: endOfDay }, endAt: { gt: windowStartUtc } },
      select: { startAt: true, endAt: true },
    });

    const now = new Date();
    const slots: Slot[] = [];
    for (const rule of rules) {
      let cursor = this.zonedDateTimeToUtc(date, rule.startTime, tz);
      const ruleEnd = this.zonedDateTimeToUtc(date, rule.endTime, tz);
      while (cursor.getTime() + availability.slotDurationMinutes * 60_000 <= ruleEnd.getTime()) {
        const slotEnd = new Date(cursor.getTime() + availability.slotDurationMinutes * 60_000);
        const blockedByException = exceptions.some((e) => this.overlapsException(cursor, slotEnd, date, tz, e));
        const blockedByBooking = bookings.some((b) => cursor < b.endAt && slotEnd > b.startAt);
        const inPast = cursor <= now;
        if (!blockedByException && !blockedByBooking && !inPast) {
          slots.push({ startAt: cursor.toISOString(), endAt: slotEnd.toISOString(), label: `${rule.startTime}` });
        }
        cursor = new Date(slotEnd.getTime() + availability.bufferMinutes * 60_000);
      }
    }
    slots.sort((a, b) => a.startAt.localeCompare(b.startAt));
    return { serviceId, date, timezone: tz, slots };
  }

  public async createBooking(user: Pick<User, "id" | "role">, dto: CreateBookingDto): Promise<BookingWithRelations> {
    if (user.role !== UserRole.CUSTOMER) throw new ForbiddenException("Only customers can create bookings");
    const service = await this.prisma.service.findUnique({ where: { id: dto.serviceId }, include: { owner: true, areas: true } });
    if (!service || service.status !== ServiceStatus.APPROVED || !service.isActive) throw new NotFoundException("Service not found");
    if (service.ownerId === user.id) throw new BadRequestException("You cannot book your own service");

    // LOC-01: on-site services require a customer location inside coverage.
    if (service.deliveryMode === "ONSITE") {
      if ((dto.customerLatitude != null) !== (dto.customerLongitude != null)) throw new BadRequestException("customerLatitude and customerLongitude must be provided together");
      const verdict = evaluateCoverage({
        areas: service.areas,
        legacyCity: service.locationCity,
        customer: { city: dto.customerCity, district: dto.customerDistrict, latitude: dto.customerLatitude, longitude: dto.customerLongitude },
      });
      if (verdict === "needs-location") throw new BadRequestException("Customer location (city or district) is required for on-site services");
      if (verdict === "outside") throw new BadRequestException("Outside the service area for this on-site service");
    }

    const availability = await this.prisma.freelancerAvailability.findUnique({ where: { freelancerId: service.ownerId }, include: { weeklyRules: true } });
    if (!availability) throw new BadRequestException("Freelancer has not configured availability");

    const tz = this.normalizeTimezone(dto.timezone ?? availability.timezone ?? "Asia/Dhaka");
    this.parseDateOnly(dto.date); // validate
    const startAt = this.zonedDateTimeToUtc(dto.date, dto.startTime, tz);
    const endAt = new Date(startAt.getTime() + availability.slotDurationMinutes * 60_000);
    if (startAt <= new Date()) throw new BadRequestException("Cannot book a slot in the past");

    // Validate slot is actually available (schedule + exceptions + conflicts)
    const dayOfWeek = this.getDayOfWeekInTimezone(this.parseDateOnly(dto.date), tz);
    const baseRules = availability.weeklyRules.filter((r) => r.dayOfWeek === dayOfWeek && r.isEnabled);
    const exceptions = await this.prisma.freelancerAvailabilityException.findMany({ where: { freelancerId: service.ownerId, date: this.parseDateOnly(dto.date) } });
    if (exceptions.some((e) => !e.isAvailable && !e.startTime && !e.endTime)) throw new BadRequestException("Freelancer is unavailable on this date");

    const availableWindows = exceptions.filter((e) => e.isAvailable && e.startTime && e.endTime);
    const rules = availableWindows.length > 0
      ? availableWindows.map((e) => ({ startTime: e.startTime as string, endTime: e.endTime as string }))
      : baseRules.map((r) => ({ startTime: r.startTime, endTime: r.endTime }));
    const fitsRule = rules.some((r) => {
      const rs = this.zonedDateTimeToUtc(dto.date, r.startTime, tz);
      const re = this.zonedDateTimeToUtc(dto.date, r.endTime, tz);
      return startAt >= rs && endAt <= re;
    });
    if (!fitsRule) throw new BadRequestException("Selected time is outside freelancer working hours");
    if (exceptions.some((e) => this.overlapsException(startAt, endAt, dto.date, tz, e))) throw new BadRequestException("Selected time is unavailable");

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Lock freelancer row to serialize concurrent booking decisions.
        await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${service.ownerId} FOR UPDATE`;

        const conflict = await tx.booking.findFirst({
          where: { freelancerId: service.ownerId, status: { in: [BookingStatus.REQUESTED, BookingStatus.ACCEPTED] }, startAt: { lt: endAt }, endAt: { gt: startAt } },
          select: { id: true },
        });
        if (conflict) throw new ConflictException("This time slot is no longer available");

        return tx.booking.create({
          data: {
            customerId: user.id,
            freelancerId: service.ownerId,
            serviceId: service.id,
            startAt,
            endAt,
            timezone: tz,
            status: BookingStatus.REQUESTED,
            priceCentsSnapshot: service.priceCents,
            currencySnapshot: service.currency,
            customerCity: this.nullable(dto.customerCity),
            customerDistrict: this.nullable(dto.customerDistrict),
            customerNotes: this.nullable(dto.customerNotes),
          },
          include: bookingInclude,
        });
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "23P01") {
        throw new ConflictException("This time slot is no longer available");
      }
      throw error;
    }
  }

  public async listMyBookings(user: Pick<User, "id" | "role">, query: ListBookingsQueryDto) {
    const where: Prisma.BookingWhereInput = user.role === UserRole.FREELANCER
      ? { freelancerId: user.id }
      : user.role === UserRole.ADMIN
        ? {}
        : { customerId: user.id };
    if (query.status) where.status = query.status;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({ where, include: bookingInclude, orderBy: [{ startAt: "desc" }], skip: (page - 1) * limit, take: limit }),
      this.prisma.booking.count({ where }),
    ]);
    return { items, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }

  public async getBooking(user: Pick<User, "id" | "role">, id: string): Promise<BookingWithRelations> {
    const booking = await this.prisma.booking.findUnique({ where: { id }, include: bookingInclude });
    if (!booking) throw new NotFoundException("Booking not found");
    const isParty = booking.customerId === user.id || booking.freelancerId === user.id;
    const isAdmin = user.role === UserRole.ADMIN;
    if (!isParty && !isAdmin) throw new ForbiddenException("You do not have access to this booking");
    return booking;
  }

  public async acceptBooking(user: Pick<User, "id" | "role">, id: string): Promise<BookingWithRelations> {
    return this.transition(id, user, { from: [BookingStatus.REQUESTED], to: BookingStatus.ACCEPTED, allowedRoles: [UserRole.FREELANCER], ownerField: "freelancerId" });
  }
  public async rejectBooking(user: Pick<User, "id" | "role">, id: string): Promise<BookingWithRelations> {
    return this.transition(id, user, { from: [BookingStatus.REQUESTED], to: BookingStatus.REJECTED, allowedRoles: [UserRole.FREELANCER], ownerField: "freelancerId" });
  }
  public async cancelBooking(user: Pick<User, "id" | "role">, id: string): Promise<BookingWithRelations> {
    return this.transition(id, user, { from: [BookingStatus.REQUESTED, BookingStatus.ACCEPTED], to: BookingStatus.CANCELLED, allowedRoles: [UserRole.CUSTOMER, UserRole.FREELANCER], ownerField: "either" });
  }
  public async completeBooking(user: Pick<User, "id" | "role">, id: string): Promise<BookingWithRelations> {
    return this.transition(id, user, { from: [BookingStatus.ACCEPTED], to: BookingStatus.COMPLETED, allowedRoles: [UserRole.FREELANCER], ownerField: "freelancerId" });
  }

  private async transition(id: string, user: Pick<User, "id" | "role">, opts: { from: BookingStatus[]; to: BookingStatus; allowedRoles: UserRole[]; ownerField: "freelancerId" | "customerId" | "either" }): Promise<BookingWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({ where: { id }, include: bookingInclude });
      if (!booking) throw new NotFoundException("Booking not found");
      if (!opts.allowedRoles.includes(user.role) && user.role !== UserRole.ADMIN) throw new ForbiddenException("You cannot perform this action");
      const isOwner = opts.ownerField === "either" ? (booking.customerId === user.id || booking.freelancerId === user.id) : booking[opts.ownerField] === user.id;
      if (!isOwner && user.role !== UserRole.ADMIN) throw new ForbiddenException("You cannot perform this action");
      if (!opts.from.includes(booking.status)) throw new BadRequestException(`Cannot transition booking from ${booking.status} to ${opts.to}`);

      // When accepting, recheck conflicts (race-safe with DB exclusion constraint too).
      if (opts.to === BookingStatus.ACCEPTED) {
        await tx.$queryRaw`SELECT id FROM "users" WHERE id = ${booking.freelancerId} FOR UPDATE`;
        const conflict = await tx.booking.findFirst({
          where: { id: { not: booking.id }, freelancerId: booking.freelancerId, status: BookingStatus.ACCEPTED, startAt: { lt: booking.endAt }, endAt: { gt: booking.startAt } },
          select: { id: true },
        });
        if (conflict) throw new ConflictException("An overlapping booking is already accepted");
      }

      try {
        const updated = await tx.booking.update({ where: { id: booking.id }, data: { status: opts.to, ...(opts.to === BookingStatus.COMPLETED ? { completedAt: new Date() } : {}) }, include: bookingInclude });
        const recipientId = user.id === booking.customerId ? booking.freelancerId : booking.customerId;
        const typeMap: Partial<Record<BookingStatus, NotificationType>> = {
          [BookingStatus.ACCEPTED]: NotificationType.BOOKING_ACCEPTED,
          [BookingStatus.REJECTED]: NotificationType.BOOKING_REJECTED,
          [BookingStatus.CANCELLED]: NotificationType.BOOKING_CANCELLED,
          [BookingStatus.COMPLETED]: NotificationType.BOOKING_COMPLETED,
        };
        const type = typeMap[opts.to];
        if (type) {
          await tx.notification.create({
            data: {
              recipientId,
              actorId: user.id,
              type,
              title: `Booking ${opts.to.toLowerCase()}`,
              body: `Your booking for "${booking.service.title}" was ${opts.to.toLowerCase()}.`,
              resourceType: "BOOKING",
              resourceId: booking.id,
            },
          });
        }
        return updated;
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "23P01") {
          throw new ConflictException("This time slot is no longer available");
        }
        throw error;
      }
    });
  }

  private assertFreelancer(user: Pick<User, "id" | "role">) {
    if (user.role !== UserRole.FREELANCER) throw new ForbiddenException("Only freelancers can manage availability");
  }

  private validateWeeklyRules(rules: Array<{ dayOfWeek: number; startTime: string; endTime: string }>) {
    for (const r of rules) this.assertTimeRange(r.startTime, r.endTime);
  }

  private assertTimeRange(start: string, end: string) {
    if (this.toMinutes(start) >= this.toMinutes(end)) throw new BadRequestException("startTime must be before endTime");
  }

  private toMinutes(value: string): number {
    const [h, m] = value.split(":").map(Number);
    return h * 60 + m;
  }

  private nullable(value: string | undefined | null): string | null {
    if (value === undefined || value === null) return null;
    const t = value.trim();
    return t.length === 0 ? null : t;
  }

  private normalizeTimezone(value: string): string {
    const tz = value.trim() || "Asia/Dhaka";
    try { Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date()); return tz; } catch { throw new BadRequestException("Invalid timezone"); }
  }

  private parseDateOnly(value: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException("Invalid date format");
    const [y, mo, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) throw new BadRequestException("Invalid date");
    return dt;
  }

  private startOfTodayUtc(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }

  private getDayOfWeekInTimezone(date: Date, timezone: string): number {
    // Use noon UTC to avoid DST edge when mapping date-only.
    const probe = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12, 0, 0));
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" }).format(probe);
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return map[weekday] ?? 0;
  }

  private zonedDateTimeToUtc(date: string, time: string, timezone: string): Date {
    const [y, mo, d] = date.split("-").map(Number);
    const [hh, mm] = time.split(":").map(Number);
    // Initial guess as UTC, then adjust by observed timezone offset.
    let guess = new Date(Date.UTC(y, mo - 1, d, hh, mm, 0));
    for (let i = 0; i < 3; i++) {
      const parts = this.getZonedParts(guess, timezone);
      const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
      const want = Date.UTC(y, mo - 1, d, hh, mm, 0);
      const diff = want - asUtc;
      if (diff === 0) return guess;
      guess = new Date(guess.getTime() + diff);
    }
    return guess;
  }

  private getZonedParts(date: Date, timezone: string): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const parts = fmt.formatToParts(date);
    const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? "0");
    return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour") % 24, minute: get("minute"), second: get("second") };
  }

  private overlapsException(slotStart: Date, slotEnd: Date, date: string, tz: string, ex: { isAvailable: boolean; startTime: string | null; endTime: string | null }): boolean {
    if (ex.isAvailable) {
      // Availability override windows are not used as blockers.
      return false;
    }
    if (!ex.startTime && !ex.endTime) return true; // whole day unavailable
    if (ex.startTime && ex.endTime) {
      const exStart = this.zonedDateTimeToUtc(date, ex.startTime, tz);
      const exEnd = this.zonedDateTimeToUtc(date, ex.endTime, tz);
      return slotStart < exEnd && slotEnd > exStart;
    }
    return false;
  }
}
