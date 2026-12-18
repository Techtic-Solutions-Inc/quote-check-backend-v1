/**
 * Script to clear pending payment success emails from the queue
 * Run this to remove any queued emails that were added before the fix
 */

const Bull = require("bull");
const Redis = require("ioredis");

async function clearPaymentSuccessEmails() {
  console.log("🔄 Connecting to Redis...");

  // Connect to Redis
  const redis = new Redis({
    host: process.env.REDIS_HOST || "localhost",
    port: parseInt(process.env.REDIS_PORT) || 6379,
  });

  // Create queue instance
  const emailQueue = new Bull("email-queue", {
    redis: {
      host: process.env.REDIS_HOST || "localhost",
      port: parseInt(process.env.REDIS_PORT) || 6379,
    },
  });

  try {
    console.log("📊 Getting queue statistics...");

    // Get all jobs
    const jobs = await emailQueue.getJobs(["waiting", "delayed", "active"]);

    console.log(`📧 Total jobs in queue: ${jobs.length}`);

    let removedCount = 0;
    let skippedCount = 0;

    // Process each job
    for (const job of jobs) {
      const jobData = job.data;

      // Check if this is a payment-success email or payment-success-admin email
      if (
        jobData.type === "payment-success" ||
        jobData.type === "payment-success-admin"
      ) {
        console.log(`❌ Removing ${jobData.type} email job ${job.id}`);
        await job.remove();
        removedCount++;
      } else {
        console.log(`✓ Keeping ${jobData.type} email job ${job.id}`);
        skippedCount++;
      }
    }

    console.log("\n✅ Queue cleanup complete!");
    console.log(`   - Removed: ${removedCount} payment success emails`);
    console.log(`   - Kept: ${skippedCount} other emails`);
  } catch (error) {
    console.error("❌ Error clearing queue:", error);
  } finally {
    // Cleanup
    await emailQueue.close();
    await redis.quit();
    console.log("🔌 Disconnected from Redis");
  }
}

// Run the script
clearPaymentSuccessEmails()
  .then(() => {
    console.log("✨ Done!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("💥 Script failed:", error);
    process.exit(1);
  });
