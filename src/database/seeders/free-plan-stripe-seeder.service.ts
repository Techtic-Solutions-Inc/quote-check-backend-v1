import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Plan, PlanDocument } from "../schemas/plan.schema";
import { StripeService } from "../../common/services/stripe.service";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";
import Stripe from "stripe";

@Injectable()
export class FreePlanStripeSeederService {
  private readonly logger = new Logger(FreePlanStripeSeederService.name);

  constructor(
    @InjectModel(Plan.name)
    private readonly planModel: Model<PlanDocument>,
    private readonly stripeService: StripeService,
  ) {}

  async seed(): Promise<void> {
    this.logger.log("🌱 Starting free plan Stripe seeding...");

    try {
      // Define free plan configurations
      // Note: type = user role ("customer" or "vendor")
      //       Free vs paid is determined by unit_amount (0 = free)
      // IMPORTANT: Names must be unique per type to create separate Stripe products/prices
      const freePlanConfigs = [
        {
          name: "Customer Free Plan",
          description: "Free plan for customers with basic features",
          product_id_prefix: "plan_free_customer",
          price_id_prefix: "price_free_customer",
          type: "customer", // User role this plan is for
          quote_uploads_count: 3,
          unit_amount: 0,
        },
        {
          name: "Vendor Free Plan",
          description: "Free plan for vendors with basic features",
          product_id_prefix: "plan_free_vendor",
          price_id_prefix: "price_free_vendor",
          type: "vendor", // User role this plan is for
          vendor_quote_submissions_count: 5,
          unit_amount: 0,
        },
      ];

      let plans_created = 0;
      let plans_updated = 0;
      let plans_skipped = 0;

      for (const config of freePlanConfigs) {
        const result = await this.create_or_update_free_plan(config);
        if (result === "created") plans_created++;
        else if (result === "updated") plans_updated++;
        else if (result === "skipped") plans_skipped++;
      }

      await this.assert_customer_and_vendor_have_distinct_stripe_ids();

      this.logger.log("-------------------------------------------");
      this.logger.log("✅ Free plan Stripe seeding completed successfully!");
      this.logger.log("📊 Summary:");
      this.logger.log(`   - Plans created: ${plans_created}`);
      this.logger.log(`   - Plans updated: ${plans_updated}`);
      this.logger.log(`   - Plans skipped: ${plans_skipped}`);
    } catch (error) {
      this.logger.error("❌ Error during free plan Stripe seeding:", error);
      throw error;
    }
  }

  /**
   * Guarantees Customer Free Plan and Vendor Free Plan never share the same
   * Stripe product_id or price_id in the database.
   */
  private async assert_customer_and_vendor_have_distinct_stripe_ids(): Promise<void> {
    const customer_plan = await this.planModel
      .findOne({ type: "customer", unit_amount: 0 })
      .exec();
    const vendor_plan = await this.planModel
      .findOne({ type: "vendor", unit_amount: 0 })
      .exec();

    if (!customer_plan?.price_id || !vendor_plan?.price_id) {
      throw new Error(
        "Free plan seeder finished but customer and/or vendor free plan is missing price_id in DB",
      );
    }

    if (customer_plan.price_id === vendor_plan.price_id) {
      throw new Error(
        `Customer and Vendor free plans incorrectly share the same Stripe price_id (${customer_plan.price_id}). ` +
          "They must have different price IDs.",
      );
    }

    if (
      customer_plan.product_id &&
      vendor_plan.product_id &&
      customer_plan.product_id === vendor_plan.product_id
    ) {
      throw new Error(
        `Customer and Vendor free plans incorrectly share the same Stripe product_id (${customer_plan.product_id}). ` +
          "They must have different product IDs.",
      );
    }

    this.logger.log("-------------------------------------------");
    this.logger.log("✓ Verified free plans have distinct Stripe IDs:");
    this.logger.log(
      `   Customer Free Plan → product=${customer_plan.product_id}, price=${customer_plan.price_id}`,
    );
    this.logger.log(
      `   Vendor Free Plan   → product=${vendor_plan.product_id}, price=${vendor_plan.price_id}`,
    );
  }

