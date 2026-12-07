import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

/** Registers Swagger UI at /api/docs. */
export function configureSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle("SkillBridge API")
    .setDescription("Public API surface for the SkillBridge marketplace foundation.")
    .setVersion("0.1.0")
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Paste an access token issued by POST /api/auth/login.",
      },
      "bearer",
    )
    .addTag("health", "Liveness and readiness probes")
    .addTag("auth", "Registration, authentication, and session management")
    .addTag("categories", "Marketplace service categories")
    .addTag("services", "Marketplace service listings")
    .addTag("admin", "Administrative moderation endpoints")
    .addTag("booking", "Availability and booking scheduling")
    .addTag("contracts", "Booking-based contracts and acceptance")
    .addTag("orders", "Order execution and activity tracking")
    .addTag("conversations", "Order and booking conversations")
    .addTag("notifications", "User notifications")
    .addTag("realtime", "Realtime socket ticket bridge")
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, document);
}
