/**
 * Types shared across application boundaries.
 * This package has no runtime dependencies and contains no business logic.
 */

export type HealthStatus = "ok" | "error";

/** Shape returned by `GET /health` (and the framework-agnostic root health check). */
export interface HealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptime: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ApiSuccessResponse<T> {
  data: T;
  message?: string;
}

export interface ApiErrorResponse {
  statusCode: number;
  message: string;
  error?: string;
}
