import { Logger, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { ServeStaticModule } from "@nestjs/serve-static";
import { BullModule } from "@nestjs/bull";
import { join } from "path";
import { AuthModule } from "./modules/auth/auth.module";
import { GuestModule } from "./modules/guest/guest.module";
import { VendorModule } from "./modules/vendor/vendor.module";
import { UploadModule } from "./modules/upload/upload.module";
import { QuoteModule } from "./modules/quote/quote.module";
import { CustomerModule } from "./modules/customer/customer.module";
import { ContactFormModule } from "./modules/contact/contact.module";
import { CmsModule } from "./modules/cms/cms.module";
import { FaqModule } from "./modules/faq/faq.module";
import { DisclaimerModule } from "./modules/disclaimer/disclaimer.module";
import { SubAdminModule } from "./modules/sub-admin/sub-admin.module";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { WebsiteConfigModule } from "./modules/website-config/website-config.module";
import { FileProcessingModule } from "./modules/file-processing/file-processing.module";
import { SubscriptionModule } from "./modules/subscription/subscription.module";
import { AdminModule } from "./modules/admin/admin.module";
import { EmailQueueModule } from "./common/queues/email-queue.module";
import { VendorSuggestionModule } from "./modules/vendor-suggestion/vendor-suggestion.module";
import { PdfReportModule } from "./modules/report/report.module";
import { NotificationModule } from "./modules/notification/notification.module";
import { InviteBidModule } from "./modules/invite-bid/invite-bid.module";
import { AdminEmailModule } from "./modules/admin-email/admin-email.module";
import { JwtStrategy } from "./common/strategies/jwt.strategy";
import { User, UserSchema } from "./database/schemas/user.schema";
import { Guest, GuestSchema } from "./database/schemas/guest.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "./database/schemas/processed-quote.schema";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { SwaggerService } from "./common/services/swagger.service";
import { SeedModule } from "./database/seeders/seeder.module";
import { MigrationModule } from "./database/migrations/migration.module";
import { LoggerMiddleware } from "./common/middleware/logger.middleware";
import { PdfContentTypeMiddleware } from "./common/middleware/pdf-content-type.middleware";
import { bullConfig } from "./configs/bull.config";

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    // Bull Queue Configuration
    BullModule.forRoot(bullConfig),

    // Static file serving
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, "..", "static"),
      serveRoot: "/static",
    }),

    // Uploads file serving with proper Content-Type headers for PDFs
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, "..", "uploads"),
      serveRoot: "/uploads",
      serveStaticOptions: {
        setHeaders: (res, path) => {
          // Set Content-Type header for PDF files
          if (path.endsWith(".pdf")) {
            res.setHeader("Content-Type", "application/pdf");
            res.setHeader(
              "Content-Disposition",
              `inline; filename="${path.split("/").pop()}"`,
            );
          }
        },
      },
    }),

    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => {
        const logger = new Logger("MongoDB");
        // Support both MONGODB_URI and CENTRAL_DB_URI for test case compatibility
        const mongoUri = configService.get<string>("MONGODB_URI");

        if (!mongoUri) {
          logger.error("❌ MongoDB URI not found in environment variables");
          throw new Error("MongoDB URI is required");
        }

        logger.log("🔌 Attempting to connect to MongoDB...");

        return {
          uri: mongoUri,
          connectionFactory: (connection) => {
            connection.on("connected", () => {
              logger.log("✅ MongoDB connected successfully");
            });
            connection.on("error", (error) => {
              logger.error("❌ MongoDB connection error:", error.message);
            });
            connection.on("disconnected", () => {
              logger.warn("⚠️ MongoDB disconnected");
            });
            return connection;
          },
        };
      },
      inject: [ConfigService],
    }),

    // Database Models
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Guest.name, schema: GuestSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
    ]),

    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (config: ConfigService) => ({
        secret: config.get<string>("JWT_SECRET") || "your-secret-key",
        signOptions: {
          expiresIn: (config.get<string>("JWT_ACCESS_EXPIRY") || "900") as any,
        },
      }),
      inject: [ConfigService],
    }),
    PassportModule,

    // Feature Modules
    AuthModule,
    GuestModule,
    VendorModule,
    UploadModule,
    QuoteModule,
    CustomerModule,
    ContactFormModule,
    CmsModule,
    FaqModule,
    DisclaimerModule,
    SubAdminModule,
    DashboardModule,
    WebsiteConfigModule,
    FileProcessingModule,
    SubscriptionModule,
    AdminModule,
    EmailQueueModule,
    VendorSuggestionModule,
    PdfReportModule,
    NotificationModule,
    InviteBidModule,
    AdminEmailModule,
    SeedModule,
    MigrationModule,
  ],
  controllers: [AppController],
  providers: [JwtStrategy, AppService, SwaggerService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes("*");
    // Apply PDF Content-Type middleware before static file serving
    consumer.apply(PdfContentTypeMiddleware).forRoutes("/uploads/reports/*");
  }
}
