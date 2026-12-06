import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { APP, HEALTH_STATUS } from "@skillbridge/constants";
import type { HealthResponse } from "@skillbridge/shared-types";
import { HealthResponseDto } from "./dto/health-response.dto";

@ApiTags("health")
@Controller("health")
export class LivenessController {
  @Get()
  @ApiOperation({ summary: "Liveness probe — confirms the API process is running" })
  @ApiOkResponse({ type: HealthResponseDto })
  public getLiveness(): HealthResponse {
    return {
      status: HEALTH_STATUS.ok,
      service: `${APP.name.toLowerCase()}-api`,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }
}
