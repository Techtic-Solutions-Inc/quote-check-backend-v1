import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import Stripe from "stripe";
import {
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";
import { StripeService } from "./stripe.service";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";
import { SubscriptionHistoryService } from "../../modules/admin/services/subscription-history.service";
import { SubscriptionEventType } from "../../database/schemas/subscription-history.schema";

@Injectable()
export class SubscriptionService {
  constructor(
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name)
    private planModel: Model<PlanDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    private stripeService: StripeService,
    private subscriptionHistoryService: SubscriptionHistoryService
  ) {}

  /**
   * Create a temporary subscription for new users/vendors
   * @param userId - User ID
   * @param userType - Type of user (customer/vendor)
   * @returns Created subscription
   */
  async createTemporarySubscription(
    userId: string,
    userType: "customer" | "vendor"
  ): Promise<Subscription> {
    // Get the free plan from database
    const planType = "free";
    const freePlan = await this.planModel
      .findOne({
        type: planType,
        product_id:
          userType === "customer" ? "plan_free_customer" : "plan_free_vendor",
      })
      .exec();

    if (!freePlan) {
      throw new Error(`Free plan for ${planType} not found in database`);
    }

    const currentDate = new Date();
    const nextMonth = new Date(currentDate);
    nextMonth.setMonth(nextMonth.getMonth() + 1);

    const subscriptionData = {
      sub_id: `temp_${userType}_${Date.now()}`,
      collection_method: "charge_automatically",
      currency: freePlan.currency,
      current_period_end: nextMonth.toISOString(),
      current_period_start: currentDate.toISOString(),
      customer_id: `temp_customer_${Date.now()}`,
      price_id: freePlan.price_id,
      latest_invoice: `temp_invoice_${Date.now()}`,
      status: "active",
      start_date: currentDate.toISOString(),
      user_id: new Types.ObjectId(userId),
      type: userType === "customer" ? "customer_trial" : "vendor_trial",
      price: freePlan.unit_amount,
      cancel_at_period_end: false,
      subscription_item_id: `temp_item_${Date.now()}`,
      scheduled_downgrade: null,
    };

    const subscription = new this.subscriptionModel(subscriptionData);
    const savedSubscription = await subscription.save();

    // Log subscription creation in history
    try {
      await this.subscriptionHistoryService.logSubscriptionEvent({
        user_id: userId,
        subscription_id: savedSubscription.sub_id,
        event_type: SubscriptionEventType.CREATED,
        description: `Temporary ${userType} subscription created during registration`,
        new_data: {
          status: savedSubscription.status,
          type: savedSubscription.type,
          price: savedSubscription.price,
          currency: savedSubscription.currency,
          current_period_start: savedSubscription.current_period_start,
          current_period_end: savedSubscription.current_period_end,
          cancel_at_period_end: savedSubscription.cancel_at_period_end,
        },
        reason: "User registration",
        metadata: {
          user_type: userType,
          plan_type: "temporary",
          created_during: "registration",
        },
      });
    } catch (error) {
      console.error("Failed to log subscription creation history:", error);
      // Don't throw error as subscription was created successfully
    }

    return savedSubscription;
  }

  /**
   * Create a free plan subscription for a user if not already subscribed
   * This is the non-temporary flow used at signup.
   */
  async createFreeSubscription(
    userId: string,
    userType: "customer" | "vendor"
  ): Promise<Subscription> {
    // Prevent duplicate subscriptions
    const existing = await this.subscriptionModel
      .findOne({ user_id: new Types.ObjectId(userId) })
      .exec();
    if (existing) {
      return existing;
    }

    // Locate the appropriate free plan by unit amount = 0 and active status
    const freePlan = await this.planModel
      .findOne({
        unit_amount: 0,
        status: PlanStatusEnum.ACTIVE,
        type: userType,
      })
      .exec();

    if (!freePlan) {
      throw new BadRequestException(
        `free plan not found for ${userType} using unit_amount = 0`
      );
    }

    // Fetch user for email/name
    const user = await this.userModel
      .findById(new Types.ObjectId(userId))
      .exec();
    if (!user) {
      throw new BadRequestException("user not found for subscription creation");
    }

    // Create or fetch Stripe Customer using user's email
    const stripeCustomer = await this.stripeService.createCustomer({
      email: user.email,
      name:
        `${user.first_name || ""} ${user.last_name || ""}`.trim() || undefined,
      metadata: {
        user_id: user._id.toString(),
        role: userType,
      },
    });

    // Persist stripe customer id on user if not set or changed
    if (
      !user.stripe_customer_id ||
      user.stripe_customer_id !== stripeCustomer.id
    ) {
      user.stripe_customer_id = stripeCustomer.id;
      await user.save();
    }

    // Create Stripe subscription on free price
    const stripeSub: Stripe.Subscription =
      await this.stripeService.createSubscription({
        customer_id: stripeCustomer.id,
        price_id: freePlan.price_id,
        trial_period_days: 0,
      });

    // Handle Stripe subscription dates with validation
    // Try to get periods from subscription items first (new Stripe API format)
    // Then fall back to top-level properties (old API format)
    let currentPeriodStartTimestamp =
      (stripeSub as any).items?.data?.[0]?.current_period_start ||
      (stripeSub as any).current_period_start;
    let currentPeriodEndTimestamp =
      (stripeSub as any).items?.data?.[0]?.current_period_end ||
      (stripeSub as any).current_period_end;
    const startDateTimestamp = (stripeSub as any).start_date;

    console.log(
      `[FREE SUBSCRIPTION] Stripe returned periods - Start: ${currentPeriodStartTimestamp}, End: ${currentPeriodEndTimestamp}`
    );

    // ⚠️ CRITICAL VALIDATION: Check if Stripe returned identical dates
    if (
      currentPeriodStartTimestamp &&
      currentPeriodEndTimestamp &&
      currentPeriodStartTimestamp === currentPeriodEndTimestamp
    ) {
      console.error(
        `❌ [FREE SUBSCRIPTION] Stripe returned IDENTICAL period dates! ` +
          `Value: ${currentPeriodStartTimestamp} (${new Date(currentPeriodStartTimestamp * 1000).toISOString()}). ` +
          `This is BAD DATA. Using placeholder dates instead.`
      );

      // Use placeholder dates: now to +1 month
      const now = Math.floor(Date.now() / 1000); // Current time in Unix timestamp
      const oneMonthLater = now + 30 * 24 * 60 * 60; // 30 days in seconds

      currentPeriodStartTimestamp = now;
      currentPeriodEndTimestamp = oneMonthLater;

      console.log(
        `✅ [FREE SUBSCRIPTION] Using placeholder dates - ` +
          `Start: ${new Date(now * 1000).toISOString()}, ` +
          `End: ${new Date(oneMonthLater * 1000).toISOString()}`
      );
    }

    const currentPeriodStart = currentPeriodStartTimestamp
      ? new Date(currentPeriodStartTimestamp * 1000).toISOString()
      : new Date().toISOString();

    const currentPeriodEnd = currentPeriodEndTimestamp
      ? new Date(currentPeriodEndTimestamp * 1000).toISOString()
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 days from now

    const startDate = startDateTimestamp
      ? new Date(startDateTimestamp * 1000).toISOString()
      : new Date().toISOString();

    // Final validation before creating subscription object
    if (currentPeriodStart === currentPeriodEnd) {
      console.error(
        `❌❌❌ [FREE SUBSCRIPTION] CRITICAL: About to create subscription with IDENTICAL periods! ` +
          `Start: ${currentPeriodStart}, End: ${currentPeriodEnd}. ` +
          `This should never happen after validation. Using emergency fallback.`
      );

      // Emergency fallback: use now to +1 month
      const emergencyStart = new Date();
      const emergencyEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      const subscriptionData = {
        sub_id: stripeSub.id,
        collection_method:
          stripeSub.collection_method || "charge_automatically",
        currency: freePlan.currency,
        current_period_end: emergencyEnd.toISOString(),
        current_period_start: emergencyStart.toISOString(),
        customer_id: stripeCustomer.id,
        price_id: freePlan.price_id,
        latest_invoice:
          typeof (stripeSub as any).latest_invoice === "string"
            ? (stripeSub as any).latest_invoice
            : "",
        status: (stripeSub as any).status || "active",
        start_date: startDate,
        user_id: new Types.ObjectId(userId),
        type: userType,
        price: freePlan.unit_amount,
        cancel_at_period_end: (stripeSub as any).cancel_at_period_end ?? false,
        subscription_item_id: (stripeSub as any).items?.data?.[0]?.id || "",
        scheduled_downgrade: null,
      } as unknown as Partial<Subscription>;

      console.log(
        `🚨 [FREE SUBSCRIPTION] Saving with emergency dates - ` +
          `Start: ${emergencyStart.toISOString()}, End: ${emergencyEnd.toISOString()}`
      );

      const subscription = new this.subscriptionModel(subscriptionData);
      return await subscription.save();
    }

    console.log(
      `✅ [FREE SUBSCRIPTION] Creating subscription with valid dates - ` +
        `Start: ${currentPeriodStart}, End: ${currentPeriodEnd}`
    );

    const subscriptionData = {
      sub_id: stripeSub.id,
      collection_method: stripeSub.collection_method || "charge_automatically",
      currency: freePlan.currency,
      current_period_end: currentPeriodEnd,
      current_period_start: currentPeriodStart,
      customer_id: stripeCustomer.id,
      price_id: freePlan.price_id,
      latest_invoice:
        typeof (stripeSub as any).latest_invoice === "string"
          ? (stripeSub as any).latest_invoice
          : "",
      status: (stripeSub as any).status || "active",
      start_date: startDate,
      user_id: new Types.ObjectId(userId),
      type: userType,
      price: freePlan.unit_amount,
      cancel_at_period_end: (stripeSub as any).cancel_at_period_end ?? false,
      subscription_item_id: (stripeSub as any).items?.data?.[0]?.id || "",
      scheduled_downgrade: null,
    } as unknown as Partial<Subscription>;

    const subscription = new this.subscriptionModel(subscriptionData);
    const savedSubscription = await subscription.save();

    // Log subscription creation in history
    try {
      await this.subscriptionHistoryService.logSubscriptionEvent({
        user_id: userId,
        subscription_id: savedSubscription.sub_id,
        event_type: SubscriptionEventType.CREATED,
        description: `Free ${userType} subscription created with Stripe integration`,
        new_data: {
          status: savedSubscription.status,
          type: savedSubscription.type,
          price: savedSubscription.price,
          currency: savedSubscription.currency,
          current_period_start: savedSubscription.current_period_start,
          current_period_end: savedSubscription.current_period_end,
          cancel_at_period_end: savedSubscription.cancel_at_period_end,
        },
        reason: "Free plan subscription creation",
        metadata: {
          user_type: userType,
          plan_type: "free",
          stripe_customer_id: stripeCustomer.id,
          stripe_subscription_id: stripeSub.id,
        },
      });
    } catch (error) {
      console.error("Failed to log free subscription creation history:", error);
      // Don't throw error as subscription was created successfully
    }

    return savedSubscription;
  }

  /**
   * Get subscription by user ID
   * @param userId - User ID
   * @returns Subscription or null
   */
  async getSubscriptionByUserId(userId: string): Promise<Subscription | null> {
    const subscription = await this.subscriptionModel
      .findOne({ user_id: new Types.ObjectId(userId) })
      .exec();

    // Note: checkAndResetExpiredFlag is in subscription.module service, not common service
    // This method is kept simple for backward compatibility
    return subscription;
  }

  /**
   * Update subscription status
   * @param userId - User ID
   * @param status - New status
   * @returns Updated subscription
   */
  async updateSubscriptionStatus(
    userId: string,
    status: string
  ): Promise<Subscription | null> {
    const previousSubscription = await this.subscriptionModel
      .findOne({ user_id: new Types.ObjectId(userId) })
      .exec();

    if (!previousSubscription) {
      return null;
    }

    const updatedSubscription = await this.subscriptionModel
      .findOneAndUpdate(
        { user_id: new Types.ObjectId(userId) },
        { status },
        { new: true }
      )
      .exec();

    // Log status change in history
    try {
      await this.subscriptionHistoryService.logSubscriptionEvent({
        user_id: userId,
        subscription_id: updatedSubscription.sub_id,
        event_type: SubscriptionEventType.STATUS_CHANGED,
        description: `Subscription status changed from ${previousSubscription.status} to ${status}`,
        previous_data: {
          status: previousSubscription.status,
        },
        new_data: {
          status: status,
        },
        reason: "Status update",
        metadata: {
          previous_status: previousSubscription.status,
          new_status: status,
        },
      });
    } catch (error) {
      console.error("Failed to log subscription status change history:", error);
      // Don't throw error as subscription was updated successfully
    }

    return updatedSubscription;
  }

  /**
   * Cancel subscription
   * @param userId - User ID
   * @returns Updated subscription
   */
  async cancelSubscription(userId: string): Promise<Subscription | null> {
    const previousSubscription = await this.subscriptionModel
      .findOne({ user_id: new Types.ObjectId(userId) })
      .exec();

    if (!previousSubscription) {
      return null;
    }

    const updatedSubscription = await this.subscriptionModel
      .findOneAndUpdate(
        { user_id: new Types.ObjectId(userId) },
        {
          status: "canceled",
          cancel_at_period_end: true,
        },
        { new: true }
      )
      .exec();

    // Log cancellation in history
    try {
      await this.subscriptionHistoryService.logSubscriptionEvent({
        user_id: userId,
        subscription_id: updatedSubscription.sub_id,
        event_type: SubscriptionEventType.CANCELLED,
        description: `Subscription cancelled by user`,
        previous_data: {
          status: previousSubscription.status,
          cancel_at_period_end: previousSubscription.cancel_at_period_end,
        },
        new_data: {
          status: "canceled",
          cancel_at_period_end: true,
        },
        reason: "User cancellation",
        metadata: {
          previous_status: previousSubscription.status,
          cancelled_by: "user",
        },
      });
    } catch (error) {
      console.error("Failed to log subscription cancellation history:", error);
      // Don't throw error as subscription was cancelled successfully
    }

    return updatedSubscription;
  }
}
