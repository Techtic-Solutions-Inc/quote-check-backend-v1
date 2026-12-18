// Quick script to check for subscriptions with identical period dates
const { MongoClient } = require("mongodb");

const uri = process.env.MONGODB_URI || "mongodb://localhost:27017/quote-check";

async function checkBadSubscriptions() {
  const client = new MongoClient(uri);

  try {
    await client.connect();
    const db = client.db();
    const subscriptions = db.collection("subscriptions");

    // Find subscriptions where period_start equals period_end
    const badSubs = await subscriptions
      .find({
        $expr: { $eq: ["$current_period_start", "$current_period_end"] },
      })
      .toArray();

    console.log(
      `\nFound ${badSubs.length} subscriptions with IDENTICAL period dates:\n`
    );

    badSubs.forEach((sub) => {
      console.log(`Sub ID: ${sub.sub_id}`);
      console.log(`  User ID: ${sub.user_id}`);
      console.log(`  Price: ${sub.price}`);
      console.log(`  Period Start: ${sub.current_period_start}`);
      console.log(`  Period End: ${sub.current_period_end}`);
      console.log(`  Status: ${sub.status}`);
      console.log(
        `  Previous Plan: ${sub.scheduled_downgrade?.name || "None"}\n`
      );
    });
  } finally {
    await client.close();
  }
}

checkBadSubscriptions().catch(console.error);
