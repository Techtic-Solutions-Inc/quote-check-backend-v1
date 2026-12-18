import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Plan, PlanDocument } from "../schemas/plan.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../schemas/subscription.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { StripeService } from "../../common/services/stripe.service";

@Injectable()
export class MultipleSubscriptionCleanupSeederService {
  private readonly logger = new Logger(
    MultipleSubscriptionCleanupSeederService.name
  );

  constructor(
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private stripeService: StripeService
  ) {}

  /**
   * Main seeder function to clean up users with multiple active subscriptions
   */
  async seed(): Promise<void> {
    this.logger.log("🚀 Starting multiple subscription cleanup seeder...");

    try {
      // Find all users with multiple active subscriptions
      const usersWithMultipleSubscriptions =
        await this.findUsersWithMultipleActiveSubscriptions();

      this.logger.log(
        `Found ${usersWithMultipleSubscriptions.length} users with multiple active subscriptions`
      );

      for (const user of usersWithMultipleSubscriptions) {
        await this.processUserSubscriptions(user);
      }

      this.logger.log(
        "✅ Multiple subscription cleanup seeder completed successfully"
      );
    } catch (error) {
      this.logger.error(
        "❌ Error in multiple subscription cleanup seeder:",
        error.message
      );
      throw error;
    }
  }

  /**
   * Find users who have multiple active subscriptions
   */
  private async findUsersWithMultipleActiveSubscriptions(): Promise<
    UserDocument[]
  > {
    this.logger.log("🔍 Finding users with multiple active subscriptions...");

    // Aggregate to find users with more than one active subscription
    const usersWithMultipleSubs = await this.subscriptionModel.aggregate([
      {
        $match: {
          status: "active",
          user_id: { $ne: null, $exists: true },
        },
      },
      {
        $group: {
          _id: "$user_id",
          subscription_count: { $sum: 1 },
          subscriptions: { $push: "$$ROOT" },
        },
      },
      {
        $match: {
          subscription_count: { $gt: 1 },
        },
      },
      {
        $project: {
          user_id: "$_id",
          subscription_count: 1,
          subscriptions: 1,
        },
      },
    ]);

    this.logger.log(
      `Found ${usersWithMultipleSubs.length} users with multiple active subscriptions`
    );

    // Get user details for each user with multiple subscriptions
    const userIds = usersWithMultipleSubs.map((item) => item.user_id);
    const users = await this.userModel.find({ _id: { $in: userIds } });

    return users;
  }

  /**
   * Process subscriptions for a specific user
   */
  private async processUserSubscriptions(user: UserDocument): Promise<void> {
    this.logger.log(
      `🔄 Processing subscriptions for user: ${user.email} (${user._id})`
    );

    // Get all active subscriptions for this user
    const activeSubscriptions = await this.subscriptionModel.find({
      user_id: user._id,
      status: "active",
    });

    this.logger.log(
      `User ${user.email} has ${activeSubscriptions.length} active subscriptions`
    );

    // Get all valid price_ids from plans collection
    const validPriceIds = await this.getValidPriceIds();

    // Categorize subscriptions
    const validSubscriptions = [];
    const invalidSubscriptions = [];

    for (const subscription of activeSubscriptions) {
      if (validPriceIds.includes(subscription.price_id)) {
        validSubscriptions.push(subscription);
      } else {
        invalidSubscriptions.push(subscription);
      }
    }

    this.logger.log(
      `User ${user.email}: ${validSubscriptions.length} valid, ${invalidSubscriptions.length} invalid subscriptions`
    );

    // Log the price_ids for debugging
    this.logger.log(
      `Valid price_ids in plans collection: ${validPriceIds.join(", ")}`
    );
    for (const subscription of activeSubscriptions) {
      this.logger.log(
        `Subscription ${subscription.sub_id} has price_id: ${subscription.price_id}`
      );
    }

    // Safety check: Don't cancel ALL subscriptions
    if (validSubscriptions.length === 0 && invalidSubscriptions.length > 0) {
      this.logger.warn(
        `⚠️ User ${user.email} has NO valid subscriptions! This might indicate a data issue.`
      );
      this.logger.warn(
        `All ${invalidSubscriptions.length} subscriptions have invalid price_ids.`
      );
      this.logger.warn(`Valid price_ids in plans: ${validPriceIds.join(", ")}`);
      this.logger.warn(
        `User's subscription price_ids: ${activeSubscriptions.map((s) => s.price_id).join(", ")}`
      );
      this.logger.warn(
        `Skipping this user to prevent data loss. Please check if price_ids match between subscriptions and plans.`
      );
      return; // Skip this user to prevent data loss
    }

    // Cancel invalid subscriptions (but only if we have valid ones to keep)
    if (validSubscriptions.length > 0) {
      for (const subscription of invalidSubscriptions) {
        await this.cancelSubscription(
          subscription,
          "Invalid price_id not found in plans collection"
        );
      }
    }

    // If multiple valid subscriptions, keep only one and cancel others
    if (validSubscriptions.length > 1) {
      // Keep the most recent subscription (by created_at)
      const sortedValidSubscriptions = validSubscriptions.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      const subscriptionToKeep = sortedValidSubscriptions[0];
      const subscriptionsToCancel = sortedValidSubscriptions.slice(1);

      this.logger.log(
        `📋 User ${user.email} has ${validSubscriptions.length} valid subscriptions`
      );
      this.logger.log(
        `✅ Keeping subscription ${subscriptionToKeep.sub_id} (most recent)`
      );
      this.logger.log(
        `❌ Will cancel ${subscriptionsToCancel.length} subscriptions: ${subscriptionsToCancel.map((s) => s.sub_id).join(", ")}`
      );

      for (const subscription of subscriptionsToCancel) {
        await this.cancelSubscription(
          subscription,
          `Multiple valid subscriptions found (${validSubscriptions.length} total), keeping only the most recent one`
        );
      }
    }
  }

