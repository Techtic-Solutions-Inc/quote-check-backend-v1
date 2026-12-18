const { NestFactory } = require("@nestjs/core");
const { SeedModule } = require("../dist/database/seeders/seeder.module");
const {
  MultipleSubscriptionCleanupSeederService,
} = require("../dist/database/seeders/multiple-subscription-cleanup-seeder.service");

async function debugSubscriptions() {
  console.log("🔍 Debugging subscription and plan data...");

  try {
    // Create NestJS application context
    const app = await NestFactory.createApplicationContext(SeedModule);

    // Get the seeder service
    const seederService = app.get(MultipleSubscriptionCleanupSeederService);

    // Get statistics to see what's happening
    console.log("📊 Getting cleanup statistics...");
    const stats = await seederService.getCleanupStats();
    console.log("📈 Cleanup Statistics:");
    console.log(
      `   - Users with multiple subscriptions: ${stats.totalUsersWithMultipleSubs}`
    );
    console.log(
      `   - Total subscriptions to process: ${stats.totalSubscriptionsProcessed}`
    );
    console.log(
      `   - Total subscriptions to cancel: ${stats.totalSubscriptionsCanceled}`
    );

    // Close the application
    await app.close();
  } catch (error) {
    console.error("❌ Error debugging subscriptions:", error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the debug script
debugSubscriptions();
