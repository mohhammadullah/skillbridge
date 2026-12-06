import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { BookingModule } from "./booking/booking.module";
import { LivenessController } from "./health/liveness.controller";
import { ReadinessController } from "./health/readiness.controller";
import { MarketplaceModule } from "./marketplace/marketplace.module";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // The API reads its own .env first, then the root .env, then the Prisma
      // workspace .env (which Prisma CLI loads by convention).
      envFilePath: [".env", "../../.env", "../../prisma/.env"],
    }),
    PrismaModule,
    AuthModule,
    MarketplaceModule,
    BookingModule,
  ],
  controllers: [LivenessController, ReadinessController],
})
export class AppModule {}