  /**
   * Get all valid price_ids from the plans collection
   */
  private async getValidPriceIds(): Promise<string[]> {
    // Check for both "active" and "ACTIVE" status
    const plans = await this.planModel.find(
      { status: { $in: ["active", "ACTIVE"] } },
      { price_id: 1, name: 1 }
    );

    this.logger.log(`Found ${plans.length} active plans in database`);
    plans.forEach((plan) => {
      this.logger.log(
        `Plan: ${plan.name} - Price ID: ${plan.price_id} - Status: ${plan.status}`
      );
    });

    return plans.map((plan) => plan.price_id).filter((priceId) => priceId);
  }

  /**
   * Cancel a subscription in both Stripe and database
   */
  private async cancelSubscription(
    subscription: SubscriptionDocument,
    reason: string
  ): Promise<void> {
    this.logger.log(
      `❌ Canceling subscription ${subscription.sub_id} for user ${subscription.user_id}. Reason: ${reason}`
    );

    try {
      // Cancel subscription in Stripe first
      if (subscription.sub_id) {
        try {
          await this.stripeService.cancelSubscriptionImmediately(
            subscription.sub_id
          );
          this.logger.log(
            `✅ Successfully canceled subscription ${subscription.sub_id} in Stripe`
          );
        } catch (stripeError) {
          this.logger.error(
            `⚠️ Failed to cancel subscription ${subscription.sub_id} in Stripe:`,
            stripeError.message
          );
          // Continue with database cancellation even if Stripe fails
        }
      }

      // Update subscription status to canceled in database
      await this.subscriptionModel.updateOne(
        { _id: subscription._id },
        {
          $set: {
            status: "canceled",
            canceled_at: new Date().toISOString(),
            cancellation_reason: reason,
          },
        }
      );

      this.logger.log(
        `✅ Successfully canceled subscription ${subscription.sub_id} in database`
      );
    } catch (error) {
      this.logger.error(
        `❌ Failed to cancel subscription ${subscription.sub_id}:`,
        error.message
      );
      throw error;
    }
  }

  /**
   * Get statistics about the cleanup process
   */
  async getCleanupStats(): Promise<{
    totalUsersWithMultipleSubs: number;
    totalSubscriptionsProcessed: number;
    totalSubscriptionsCanceled: number;
  }> {
    const usersWithMultipleSubs =
      await this.findUsersWithMultipleActiveSubscriptions();

    let totalSubscriptionsProcessed = 0;
    let totalSubscriptionsCanceled = 0;

    for (const user of usersWithMultipleSubs) {
      const activeSubscriptions = await this.subscriptionModel.find({
        user_id: user._id,
        status: "active",
      });

      totalSubscriptionsProcessed += activeSubscriptions.length;

      // Get valid price_ids
      const validPriceIds = await this.getValidPriceIds();

      // Categorize subscriptions
      const validSubscriptions = activeSubscriptions.filter((sub) =>
        validPriceIds.includes(sub.price_id)
      );
      const invalidSubscriptions = activeSubscriptions.filter(
        (sub) => !validPriceIds.includes(sub.price_id)
      );

      // Count subscriptions to cancel
      let subscriptionsToCancel = 0;

      // Cancel all invalid subscriptions
      subscriptionsToCancel += invalidSubscriptions.length;

      // If multiple valid subscriptions, cancel all but one
      if (validSubscriptions.length > 1) {
        subscriptionsToCancel += validSubscriptions.length - 1; // Keep 1, cancel the rest
      }

      this.logger.log(
        `📊 User ${user.email}: ${activeSubscriptions.length} total, ${validSubscriptions.length} valid, ${invalidSubscriptions.length} invalid, will cancel ${subscriptionsToCancel}`
      );

      totalSubscriptionsCanceled += subscriptionsToCancel;
    }

    return {
      totalUsersWithMultipleSubs: usersWithMultipleSubs.length,
      totalSubscriptionsProcessed,
      totalSubscriptionsCanceled,
    };
  }
}
