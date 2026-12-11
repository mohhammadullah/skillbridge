import { Module } from "@nestjs/common";
import { PublicProvidersController } from "./public-providers.controller";
import { PublicProvidersService } from "./public-providers.service";

@Module({
  controllers: [PublicProvidersController],
  providers: [PublicProvidersService],
  exports: [PublicProvidersService],
})
export class ProvidersModule {}
