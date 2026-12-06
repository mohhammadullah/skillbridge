import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureSwagger } from "./config/swagger.config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  const port = config.get<number>("PORT", 3001);
  const corsOrigin = config.get<string>("CORS_ORIGIN", "http://localhost:3000");
  app.enableCors({ origin: corsOrigin.split(",").map((origin) => origin.trim()) });

  app.setGlobalPrefix("api", { exclude: ["health"] });

  // Request DTO validation will be configured when the first mutating endpoint
  // lands (with class-validator, or Zod at the route boundary). Health endpoints
  // take no input, so a global pipe is unnecessary in Phase 1.

  configureSwagger(app);

  await app.listen(port);
}

void bootstrap();
