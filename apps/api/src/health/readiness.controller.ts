import { Controller, Get, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from "@nestjs/swagger";
import { HEALTH_STATUS } from "@skillbridge/constants";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import { ReadinessResponseDto } from "./dto/readiness-response.dto";

@ApiTags("health")
@Controller("health/ready")
export class ReadinessController {
  private readonly logger = new Logger(ReadinessController.name);

  public constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: "Readiness probe - verifies the database connection" })
  @ApiOkResponse({ type: ReadinessResponseDto })
  @ApiServiceUnavailableResponse({ type: ReadinessResponseDto, description: "Database is unreachable" })
  public async getReadiness(): Promise<ReadinessResponseDto> {
    const timestamp = new Date().toISOString();

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: HEALTH_STATUS.ok, database: "up", timestamp };
    } catch (error: unknown) {
      this.logger.error("Database readiness check failed", error);
      throw new ServiceUnavailableException({
        status: HEALTH_STATUS.error,
        database: "down",
        timestamp,
        message: "Database is unavailable",
      });
    }
  }
}
