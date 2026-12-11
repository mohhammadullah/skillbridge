import type { UserRole } from "@/lib/auth/types";

export const SERVICE_TYPES = ["DIGITAL", "PHYSICAL"] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const DELIVERY_MODES = ["REMOTE", "ONSITE", "HYBRID"] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const SERVICE_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED"] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export interface ServiceCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface ServiceOwner {
  id: string;
  name: string | null;
  role: UserRole;
}

export interface ServiceImage {
  id: string;
  url: string;
  altText: string | null;
  sortOrder: number;
}

export interface ServiceArea {
  id?: string;
  city: string | null;
  district: string | null;
  division: string | null;
  country: string | null;
  label: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusKm: number | null;
}

export interface ServiceAreaInput {
  city?: string;
  district?: string;
  division?: string;
  country?: string;
  label?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
}

export interface Service {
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
  createdAt: string;
  updatedAt: string;
  category: ServiceCategory;
  owner: ServiceOwner;
  images: ServiceImage[];
  areas?: ServiceArea[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedServices {
  items: Service[];
  meta: PaginationMeta;
}

export interface ServiceImageInput {
  url: string;
  altText?: string;
  sortOrder?: number;
}

export interface ServicePayload {
  title: string;
  description: string;
  categoryId: string;
  type: ServiceType;
  deliveryMode: DeliveryMode;
  priceCents: number;
  currency?: string;
  deliveryTimeDays: number;
  locationCity?: string;
  locationCountry?: string;
  locationNotes?: string;
  images?: ServiceImageInput[];
  areas?: ServiceAreaInput[];
}
