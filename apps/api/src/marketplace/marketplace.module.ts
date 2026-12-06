import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AdminCategoriesController } from "./admin-categories.controller";
import { AdminServicesController } from "./admin-services.controller";
import { CategoriesController } from "./categories.controller";
import { MarketplaceService } from "./marketplace.service";
import { ServicesController } from "./services.controller";

@Module({
  imports: [AuthModule],
  controllers: [CategoriesController, ServicesController, AdminServicesController, AdminCategoriesController],
  providers: [MarketplaceService],
})
export class MarketplaceModule {}
