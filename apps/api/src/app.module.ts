import { Module, type MiddlewareConsumer, type NestModule } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { BookingModule } from "./booking/booking.module";
import { ContractsModule } from "./contracts/contracts.module";
import { OrdersModule } from "./orders/orders.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { ChatModule } from "./chat/chat.module";
import { RealtimeModule } from "./realtime/realtime.module";
import { PaymentsModule } from "./payments/payments.module";
import { PayoutsModule } from "./payouts/payouts.module";
import { ReconciliationModule } from "./reconciliation/reconciliation.module";
import { ReviewsModule } from "./reviews/reviews.module";
import { ReportsModule } from "./reports/reports.module";
import { DisputesModule } from "./disputes/disputes.module";
import { ProviderVerificationModule } from "./provider-verification/provider-verification.module";
import { AdminAuditModule } from "./admin-audit/admin-audit.module";
import { ProjectsModule } from "./projects/projects.module";
import { CommerceModule } from "./commerce/commerce.module";
import { AppointmentsModule } from "./appointments/appointments.module";
import { LocalMarketplaceModule } from "./local-marketplace/local-marketplace.module";
import { LivenessController } from "./health/liveness.controller";
import { ReadinessController } from "./health/readiness.controller";
import { MarketplaceModule } from "./marketplace/marketplace.module";
import { PrismaModule } from "./prisma/prisma.module";
import { StorageModule } from "./storage/storage.module";
import { ProvidersModule } from "./providers/providers.module";
import { FavoritesModule } from "./favorites/favorites.module";
import { MailModule } from "./mail/mail.module";
import { SavedSearchesModule } from "./saved-searches/saved-searches.module";
import { AdminUsersModule } from "./admin-users/admin-users.module";
import { AiModule } from "./ai/ai.module";
import { SecurityHeadersMiddleware } from "./observability/security-headers.middleware";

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
    ContractsModule,
    OrdersModule,
    NotificationsModule,
    ChatModule,
    RealtimeModule,
    PaymentsModule,
    PayoutsModule,
    ReconciliationModule,
    ReviewsModule,
    ReportsModule,
    DisputesModule,
    ProviderVerificationModule,
    AdminAuditModule,
    ProjectsModule,
    CommerceModule,
    AppointmentsModule,
    LocalMarketplaceModule,
    StorageModule,
    ProvidersModule,
    FavoritesModule,
    MailModule,
    SavedSearchesModule,
    AdminUsersModule,
    AiModule,
  ],
  controllers: [LivenessController, ReadinessController],
})
export class AppModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    consumer.apply(SecurityHeadersMiddleware).forRoutes("*");
  }
}
