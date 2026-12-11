import type { DeliveryMode, ServiceStatus, ServiceType, UserRole } from "@skillbridge/prisma";
import type { ServiceResponseDto } from "./dto/service-response.dto";

export interface ServiceWithRelationsShape {
  id: string;
  title: string;
  slug: string;
  description: string;
  type: ServiceType;
  deliveryMode: DeliveryMode;
  status: ServiceStatus;
  isActive: boolean;
  priceCents: number;
  currency: string;
  deliveryTimeDays: number;
  locationCity: string | null;
  locationCountry: string | null;
  locationNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
  category: { id: string; name: string; slug: string; description: string | null };
  owner: { id: string; name: string | null; role: UserRole };
  images: { id: string; url: string; altText: string | null; sortOrder: number }[];
  areas?: {
    id: string;
    city: string | null;
    district: string | null;
    division: string | null;
    country: string | null;
    label: string | null;
    latitude: number | null;
    longitude: number | null;
    radiusKm: number | null;
  }[];
}

export function toServiceResponseDto(service: ServiceWithRelationsShape): ServiceResponseDto {
  return {
    id: service.id,
    title: service.title,
    slug: service.slug,
    description: service.description,
    type: service.type,
    deliveryMode: service.deliveryMode,
    status: service.status,
    isActive: service.isActive,
    priceCents: service.priceCents,
    currency: service.currency,
    deliveryTimeDays: service.deliveryTimeDays,
    locationCity: service.locationCity,
    locationCountry: service.locationCountry,
    locationNotes: service.locationNotes,
    createdAt: service.createdAt.toISOString(),
    updatedAt: service.updatedAt.toISOString(),
    category: service.category,
    owner: service.owner,
    images: service.images.map((img) => ({
      id: img.id,
      url: img.url,
      altText: img.altText,
      sortOrder: img.sortOrder,
    })),
    areas: (service.areas ?? []).map((a) => ({
      id: a.id,
      city: a.city,
      district: a.district,
      division: a.division,
      country: a.country,
      label: a.label,
      latitude: a.latitude,
      longitude: a.longitude,
      radiusKm: a.radiusKm,
    })),
  };
}
