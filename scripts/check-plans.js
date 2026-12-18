const { NestFactory } = require("@nestjs/core");
const { SeedModule } = require("../dist/database/seeders/seeder.module");
const { Plan } = require("../dist/database/schemas/plan.schema");

async function checkPlans() {
  console.log("🔍 Checking plans collection...");

  try {
    // Create NestJS application context
    const app = await NestFactory.createApplicationContext(SeedModule);

    // Get the plan model
    const planModel = app.get("PlanModel");

    // Check all plans (not just active ones)
    const allPlans = await planModel.find({});
    console.log(`📊 Found ${allPlans.length} total plans in database`);

    if (allPlans.length > 0) {
      console.log("\n📋 All Plans:");
      allPlans.forEach((plan, index) => {
        console.log(`${index + 1}. Name: ${plan.name}`);
        console.log(`   Status: ${plan.status}`);
        console.log(`   Price ID: ${plan.price_id}`);
        console.log(`   Type: ${plan.type}`);
        console.log(`   Unit Amount: ${plan.unit_amount}`);
        console.log("   ---");
      });
    } else {
      console.log("❌ No plans found in database!");
      console.log("💡 You need to run: npm run seed");
    }

    // Check active plans specifically
    const activePlans = await planModel.find({ status: "active" });
    console.log(`\n✅ Found ${activePlans.length} active plans`);

    // Close the application
    await app.close();
  } catch (error) {
    console.error("❌ Error checking plans:", error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the check
checkPlans();
