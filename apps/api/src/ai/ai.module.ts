import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { MarketplaceModule } from "../marketplace/marketplace.module";
import { AiChatController } from "./ai-chat.controller";
import { AiChatService } from "./ai-chat.service";
import { AiController } from "./ai.controller";
import { AiService } from "./ai.service";
import { AiUsageService } from "./ai-usage.service";

@Module({
  imports: [AuthModule, MarketplaceModule],
  controllers: [AiController, AiChatController],
  providers: [AiService, AiChatService, AiUsageService],
})
export class AiModule {}
