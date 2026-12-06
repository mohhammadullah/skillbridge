import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

/** Registers Swagger UI at /api/docs. */
export function configureSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle("SkillBridge API")
    .setDescription("Public API surface for the SkillBridge marketplace foundation.")
    .setVersion("0.1.0")
    .addTag("health", "Liveness and readiness probes")
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, document);
}
