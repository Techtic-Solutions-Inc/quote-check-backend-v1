import { NestFactory } from "@nestjs/core";
import { AdminNotificationPreferencesSeederService } from "./admin-notification-preferences-seeder.service";
import { SeedModule } from "./seeder.module";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(SeedModule);

  try {
    console.info("🚀 Starting admin notification preferences update...");

    const adminNotificationPreferencesSeeder = app.get(
      AdminNotificationPreferencesSeederService
    );
    await adminNotificationPreferencesSeeder.seed();

    console.info("🎉 Admin notification preferences update complete");
  } catch (error) {
    console.error("❌ Error updating admin notification preferences:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

bootstrap();