  private async create_or_update_free_plan(config: {
    name: string;
    description: string;
    product_id_prefix: string;
    price_id_prefix: string;
    type: string;
    unit_amount: number;
    quote_uploads_count?: number;
    vendor_quote_submissions_count?: number;
  }): Promise<"created" | "updated" | "skipped"> {
    try {
      this.logger.log("-------------------------------------------");
      this.logger.log(`🔄 Processing: ${config.name} (${config.type})`);

      const stripe = this.stripeService.getStripe();

      // Check if product already exists in database (query by unit_amount and type)
      this.logger.log(
        `📂 Checking database for existing plan: ${config.name} (${config.type})`,
      );
      const existing_plan = await this.planModel
        .findOne({
          unit_amount: config.unit_amount,
          type: config.type,
        })
        .exec();

      let needs_separate_stripe_resources = false;

      if (existing_plan) {
        this.logger.log(
          `✓ Found existing plan in database with ID: ${existing_plan._id}`,
        );

        if (existing_plan.product_id && existing_plan.price_id) {
          const shared_price_plan = await this.planModel
            .findOne({
              price_id: existing_plan.price_id,
              type: { $ne: config.type },
            })
            .exec();

          if (shared_price_plan) {
            needs_separate_stripe_resources = true;
            this.logger.warn(
              `⚠️ price_id ${existing_plan.price_id} is shared with ${shared_price_plan.type} plan - re-syncing separate Stripe resources for ${config.type}`,
            );
          } else {
            // Verify IDs exist in the *current* Stripe account (test vs live).
            // Skipping without this check leaves test product/price IDs after switching to sk_live_.
            const ids_valid_in_current_account =
              await this.stripe_ids_exist_in_current_account(
                existing_plan.product_id,
                existing_plan.price_id,
              );

            if (ids_valid_in_current_account) {
              this.logger.log(
                `✅ Plan already exists in database with product_id and price_id valid in current Stripe account - skipping: ${config.name} (${config.type})`,
              );
              return "skipped";
            }

            this.logger.warn(
              `⚠️ Plan has Stripe IDs that are missing/invalid in the current Stripe account ` +
                `(product=${existing_plan.product_id}, price=${existing_plan.price_id}). ` +
                `Re-syncing against current STRIPE_SECRET_KEY (likely test→live switch).`,
            );
          }
        } else {
          this.logger.log(
            `ℹ Existing plan is missing Stripe IDs - will sync with Stripe`,
          );
        }
      } else {
        this.logger.log(`ℹ No existing plan found in database`);
      }

      let product: Stripe.Product;
      let price: Stripe.Price;

      this.logger.log(
        `🔎 Searching Stripe for existing products matching "${config.name}"`,
      );

      // List all active products and find matching ones
      const all_products = await stripe.products.list({
        active: true,
        limit: 100,
      });
      this.logger.log(
        `📋 Found ${all_products.data.length} active products in Stripe`,
      );

      // Find product by type metadata first, then by unique plan name
      const matching_product = needs_separate_stripe_resources
        ? undefined
        : (all_products.data.find(
            (p) =>
              p.metadata?.type === config.type &&
              p.metadata?.plan_type === "free",
          ) ?? all_products.data.find((p) => p.name === config.name));

      if (matching_product) {
        product = matching_product;
        this.logger.log(
          `✓ Found existing product in Stripe by name: ${product.id}`,
        );
      } else {
        this.logger.log(`➕ Creating new product in Stripe...`);
        // Create product in Stripe
        product = await this.stripeService.createProduct({
          name: config.name,
          description: config.description,
          metadata: {
            type: config.type,
            plan_type: "free",
          },
        });
        this.logger.log(`✓ Created new product in Stripe: ${product.id}`);
      }

      // Search for existing $0 prices for this product
      this.logger.log(
        `🔎 Searching for existing $0 prices for product: ${product.id}`,
      );
      const existing_prices = await stripe.prices.list({
        product: product.id,
        active: true,
      });
      this.logger.log(
        `📋 Found ${existing_prices.data.length} active price(s) for this product`,
      );

      // Find a free ($0) price for this plan type
      let free_price = needs_separate_stripe_resources
        ? undefined
        : existing_prices.data.find(
            (p) =>
              p.unit_amount === 0 &&
              p.recurring?.interval === "month" &&
              p.metadata?.type === config.type,
          );

      if (free_price) {
        const conflicting_plan = await this.planModel
          .findOne({
            price_id: free_price.id,
            type: { $ne: config.type },
          })
          .exec();

        if (conflicting_plan) {
          this.logger.warn(
            `⚠️ Stripe price ${free_price.id} is already used by ${conflicting_plan.type} plan - creating a new price`,
          );
          free_price = undefined;
        }
      }

      if (free_price) {
        price = free_price;
        this.logger.log(
          `✓ Found existing free price ($0.00/month): ${price.id}`,
        );
      } else {
        this.logger.log(`➕ Creating new $0 price in Stripe...`);
        // Create price in Stripe (free plan = $0)
        price = await this.stripeService.createPrice({
          product: product.id,
          unit_amount: 0, // Free plan
          currency: "usd",
          recurring: {
            interval: "month",
          },
          metadata: {
            type: config.type,
            plan_type: "free",
          },
        });
        this.logger.log(
          `✓ Created new price in Stripe: ${price.id} ($0.00/month)`,
        );
      }

      // Update or create plan in database
      this.logger.log(`💾 Preparing to save plan to database...`);
      const plan_data = {
        name: config.name,
        description: config.description,
        product_id: product.id,
        price_id: price.id,
        recurring_interval: "month",
        unit_amount: 0, // Free plan
        unit_amount_decimal: "0.00",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: config.quote_uploads_count || 0,
        vendor_quote_submissions_count:
          config.vendor_quote_submissions_count || 0,
        bullet_points: [],
        type: config.type, // "customer" or "vendor" - matches subscription service
        status: PlanStatusEnum.ACTIVE, // Use enum value (ACTIVE not "active")
      };

      this.logger.log(`📝 Plan data prepared:`);
      this.logger.log(`   - Name: ${plan_data.name}`);
      this.logger.log(`   - Type: ${plan_data.type}`);
      this.logger.log(`   - Amount: $${plan_data.unit_amount_decimal}/month`);
      this.logger.log(`   - Quote uploads: ${plan_data.quote_uploads_count}`);
      if (config.type === "vendor") {
        this.logger.log(
          `   - Quote submissions: ${plan_data.vendor_quote_submissions_count}`,
        );
      }

      const existing_db_plan = await this.planModel.findOne({
        unit_amount: config.unit_amount,
        type: config.type,
      });

      let result: "created" | "updated";

      if (existing_db_plan) {
        if (existing_db_plan.product_id && existing_db_plan.price_id) {
          const shared_price_plan = await this.planModel
            .findOne({
              price_id: existing_db_plan.price_id,
              type: { $ne: config.type },
            })
            .exec();

          if (shared_price_plan) {
            this.logger.warn(
              `⚠️ price_id ${existing_db_plan.price_id} is shared with ${shared_price_plan.type} plan - updating ${config.type} with separate Stripe resources`,
            );
          }
        }

        const old_product_id = existing_db_plan.product_id;
        const old_price_id = existing_db_plan.price_id;
        const stripe_ids_changed =
          old_product_id !== product.id || old_price_id !== price.id;

        if (stripe_ids_changed && old_price_id) {
          const historical_entry = {
            name: existing_db_plan.name,
            description: existing_db_plan.description,
            product_id: existing_db_plan.product_id,
            price_id: existing_db_plan.price_id,
            recurring_interval: existing_db_plan.recurring_interval,
            unit_amount: existing_db_plan.unit_amount,
            unit_amount_decimal: existing_db_plan.unit_amount_decimal,
            billing_scheme: existing_db_plan.billing_scheme,
            currency: existing_db_plan.currency,
            quote_uploads_count: existing_db_plan.quote_uploads_count,
            vendor_quote_submissions_count:
              existing_db_plan.vendor_quote_submissions_count,
            type: existing_db_plan.type,
            bullet_points: existing_db_plan.bullet_points || [],
            status: PlanStatusEnum.INACTIVE,
            saved_at: new Date(),
            reason: "free_plan_seeder_replaced_stripe_ids",
          };

          this.logger.log(
            `🔄 Updating existing plan in database (ID: ${existing_db_plan._id})...`,
          );
          await this.planModel.updateOne(
            { unit_amount: config.unit_amount, type: config.type },
            {
              $set: plan_data,
              $push: {
                historical_details: {
                  $each: [historical_entry],
                  $slice: -5,
                },
              },
            },
          );

          // Only archive if IDs still resolve in the *current* Stripe account.
          // Never attempt to archive test-mode IDs while using a live key (and vice versa).
          const old_ids_in_current_account =
            await this.stripe_ids_exist_in_current_account(
              old_product_id,
              old_price_id,
            );
          if (old_ids_in_current_account) {
            await this.archive_unused_stripe_resources(
              old_product_id,
              old_price_id,
            );
          } else {
            this.logger.log(
              `ℹ️ Skipping archive of old Stripe IDs (not present in current Stripe account): ` +
                `product=${old_product_id}, price=${old_price_id}`,
            );
          }
        } else {
          this.logger.log(
            `🔄 Updating existing plan in database (ID: ${existing_db_plan._id})...`,
          );
          await this.planModel.updateOne(
            { unit_amount: config.unit_amount, type: config.type },
            { $set: plan_data },
          );
        }

        this.logger.log(`✅ Successfully updated plan in database`);
        this.logger.log(`   Product ID: ${product.id}`);
        this.logger.log(`   Price ID: ${price.id}`);
        result = "updated";
      } else {
        this.logger.log(`➕ Creating new plan in database...`);
        try {
          const plan = new this.planModel(plan_data);
          const saved_plan = await plan.save();
          this.logger.log(`✅ Successfully created plan in database`);
          this.logger.log(`   Plan ID: ${saved_plan._id}`);
          this.logger.log(`   Product ID: ${product.id}`);
          this.logger.log(`   Price ID: ${price.id}`);
          result = "created";
        } catch (save_error) {
          if (save_error.code === 11000) {
            this.logger.warn(
              `⚠️ Duplicate plan detected, updating instead of creating...`,
            );
            await this.planModel.updateOne(
              { unit_amount: config.unit_amount, type: config.type },
              { $set: plan_data },
            );
            this.logger.log(`✅ Successfully updated plan in database`);
            this.logger.log(`   Product ID: ${product.id}`);
            this.logger.log(`   Price ID: ${price.id}`);
            result = "updated";
          } else {
            throw save_error;
          }
        }
      }

      return result;
    } catch (error) {
      this.logger.error(
        `❌ Error creating/updating free plan for ${config.name}`,
      );
      this.logger.error(`Error details: ${error.message}`);
      if (error.stack) {
        this.logger.error(`Stack trace: ${error.stack}`);
      }
      throw error;
    }
  }

