import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { AdminAuditModule } from "../admin-audit/admin-audit.module";
import { LocalMarketplaceController } from "./local-marketplace.controller";
import { LocalMarketplaceService } from "./local-marketplace.service";

@Module({
  imports: [PrismaModule, AuthModule, AdminAuditModule],
  controllers: [LocalMarketplaceController],
  providers: [LocalMarketplaceService],
  exports: [LocalMarketplaceService],
})
export class LocalMarketplaceModule {}
