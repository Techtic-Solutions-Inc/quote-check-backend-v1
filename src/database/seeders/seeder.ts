import { NestFactory } from "@nestjs/core";
import { RoleSeederService } from "./role-seeder.service";
import { AdminSeederService } from "./admin-seeder.service";
import { PlanSeederService } from "./plan-seeder.service";
import { SubscriptionSeederService } from "./subscription-seeder.service";
import { CmsPagesSeederService } from "./cms-pages-seeder.service";
import { FaqSeederService } from "./faq-seeder.service";
import { DisclaimerSeederService } from "./disclaimer-seeder.service";
import { AdminNotificationPreferencesSeederService } from "./admin-notification-preferences-seeder.service";
import { WebsiteConfigSeeder } from "./website-config.seeder";
import { SeedModule } from "./seeder.module";
import { FreePlanStripeSeederService } from "./free-plan-stripe-seeder.service";
import { FairnessScaleSeederService } from "./fairness-scale-seeder.service";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(SeedModule);

  try {
    // Seed roles first
    const roleSeeder = app.get(RoleSeederService);
    await roleSeeder.seed();

    // Seed free plans in Stripe (runs before subscriptions need them)
    const free_plan_stripe_seeder = app.get(FreePlanStripeSeederService);
    await free_plan_stripe_seeder.seed();

    // Then seed admin user
    const adminSeeder = app.get(AdminSeederService);
    await adminSeeder.seed();

    // Seed admin notification preferences for existing admins
    const adminNotificationPreferencesSeeder = app.get(
      AdminNotificationPreferencesSeederService,
    );
    await adminNotificationPreferencesSeeder.seed();

    // Finally seed subscriptions for existing users
    const subscriptionSeeder = app.get(SubscriptionSeederService);
    await subscriptionSeeder.seed();

    // Seed CMS pages
    const cmsPagesSeeder = app.get(CmsPagesSeederService);
    await cmsPagesSeeder.seed();

    // Seed FAQs
    const faqSeeder = app.get(FaqSeederService);
    await faqSeeder.seed();

    // Seed disclaimers
    const disclaimerSeeder = app.get(DisclaimerSeederService);
    await disclaimerSeeder.seed();

    // Seed website configuration
    const websiteConfigSeeder = app.get(WebsiteConfigSeeder);
    await websiteConfigSeeder.seed();

    // Seed fairness scales
    const fairnessScaleSeeder = app.get(FairnessScaleSeederService);
    await fairnessScaleSeeder.seed();

    console.info("🎉 Seeder complete");
  } catch (error) {
    console.error("❌ Seeding error:", error);
  } finally {
    await app.close();
  }
}

bootstrap();
