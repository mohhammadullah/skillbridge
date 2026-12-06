import { ApiProperty } from "@nestjs/swagger";
import type { HealthStatus } from "@skillbridge/shared-types";

export class ReadinessResponseDto {
  @ApiProperty({ example: "ok", enum: ["ok", "error"] })
  public status!: HealthStatus;

  @ApiProperty({ example: "up", enum: ["up", "down"] })
  public database!: "up" | "down";

  @ApiProperty({ example: "2026-01-01T00:00:00.000Z" })
  public timestamp!: string;
}
