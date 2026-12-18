#!/usr/bin/env node

/**
 * Script to check Stripe Customer Portal configuration
 * Usage: node scripts/check-stripe-portal.js
 */

require("dotenv").config();
const Stripe = require("stripe");

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

if (!stripeSecretKey) {
  console.error("❌ STRIPE_SECRET_KEY not found in environment variables");
  console.error("Please add it to your .env file");
  process.exit(1);
}

const stripe = new Stripe(stripeSecretKey);

async function checkPortalConfiguration() {
  console.log("🔍 Checking Stripe Customer Portal configuration...\n");

  try {
    // Check if we're in test mode
    const isTestMode = stripeSecretKey.startsWith("sk_test_");
    console.log(`📊 Mode: ${isTestMode ? "TEST" : "LIVE"}`);
    console.log(`🔑 Using key: ${stripeSecretKey.substring(0, 15)}...`);
    console.log("");

    // Try to list portal configurations
    console.log("📋 Fetching portal configurations...");
    const configurations = await stripe.billingPortal.configurations.list({
      limit: 10,
    });

    if (configurations.data.length === 0) {
      console.log("❌ No Customer Portal configurations found!");
      console.log("");
      console.log("⚠️  ACTION REQUIRED:");
      console.log(
        "   You need to activate the Customer Portal in Stripe Dashboard"
      );
      console.log("");
      console.log("📍 Steps to activate:");
      console.log(
        "   1. Go to: https://dashboard.stripe.com/test/settings/billing/portal"
      );
      console.log("   2. Make sure you're in Test Mode (toggle in top right)");
      console.log('   3. Click "Activate test link" button');
      console.log('   4. Click "Save changes"');
      console.log("");
      console.log("💡 This is a one-time setup that takes 2 minutes.");
      process.exit(1);
    }

    console.log(
      `✅ Found ${configurations.data.length} portal configuration(s)`
    );
    console.log("");

    // Display configuration details
    configurations.data.forEach((config, index) => {
      console.log(`📄 Configuration ${index + 1}:`);
      console.log(`   ID: ${config.id}`);
      console.log(`   Active: ${config.is_default ? "Yes (Default)" : "No"}`);
      console.log(
        `   Created: ${new Date(config.created * 1000).toLocaleString()}`
      );
      console.log("");
      console.log("   Features:");
      console.log(
        `   • Customer updates: ${config.features.customer_update.enabled ? "✅" : "❌"}`
      );
      console.log(
        `   • Invoice history: ${config.features.invoice_history.enabled ? "✅" : "❌"}`
      );
      console.log(
        `   • Payment method updates: ${config.features.payment_method_update.enabled ? "✅" : "❌"}`
      );
      console.log(
        `   • Subscription cancellation: ${config.features.subscription_cancel.enabled ? "✅" : "❌"}`
      );
      console.log(
        `   • Subscription updates: ${config.features.subscription_update.enabled ? "✅" : "❌"}`
      );
      console.log("");

      if (config.business_profile) {
        console.log("   Business Profile:");
        console.log(
          `   • Headline: ${config.business_profile.headline || "Not set"}`
        );
        console.log(
          `   • Privacy policy: ${config.business_profile.privacy_policy_url || "Not set"}`
        );
        console.log(
          `   • Terms of service: ${config.business_profile.terms_of_service_url || "Not set"}`
        );
        console.log("");
      }
    });

    console.log("✅ Customer Portal is properly configured!");
    console.log("");
    console.log("🎉 You can now use the Customer Portal in your application.");
  } catch (error) {
    console.error("❌ Error checking portal configuration:");
    console.error(`   ${error.message}`);
    console.log("");

    if (error.type === "StripeAuthenticationError") {
      console.log("⚠️  Authentication failed. Please check:");
      console.log("   1. STRIPE_SECRET_KEY is correct in .env file");
      console.log("   2. Key starts with sk_test_ for test mode");
      console.log("   3. Key is not expired or revoked");
    } else if (error.message.includes("No configuration")) {
      console.log("⚠️  Portal not activated. Please:");
      console.log(
        "   1. Go to: https://dashboard.stripe.com/test/settings/billing/portal"
      );
      console.log('   2. Click "Activate test link"');
      console.log('   3. Click "Save changes"');
    }

    process.exit(1);
  }
}

// Run the check
checkPortalConfiguration();
