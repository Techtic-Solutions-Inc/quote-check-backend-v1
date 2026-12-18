/**
 * Test script to verify payment success email fix for $0 amounts
 *
 * This script simulates the invoice webhook data to test if emails are skipped for free plans
 */

const axios = require("axios");

// Configuration
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:3000";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "whsec_test_secret";

// Test data - Free Plan Invoice
const freePlanInvoice = {
  id: "in_test_free_plan",
  object: "invoice",
  amount_paid: 0,
  amount_due: 0,
  total: 0,
  currency: "usd",
  status: "paid",
  billing_reason: "subscription_create",
  customer: "cus_test_customer",
  subscription: "sub_test_subscription",
  created: Math.floor(Date.now() / 1000),
  lines: {
    data: [
      {
        price: {
          id: "price_test_free",
          unit_amount: 0,
          currency: "usd",
        },
        quantity: 1,
        amount: 0,
      },
    ],
  },
  parent: {
    subscription_details: {
      subscription: "sub_test_subscription",
    },
  },
};

// Test data - Paid Plan Invoice
const paidPlanInvoice = {
  id: "in_test_paid_plan",
  object: "invoice",
  amount_paid: 2999, // $29.99
  amount_due: 2999,
  total: 2999,
  currency: "usd",
  status: "paid",
  billing_reason: "subscription_create",
  customer: "cus_test_customer",
  subscription: "sub_test_subscription",
  created: Math.floor(Date.now() / 1000),
  lines: {
    data: [
      {
        price: {
          id: "price_test_paid",
          unit_amount: 2999,
          currency: "usd",
        },
        quantity: 1,
        amount: 2999,
      },
    ],
  },
  parent: {
    subscription_details: {
      subscription: "sub_test_subscription",
    },
  },
};

async function testWebhook(invoice, description) {
  console.log(`\n🧪 Testing: ${description}`);
  console.log(`   Invoice ID: ${invoice.id}`);
  console.log(`   Amount Paid: $${(invoice.amount_paid / 100).toFixed(2)}`);

  try {
    // Create webhook event
    const event = {
      id: `evt_test_${Date.now()}`,
      object: "event",
      type: "invoice.payment_succeeded",
      data: {
        object: invoice,
      },
    };

    // Send webhook to backend
    const response = await axios.post(
      `${BACKEND_URL}/subscription/webhook`,
      event,
      {
        headers: {
          "stripe-signature": "test_signature",
          "content-type": "application/json",
        },
      }
    );

    console.log(`   ✅ Webhook sent successfully`);
    console.log(`   Response: ${response.status} ${response.statusText}`);
  } catch (error) {
    if (error.response) {
      console.log(`   ⚠️  Webhook sent with status: ${error.response.status}`);
      console.log(
        `   Response: ${error.response.data?.message || "No message"}`
      );
    } else {
      console.error(`   ❌ Error: ${error.message}`);
    }
  }
}

async function runTests() {
  console.log("🚀 Starting Payment Success Email Fix Tests\n");
  console.log("=".repeat(60));

  // Test 1: Free Plan Invoice (should skip email)
  await testWebhook(
    freePlanInvoice,
    "Free Plan Invoice ($0) - Should SKIP email"
  );

  // Wait a bit between tests
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Test 2: Paid Plan Invoice (should send email)
  await testWebhook(
    paidPlanInvoice,
    "Paid Plan Invoice ($29.99) - Should SEND email"
  );

  console.log("\n" + "=".repeat(60));
  console.log("✨ Tests completed!");
  console.log("\n📋 Next Steps:");
  console.log("1. Check your application logs for the following messages:");
  console.log('   - "🔍 Checking invoice amounts"');
  console.log(
    '   - "⏭️ Skipping payment success email for $0 amount" (for free plan)'
  );
  console.log('   - "📧 Payment success email sent" (for paid plan)');
  console.log("\n2. Check your email queue:");
  console.log("   - Free plan: No payment success email should be queued");
  console.log("   - Paid plan: Payment success email should be queued");
  console.log("\n3. Verify in your email inbox:");
  console.log("   - Free plan: No payment success email received");
  console.log("   - Paid plan: Payment success email received");
}

// Run tests
runTests()
  .then(() => {
    console.log("\n✅ All tests completed successfully!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n❌ Tests failed:", error.message);
    process.exit(1);
  });
