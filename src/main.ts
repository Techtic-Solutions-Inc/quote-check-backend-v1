import { NestFactory } from "@nestjs/core";
import { Logger, ValidationPipe } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { ConfigService } from "@nestjs/config";
import { NestExpressApplication } from "@nestjs/platform-express";
import { SwaggerService } from "./common/services/swagger.service";
import * as express from "express";
import { join } from "path";

async function bootstrap() {
  const logger = new Logger(bootstrap.name);
  try {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
      rawBody: true,
    });
    const configService = app.get(ConfigService);

    // Configure raw body parsing for Stripe webhooks
    app.use("/api/webhooks/stripe", express.raw({ type: "application/json" }));

    // SendGrid Event Webhook: raw bytes for signature verification, and a
    // larger limit because event batches can exceed 100 KB. Must be
    // express.raw: a path-scoped express.json would make Nest skip its global
    // JSON parser for every other route.
    app.use(
      "/api/webhooks/sendgrid",
      express.raw({ type: "application/json", limit: "5mb" }),
    );

    // Serve static files from 'static' directory
    app.useStaticAssets(join(__dirname, "..", "static"), {
      prefix: "/",
    });

    // Global validation pipe
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    // Set global prefix for all routes
    app.setGlobalPrefix("api");
    app.setViewEngine("hbs");

    // CORS: trim entries. dotenv keeps the FIRST ALLOWED_ORIGINS if the key is duplicated.
    const allowedOrigins = (
      process.env.ALLOWED_ORIGINS || "http://localhost:3000"
    )
      .split(",")
      .map((origin) => origin.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    logger.log(`CORS allowed origins: ${allowedOrigins.join(" | ")}`);

    app.enableCors({
      origin: (
        origin: string | undefined,
        callback: (err: Error | null, allow?: boolean) => void,
      ) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        logger.warn(`CORS blocked origin: ${origin}`);
        callback(null, false);
      },
      credentials: true,
    });

    // Initialize SwaggerService and setup Swagger documentation
    const swaggerService = app.get(SwaggerService);
    const document = swaggerService.generateSwaggerDocument(app);
    SwaggerModule.setup("api/docs", app, document);

    // Start the server - Test case expects port 5000
    const port = process.env.PORT ?? 5000;
    await app.listen(port, () => {
      logger.log(`🚀 Server is running on port ${port}`);
      logger.log(`📱 API available at: http://localhost:${port}/api`);
      logger.log(`🏥 Health check at: http://localhost:${port}/api/health`);
      logger.log(`📚 API docs at: http://localhost:${port}/api/docs`);
      logger.log(
        `🧪 Test page at: http://localhost:${port}/subscription-payment-test.html`,
      );
    });
  } catch (error) {
    logger.error("❌ Failed to start application:", error);
    process.exit(1);
  }
}

bootstrap();
