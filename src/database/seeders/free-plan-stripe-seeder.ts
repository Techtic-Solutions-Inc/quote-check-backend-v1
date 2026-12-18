import { NestFactory } from "@nestjs/core";
import { SeedModule } from "./seeder.module";
import { FreePlanStripeSeederService } from "./free-plan-stripe-seeder.service";

/**
 * Seeds Customer Free Plan + Vendor Free Plan in the Stripe account pointed to
 * by STRIPE_SECRET_KEY, and upserts matching plan rows in MongoDB.
 *
 * For production / live:
 *   STRIPE_SECRET_KEY=sk_live_... npm run seed:free-plans
 *
 * Safe to re-run (idempotent). Validates existing DB Stripe IDs against the
 * current Stripe account so test→live switches re-sync correctly.
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(SeedModule);

  try {
    console.log("🚀 Starting Free Plan Stripe Seeder...");
    console.log(
      "   Creates/updates: Customer Free Plan + Vendor Free Plan ($0/month)"
    );

    const key = process.env.STRIPE_SECRET_KEY || "";
    if (key.startsWith("sk_live_")) {
      console.log("   Stripe mode: LIVE");
    } else if (key.startsWith("sk_test_")) {
      console.log("   Stripe mode: TEST");
    } else {
      console.warn("   Stripe mode: UNKNOWN (check STRIPE_SECRET_KEY)");
    }

    const free_plan_stripe_seeder = app.get(FreePlanStripeSeederService);
    await free_plan_stripe_seeder.seed();

    console.info("🎉 Free Plan Stripe Seeder complete");
  } catch (error) {
    console.error("❌ Free plan Stripe seeding error:", error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

bootstrap();
