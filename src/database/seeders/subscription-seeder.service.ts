import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../schemas/user.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../schemas/subscription.schema";
import { Plan, PlanDocument } from "../schemas/plan.schema";
import { RoleEnum, ROLE_IDS } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { StripeService } from "../../common/services/stripe.service";
import Stripe from "stripe";

@Injectable()
export class SubscriptionSeederService {
  private readonly logger = new Logger(SubscriptionSeederService.name);

  constructor(
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name)
    private planModel: Model<PlanDocument>,
    private stripeService: StripeService
  ) {}

  async seed(): Promise<void> {
    console.log("🌱 Starting subscription seeding...");

    try {
      // Get free plans (unit_amount: 0) for customers and vendors
      const freePlans = await this.planModel.find({ unit_amount: 0 }).exec();

      if (freePlans.length === 0) {
        console.log(
          "⚠️  No free plans found in database. Please run free plan seeder first."
        );
        return;
      }

      console.log(`📋 Found ${freePlans.length} free plan(s) in database`);
      freePlans.forEach((plan) => {
        console.log(
          `   - ${plan.name} (${plan.type}): Product ${plan.product_id}, Price ${plan.price_id}`
        );
      });

      // Get all active users (excluding deleted users)
      const activeUsers = await this.userModel
        .find({
          status: { $ne: UserStatusEnum.DELETED },
          role: { $in: [RoleEnum.USER, RoleEnum.VENDOR] },
        })
        .exec();

      console.log(
        `👥 Found ${activeUsers.length} active users (customers and vendors)`
      );

      let subscriptionsCreated = 0;
      let subscriptionsSkipped = 0;

      for (const user of activeUsers) {
        // Check if user already has a subscription
        const existingSubscription = await this.subscriptionModel
          .findOne({ user_id: user._id })
          .exec();

        if (existingSubscription) {
          console.log(
            `⏭️  Skipping user ${user.email} - already has subscription`
          );
          subscriptionsSkipped++;
          continue;
        }

        // Find the appropriate free plan based on user role
        const userType = user.role === RoleEnum.USER ? "customer" : "vendor";
        const freePlan = freePlans.find(
          (plan) => plan.type === userType && plan.unit_amount === 0
        );

        if (!freePlan) {
          console.log(
            `⚠️  No free plan found for ${userType}. Skipping user ${user.email}`
          );
          subscriptionsSkipped++;
          continue;
        }

        try {
          // Create or get Stripe customer
          let stripeCustomer = await this.stripeService.findCustomerByEmail(
            user.email
          );

          if (!stripeCustomer) {
            console.log(`   Creating Stripe customer for ${user.email}...`);
            stripeCustomer = await this.stripeService.createCustomer({
              email: user.email,
              name: user.email,
              metadata: {
                user_id: user._id.toString(),
                role: user.role,
              },
            });
            console.log(`   Created Stripe customer: ${stripeCustomer.id}`);
          } else {
            console.log(
              `   Found existing Stripe customer: ${stripeCustomer.id}`
            );
          }

          // Update user with Stripe customer ID if not already set
          if (user.stripe_customer_id !== stripeCustomer.id) {
            await this.userModel.updateOne(
              { _id: user._id },
              { $set: { stripe_customer_id: stripeCustomer.id } }
            );
            console.log(
              `   ✓ Updated user table with Stripe customer ID: ${stripeCustomer.id}`
            );
          }

          // Create Stripe subscription with the free plan
          console.log(
            `   Creating Stripe subscription for ${user.email} with ${freePlan.name}...`
          );
          const stripeSubscription =
            await this.stripeService.createSubscription({
              customer_id: stripeCustomer.id,
              price_id: freePlan.price_id,
            });

          // Save subscription to database
          const stripeSub = stripeSubscription as any; // Use any to access all Stripe subscription properties
          const subscriptionData = {
            sub_id: stripeSub.id,
            collection_method:
              stripeSub.collection_method || "charge_automatically",
            currency: stripeSub.currency,
            current_period_end: new Date(
              stripeSub.current_period_end * 1000
            ).toISOString(),
            current_period_start: new Date(
              stripeSub.current_period_start * 1000
            ).toISOString(),
            customer_id: stripeCustomer.id,
            price_id: freePlan.price_id,
            latest_invoice:
              typeof stripeSub.latest_invoice === "string"
                ? stripeSub.latest_invoice
                : stripeSub.latest_invoice?.id || null,
            status: stripeSub.status,
            start_date: new Date(stripeSub.start_date * 1000).toISOString(),
            user_id: user._id,
            type: userType,
            price: freePlan.unit_amount,
            cancel_at_period_end: stripeSub.cancel_at_period_end,
            subscription_item_id: stripeSub.items.data[0]?.id || null,
            scheduled_downgrade: null,
          };

          const subscription = new this.subscriptionModel(subscriptionData);
          await subscription.save();

          console.log(
            `✅ Created subscription for ${user.email} (${user.role}) with ${freePlan.name}`
          );
          console.log(`   Stripe Subscription ID: ${stripeSubscription.id}`);
          console.log(`   Stripe Customer ID: ${stripeCustomer.id}`);
          subscriptionsCreated++;
        } catch (error) {
          console.error(
            `❌ Error creating subscription for ${user.email}:`,
            error.message
          );
          subscriptionsSkipped++;
        }
      }

      console.log(`🎉 Subscription seeding completed!`);
      console.log(`📊 Summary:`);
      console.log(`   - Subscriptions created: ${subscriptionsCreated}`);
      console.log(`   - Subscriptions skipped: ${subscriptionsSkipped}`);
      console.log(`   - Total users processed: ${activeUsers.length}`);
    } catch (error) {
      console.error("❌ Error during subscription seeding:", error);
      throw error;
    }
  }

  async clear(): Promise<void> {
    console.log("🧹 Clearing subscription data...");

    try {
      const result = await this.subscriptionModel.deleteMany({}).exec();
      console.log(`✅ Cleared ${result.deletedCount} subscription records`);
    } catch (error) {
      console.error("❌ Error clearing subscription data:", error);
      throw error;
    }
  }
}
