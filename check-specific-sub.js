const { MongoClient } = require("mongodb");

const uri = process.env.MONGODB_URI || "mongodb://localhost:27017/quote-check";

async function checkSpecificSub() {
  const client = new MongoClient(uri);

  try {
    await client.connect();
    const db = client.db();
    const subscriptions = db.collection("subscriptions");

    // Check the specific subscription from the user's example
    const sub = await subscriptions.findOne({
      sub_id: "sub_1SGbDbHPUGxOInJMbZrzg4i3",
    });

    if (sub) {
      console.log("\n=== Subscription Details ===");
      console.log(`Sub ID: ${sub.sub_id}`);
      console.log(
        `Price: $${sub.price / 100} (${sub.price === 0 ? "FREE" : "PAID"})`
      );
      console.log(`Status: ${sub.status}`);
      console.log(`Type: ${sub.type}`);
      console.log(`\nPeriod Dates:`);
      console.log(`  Start: ${sub.current_period_start}`);
      console.log(`  End:   ${sub.current_period_end}`);
      console.log(
        `\nAre they SAME? ${sub.current_period_start === sub.current_period_end ? "❌ YES (BUG!)" : "✅ NO (CORRECT)"}`
      );

      if (sub.current_period_start === sub.current_period_end) {
        console.log("\n🔴 THIS SUBSCRIPTION STILL HAS IDENTICAL DATES!");
      } else {
        // Calculate difference
        const start = new Date(sub.current_period_start);
        const end = new Date(sub.current_period_end);
        const diffDays = Math.round((end - start) / (1000 * 60 * 60 * 24));
        console.log(
          `\n✅ Dates are different! Period length: ${diffDays} days`
        );
      }

      if (sub.scheduled_downgrade) {
        console.log(
          `\nPrevious Plan: ${sub.scheduled_downgrade.name} (${sub.scheduled_downgrade.price_id})`
        );
      }

      console.log(`\nLast Updated: ${sub.updated_at}`);
    } else {
      console.log("\n❌ Subscription not found!");
    }
  } finally {
    await client.close();
  }
}

checkSpecificSub().catch(console.error);
