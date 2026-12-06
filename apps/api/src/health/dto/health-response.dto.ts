import { ApiProperty } from "@nestjs/swagger";
import type { HealthResponse, HealthStatus } from "@skillbridge/shared-types";

export class HealthResponseDto implements HealthResponse {
  @ApiProperty({ example: "ok", enum: ["ok", "error"] })
  public status!: HealthStatus;

  @ApiProperty({ example: "skillbridge-api" })
  public service!: string;

  @ApiProperty({ example: "2026-01-01T00:00:00.000Z" })
  public timestamp!: string;

  @ApiProperty({ example: 12.34, description: "Process uptime in seconds" })
  public uptime!: number;
}
