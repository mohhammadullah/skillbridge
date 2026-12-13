import { apiRequest } from "@/lib/api/client";
import type { PaginatedServices, Service, ServiceCategory, ServicePayload } from "./types";

export interface ServiceQuery {
  q?: string;
  category?: string;
  type?: string;
  deliveryMode?: string;
  city?: string;
  district?: string;
  lat?: string;
  lng?: string;
  radiusKm?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: string;
  limit?: string;
}

function toQueryString(query: ServiceQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      params.set(key, value);
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export async function listCategories(): Promise<ServiceCategory[]> {
  return apiRequest<ServiceCategory[]>("/api/marketplace/categories", { method: "GET" });
}

export async function listServices(query: ServiceQuery = {}): Promise<PaginatedServices> {
  return apiRequest<PaginatedServices>(`/api/marketplace/services${toQueryString(query)}`, { method: "GET" });
}

export async function getServiceBySlug(slug: string): Promise<Service> {
  return apiRequest<Service>(`/api/marketplace/services/by-slug/${encodeURIComponent(slug)}`, { method: "GET" });
}

export async function getRelatedServices(slug: string, limit = 6): Promise<Service[]> {
  const data = await apiRequest<{ items?: Service[] }>(`/api/marketplace/services/by-slug/${encodeURIComponent(slug)}/related?limit=${limit}`, { method: "GET" });
  return Array.isArray(data?.items) ? data.items : [];
}

export async function listMyServices(query: ServiceQuery = {}): Promise<PaginatedServices> {
  return apiRequest<PaginatedServices>(`/api/marketplace/services/my${toQueryString(query)}`, { method: "GET" });
}

export async function createService(payload: ServicePayload): Promise<Service> {
  return apiRequest<Service>("/api/marketplace/services", { method: "POST", body: JSON.stringify(payload) });
}

export async function updateService(id: string, payload: Partial<ServicePayload>): Promise<Service> {
  return apiRequest<Service>(`/api/marketplace/services/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) });
}

export async function deleteService(id: string): Promise<void> {
  await apiRequest<null>(`/api/marketplace/services/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function listPendingServices(query: ServiceQuery = {}): Promise<PaginatedServices> {
  return apiRequest<PaginatedServices>(`/api/marketplace/admin/services/pending${toQueryString(query)}`, { method: "GET" });
}

export async function approveService(id: string): Promise<Service> {
  return apiRequest<Service>(`/api/marketplace/admin/services/${encodeURIComponent(id)}/approve`, { method: "PATCH" });
}

export async function rejectService(id: string): Promise<Service> {
  return apiRequest<Service>(`/api/marketplace/admin/services/${encodeURIComponent(id)}/reject`, { method: "PATCH" });
}
