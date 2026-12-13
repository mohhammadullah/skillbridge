import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { MarketplaceModule } from "../marketplace/marketplace.module";
import { AiController } from "./ai.controller";
import { AiService } from "./ai.service";
import { AiUsageService } from "./ai-usage.service";

@Module({
  imports: [AuthModule, MarketplaceModule],
  controllers: [AiController],
  providers: [AiService, AiUsageService],
})
export class AiModule {}
