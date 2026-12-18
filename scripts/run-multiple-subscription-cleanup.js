const { NestFactory } = require("@nestjs/core");
const { SeedModule } = require("../dist/database/seeders/seeder.module");
const {
  MultipleSubscriptionCleanupSeederService,
} = require("../dist/database/seeders/multiple-subscription-cleanup-seeder.service");

async function runMultipleSubscriptionCleanup() {
  console.log("🚀 Starting Multiple Subscription Cleanup Seeder...");

  try {
    // Create NestJS application context
    const app = await NestFactory.createApplicationContext(SeedModule);

    // Get the seeder service
    const seederService = app.get(MultipleSubscriptionCleanupSeederService);

    // Get statistics before running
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

    if (stats.totalUsersWithMultipleSubs === 0) {
      console.log(
        "✅ No users with multiple subscriptions found. Nothing to clean up."
      );
      await app.close();
      return;
    }

    // Ask for confirmation
    const readline = require("readline");
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const answer = await new Promise((resolve) => {
      rl.question(
        `\n⚠️  This will cancel ${stats.totalSubscriptionsCanceled} subscriptions. Continue? (y/N): `,
        resolve
      );
    });

    rl.close();

    if (answer.toLowerCase() !== "y" && answer.toLowerCase() !== "yes") {
      console.log("❌ Operation cancelled by user.");
      await app.close();
      return;
    }

    // Run the seeder
    console.log("\n🔄 Running multiple subscription cleanup...");
    await seederService.seed();

    console.log("✅ Multiple subscription cleanup completed successfully!");

    // Close the application
    await app.close();
  } catch (error) {
    console.error(
      "❌ Error running multiple subscription cleanup:",
      error.message
    );
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the seeder
runMultipleSubscriptionCleanup();
