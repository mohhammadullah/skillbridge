import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { resolve } from "node:path";
import { AppModule } from "./app.module";
import { configureSwagger } from "./config/swagger.config";
import { initSentryFromEnv, SentryGlobalFilter } from "./observability/sentry";

async function bootstrap(): Promise<void> {
  // SEC-02: error monitoring is opt-in via SENTRY_DSN (unset = fully inert).
  const sentryOn = initSentryFromEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  if (sentryOn) app.useGlobalFilters(new SentryGlobalFilter());
  const config = app.get(ConfigService);

  const port = config.get<number>("PORT", 3001);
  const corsOrigin = config.get<string>("CORS_ORIGIN", "http://localhost:3000");
  app.enableCors({ origin: corsOrigin.split(",").map((origin) => origin.trim()) });

  app.setGlobalPrefix("api", { exclude: ["health"] });

  // Local image storage: uploaded files are served read-only under /uploads.
  // Only active when STORAGE_PROVIDER=local; S3 mode needs no static serving.
  const storageProvider = (config.get<string>("STORAGE_PROVIDER") ?? "").trim().toLowerCase();
  if (storageProvider === "local") {
    const uploadDir = resolve((config.get<string>("UPLOAD_DIR") ?? "").trim() || "uploads");
    app.useStaticAssets(uploadDir, { prefix: "/uploads/", index: false });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  configureSwagger(app);

  await app.listen(port, "0.0.0.0");
}

void bootstrap();
