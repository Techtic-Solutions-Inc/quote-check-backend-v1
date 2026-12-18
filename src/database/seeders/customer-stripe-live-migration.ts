import { NestFactory } from "@nestjs/core";
import { SeedModule } from "./seeder.module";
import { CustomerStripeLiveMigrationService } from "./customer-stripe-live-migration.service";

/**
 * Migrate existing customers (role USER) from Stripe test/staging → Stripe live.
 *
 * Prerequisites:
 * 1. Set STRIPE_SECRET_KEY=sk_live_... (required; refuses sk_test_)
 * 2. Run free plan seeder first so Customer Free Plan exists in live:
 *      npm run seed:free-plans
 * 3. Optional: STRIPE_TEST_SECRET_KEY=sk_test_... if you also want to cancel
 *    old test-mode subscriptions after migration
 *
 * Usage (never auto-runs writes without --execute):
 *   npm run migrate:customers-stripe-live -- --email customer@example.com
 *   npm run migrate:customers-stripe-live -- --email customer@example.com --execute
 *   npm run migrate:customers-stripe-live -- --execute
 *   npm run migrate:customers-stripe-live -- --execute --cancel-test-subscriptions
 *
 * Safety:
 * - Does NOT cancel/modify unrelated live Stripe customers or subscriptions
 * - Reuses existing live customers by email when present
 * - Skips creating a new sub if the live customer already has an active one
 * - Free plan billing period starts at migration time
 * - On execute, deletes that customer's test subscription_history rows
 *
 * Dry-run (--execute omitted):
 * - Connects to live Stripe + DB and reports what WOULD happen
 * - Does not create customers/subscriptions, does not update DB,
 *   and does not delete subscription history
 */
function read_flag_value(args: string[], flag: string): string | undefined {
  const index = args.findIndex(
    (arg) => arg === flag || arg.startsWith(`${flag}=`)
  );
  if (index === -1) {
    return undefined;
  }
  const current = args[index];
  if (current.startsWith(`${flag}=`)) {
    return current.slice(flag.length + 1);
  }
  return args[index + 1];
}

async function bootstrap() {
  const args = process.argv.slice(2);
  const execute = args.includes("--execute");
  const cancel_test_subscriptions = args.includes(
    "--cancel-test-subscriptions"
  );
  const email = read_flag_value(args, "--email");

  if (!execute) {
    console.log(
      "ℹ️  DRY-RUN mode (default). Pass --execute to apply changes.\n"
    );
  } else {
    console.log(
      "⚠️  EXECUTE mode: will create live Stripe customers/subscriptions and update the database.\n"
    );
  }

  if (email) {
    console.log(`🎯 Targeting one customer: ${email}\n`);
  }

  const app = await NestFactory.createApplicationContext(SeedModule);

  try {
    const migration = app.get(CustomerStripeLiveMigrationService);
    await migration.migrate({
      execute,
      cancel_test_subscriptions,
      email,
    });

    console.info(
      execute
        ? "🎉 Customer Stripe live migration complete"
        : "🎉 Dry-run complete — re-run with --execute to apply"
    );
  } catch (error) {
    console.error(
      "❌ Customer Stripe live migration error:",
      error.message || error
    );
    process.exit(1);
  } finally {
    await app.close();
  }
}

bootstrap();
