import { NestFactory } from "@nestjs/core";
import { SubscriptionSeederService } from "./subscription-seeder.service";
import { SeedModule } from "./seeder.module";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(SeedModule);

  try {
    console.log("🚀 Starting subscription seeder...");

    const subscriptionSeeder = app.get(SubscriptionSeederService);
    await subscriptionSeeder.seed();

    console.info("🎉 Subscription seeder complete");
  } catch (error) {
    console.error("❌ Subscription seeding error:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

bootstrap();