  /**
   * Returns true when both product and price IDs resolve in the Stripe account
   * currently configured via STRIPE_SECRET_KEY.
   */
  private async stripe_ids_exist_in_current_account(
    product_id?: string,
    price_id?: string,
  ): Promise<boolean> {
    if (!product_id || !price_id) {
      return false;
    }

    try {
      const stripe = this.stripeService.getStripe();
      const product = await stripe.products.retrieve(product_id);
      const price = await stripe.prices.retrieve(price_id);

      if (!product || (product as unknown as { deleted?: boolean }).deleted) {
        return false;
      }

      const price_product_id =
        typeof price.product === "string" ? price.product : price.product?.id;

      if (price_product_id && price_product_id !== product_id) {
        this.logger.warn(
          `⚠️ Price ${price_id} belongs to product ${price_product_id}, expected ${product_id}`,
        );
        return false;
      }

      return true;
    } catch (error) {
      this.logger.warn(
        `⚠️ Could not verify Stripe IDs in current account ` +
          `(product=${product_id}, price=${price_id}): ${error.message}`,
      );
      return false;
    }
  }

  /**
   * Archive old Stripe price/product only when no plan in the database still references them.
   */
  private async archive_unused_stripe_resources(
    product_id?: string,
    price_id?: string,
  ): Promise<void> {
    if (price_id) {
      const plan_using_price = await this.planModel
        .findOne({ price_id })
        .exec();

      if (!plan_using_price) {
        try {
          await this.stripeService.archivePrice(price_id);
          this.logger.log(`🗄️ Archived unused Stripe price: ${price_id}`);
        } catch (error) {
          this.logger.warn(
            `⚠️ Could not archive Stripe price ${price_id}: ${error.message}`,
          );
        }
      } else {
        this.logger.log(
          `ℹ️ Stripe price ${price_id} still in use by ${plan_using_price.type} plan - not archiving`,
        );
      }
    }

    if (product_id) {
      const plan_using_product = await this.planModel
        .findOne({ product_id })
        .exec();

      if (!plan_using_product) {
        try {
          await this.stripeService.archiveProduct(product_id);
          this.logger.log(`🗄️ Archived unused Stripe product: ${product_id}`);
        } catch (error) {
          this.logger.warn(
            `⚠️ Could not archive Stripe product ${product_id}: ${error.message}`,
          );
        }
      } else {
        this.logger.log(
          `ℹ️ Stripe product ${product_id} still in use by ${plan_using_product.type} plan - not archiving`,
        );
      }
    }
  }
}
