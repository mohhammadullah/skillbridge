import { Injectable } from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { PrismaClient } from "@skillbridge/prisma";

/**
 * Prisma connects lazily on first query, so a database outage does not stop the
 * API process from booting. Readiness can then report the outage explicitly.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  public async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
