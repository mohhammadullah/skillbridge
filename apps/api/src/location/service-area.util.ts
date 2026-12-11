export type AreaLike = {
  city?: string | null;
  district?: string | null;
  division?: string | null;
  country?: string | null;
  label?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusKm?: number | null;
};

export type CustomerLocation = {
  city?: string | null;
  district?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export const DEFAULT_AREA_RADIUS_KM = 25;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function norm(v?: string | null): string {
  return (v ?? "").trim().toLowerCase();
}

function equalsCI(a?: string | null, b?: string | null): boolean {
  const x = norm(a);
  const y = norm(b);
  return x.length > 0 && x === y;
}

function containsEither(haystack?: string | null, needle?: string | null): boolean {
  const h = norm(haystack);
  const n = norm(needle);
  return h.length > 0 && n.length > 0 && (h.includes(n) || n.includes(h));
}

export function hasCustomerLocation(c: CustomerLocation): boolean {
  return Boolean(norm(c.city) || norm(c.district) || (c.latitude != null && c.longitude != null));
}

export function matchesArea(area: AreaLike, customer: CustomerLocation): boolean {
  if (equalsCI(area.city, customer.city) || equalsCI(area.district, customer.district)) return true;
  if (area.latitude != null && area.longitude != null && customer.latitude != null && customer.longitude != null) {
    return haversineKm(area.latitude, area.longitude, customer.latitude, customer.longitude) <= (area.radiusKm ?? DEFAULT_AREA_RADIUS_KM);
  }
  return false;
}

export type CoverageVerdict = "allow" | "outside" | "needs-location";

/**
 * Coverage decision for on-site bookings.
 * - Structured areas present: customer location required; any area match allows.
 * - Legacy text location only: city contains-match decides; coords-only customers pass (legacy has no coords to disprove).
 * - No areas and no legacy city/label: fail-open (legacy notes-only listings keep working).
 */
export function evaluateCoverage(input: {
  areas: AreaLike[];
  legacyCity?: string | null;
  legacyLabel?: string | null;
  customer: CustomerLocation;
}): CoverageVerdict {
  const { areas, legacyCity, legacyLabel, customer } = input;
  if (areas.length > 0) {
    if (!hasCustomerLocation(customer)) return "needs-location";
    return areas.some((a) => matchesArea(a, customer)) ? "allow" : "outside";
  }
  const legacy = legacyCity || legacyLabel;
  if (!legacy) return "allow";
  if (customer.city) {
    return containsEither(legacy, customer.city) ? "allow" : "outside";
  }
  if (customer.district) {
    return containsEither(legacy, customer.district) ? "allow" : "outside";
  }
  if (customer.latitude != null && customer.longitude != null) return "allow";
  return "needs-location";
}

/** Returns an error message or null. Mirrors LocalBusiness coordinate discipline. */
export function validateAreasInput(areas: AreaLike[] | undefined): string | null {
  if (!areas) return null;
  if (areas.length > 20) return "At most 20 service areas are allowed";
  for (const a of areas) {
    const hasText = Boolean(norm(a.city) || norm(a.district) || norm(a.label));
    const hasCoords = a.latitude != null || a.longitude != null;
    if (hasCoords && (a.latitude == null || a.longitude == null)) return "latitude and longitude must be provided together";
    if (a.latitude != null && (a.latitude < -90 || a.latitude > 90)) return "latitude must be between -90 and 90";
    if (a.longitude != null && (a.longitude < -180 || a.longitude > 180)) return "longitude must be between -180 and 180";
    if (a.radiusKm != null) {
      if (!hasCoords) return "radiusKm requires latitude and longitude";
      if (a.radiusKm <= 0 || a.radiusKm > 500) return "radiusKm must be between 0.1 and 500";
    }
    if (!hasText && !hasCoords) return "Each service area needs a city, district, label, or coordinates";
  }
  return null;
}

export function hasAnyAreaInput(areas: AreaLike[] | undefined): boolean {
  return Boolean(areas && areas.length > 0);
}
