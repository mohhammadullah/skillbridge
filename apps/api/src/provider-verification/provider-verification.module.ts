import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { PrismaModule } from "../prisma/prisma.module";
import { ProviderVerificationController } from "./provider-verification.controller";
import { ProviderVerificationService } from "./provider-verification.service";

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule],
  controllers: [ProviderVerificationController],
  providers: [ProviderVerificationService],
  exports: [ProviderVerificationService],
})
export class ProviderVerificationModule {}
