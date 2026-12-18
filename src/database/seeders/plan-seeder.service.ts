import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Plan } from "../schemas/plan.schema";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";

@Injectable()
export class PlanSeederService {
  constructor(
    @InjectModel(Plan.name)
    private readonly planModel: Model<Plan>
  ) {}

  async seed() {
    console.info("🌱 Seeding plans...");

    const plans = [
      {
        name: "Customer Free Plan",
        description: "Free plan for customers with basic features",
        product_id: "plan_free_customer",
        price_id: "price_free_customer",
        recurring_interval: "month",
        unit_amount: 0,
        unit_amount_decimal: "0.00",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: 5,
        vendor_quote_submissions_count: 0,
        type: "customer",
        status: PlanStatusEnum.ACTIVE,
      },
      {
        name: "Vendor Free Plan",
        description: "Free plan for vendors with basic features",
        product_id: "plan_free_vendor",
        price_id: "price_free_vendor",
        recurring_interval: "month",
        unit_amount: 0,
        unit_amount_decimal: "0.00",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: 0,
        vendor_quote_submissions_count: 10,
        type: "vendor",
        status: PlanStatusEnum.ACTIVE,
      },
      {
        name: "Customer Premium Plan",
        description: "Premium plan for customers with advanced features",
        product_id: "plan_premium_customer",
        price_id: "price_premium_customer",
        recurring_interval: "month",
        unit_amount: 2999,
        unit_amount_decimal: "29.99",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: 50,
        vendor_quote_submissions_count: 0,
        type: "customer",
        status: PlanStatusEnum.ACTIVE,
      },
      {
        name: "Vendor Premium Plan",
        description: "Premium plan for vendors with advanced features",
        product_id: "plan_premium_vendor",
        price_id: "price_premium_vendor",
        recurring_interval: "month",
        unit_amount: 4999,
        unit_amount_decimal: "49.99",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: 0,
        vendor_quote_submissions_count: 100,
        type: "vendor",
        status: PlanStatusEnum.ACTIVE,
      },
    ];

    let created = 0;
    let skipped = 0;

    for (const plan of plans) {
      const existing = await this.planModel
        .findOne({ unit_amount: plan.unit_amount, type: plan.type })
        .exec();

      if (existing) {
        console.info(
          `⏭️  Skipping ${plan.name} (${plan.type}) - plan already exists`
        );
        skipped++;
        continue;
      }

      await this.planModel.create(plan);
      console.info(`✅ Created ${plan.name} (${plan.type})`);
      created++;
    }

    console.info(
      `✅ Plan seeding complete. Created: ${created}, Skipped: ${skipped}`
    );
  }
}
