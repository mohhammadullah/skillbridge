import { Controller, Get, Logger } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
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
  @ApiOperation({ summary: "Readiness probe — verifies the database connection" })
  @ApiOkResponse({ type: ReadinessResponseDto })
  public async getReadiness(): Promise<ReadinessResponseDto> {
    const timestamp = new Date().toISOString();

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: HEALTH_STATUS.ok, database: "up", timestamp };
    } catch (error: unknown) {
      this.logger.error("Database readiness check failed", error);
      return { status: HEALTH_STATUS.error, database: "down", timestamp };
    }
  }
}
