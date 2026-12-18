import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Inject,
  forwardRef,
  OnModuleInit,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConfigService } from "@nestjs/config";
import { Model, Types } from "mongoose";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import {
  PaymentMethod,
  PaymentMethodDocument,
} from "../../database/schemas/payment-method.schema";
import { CreatePlanDto } from "./dto/create-plan.dto";
import { UpdatePlanDto } from "./dto/update-plan.dto";
import { PlanResponseDto, PlanListResponseDto } from "./dto/plan-response.dto";
import { StripeService } from "../../common/services/stripe.service";
import { PaginatedResponse } from "../../common/dto/api-response.dto";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";
import { RoleEnum } from "../../common/constants/roles.constant";
import { QuoteUploadService } from "../../common/services/quote-upload.service";
import { EmailService } from "../../common/services/email.service";
import { InviteBidService } from "../invite-bid/invite-bid.service";

@Injectable()
export class SubscriptionService implements OnModuleInit {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(PaymentMethod.name)
    private paymentMethodModel: Model<PaymentMethodDocument>,
    private stripeService: StripeService,
    private configService: ConfigService,
    private quoteUploadService: QuoteUploadService,
    private emailService: EmailService,
    @Inject(forwardRef(() => InviteBidService))
    private inviteBidService: InviteBidService
  ) {}

  // Replace the legacy full-collection unique index on (unit_amount, type) with the
  // partial (ACTIVE-only) one declared in the schema, so inactive history plans can't block price updates.
  async onModuleInit() {
    try {
      const indexes = await this.planModel.collection.indexes();
      const legacy = indexes.find(
        (i) => i.name === "unit_amount_1_type_1" && !i.partialFilterExpression
      );
      if (!legacy) return;

      await this.planModel.collection.dropIndex("unit_amount_1_type_1");
      await this.planModel.createIndexes();
      this.logger.log(
        "[plan-index] Replaced legacy unit_amount_1_type_1 index with partial unique index (ACTIVE plans only)"
      );
    } catch (error) {
      this.logger.error(`[plan-index] Index migration failed: ${error.message}`);
    }
  }

  // Utility function to convert Unix timestamp to UTC ISO string
  private convertUnixToUTC(unixTimestamp: number): string {
    const date = new Date(unixTimestamp * 1000);
    return date.toISOString(); // Always in UTC
  }

  /**
   * Helper function to extract billing period dates from Stripe subscription object
   * After March 31, 2025, Stripe moved current_period_start and current_period_end
   * from the top-level subscription object to individual subscription items.
   * This function handles both the old and new API structure.
   */
  private extractBillingPeriod(subscription: any): {
    current_period_start: number | null;
    current_period_end: number | null;
  } {
    this.logger.log(
      `[extractBillingPeriod] Subscription ID: ${subscription.id}, Status: ${subscription.status}`
    );

    // Try new location first (subscription items) - Post March 31, 2025 API
    const subscriptionItem = subscription.items?.data?.[0];

    if (subscriptionItem) {
      this.logger.log(
        `[extractBillingPeriod] Subscription item found - ID: ${subscriptionItem.id}`
      );
      this.logger.log(
        `[extractBillingPeriod] Item period_start: ${subscriptionItem.current_period_start}, period_end: ${subscriptionItem.current_period_end}`
      );
    } else {
      this.logger.warn(
        `[extractBillingPeriod] No subscription item found in subscription.items.data[0]`
      );
    }

    // Log top-level values for comparison
    this.logger.log(
      `[extractBillingPeriod] Top-level period_start: ${subscription.current_period_start}, period_end: ${subscription.current_period_end}`
    );

    if (
      subscriptionItem?.current_period_start &&
      subscriptionItem?.current_period_end
    ) {
      // Validate that start and end are different
      if (
        subscriptionItem.current_period_start ===
        subscriptionItem.current_period_end
      ) {
        this.logger.error(
          `[extractBillingPeriod] ⚠️ CRITICAL: Stripe returned SAME value for both period_start and period_end! ` +
            `Value: ${subscriptionItem.current_period_start} (${new Date(subscriptionItem.current_period_start * 1000).toISOString()}). ` +
            `This indicates a Stripe API issue or incorrect billing cycle. ` +
            `Subscription ID: ${subscription.id}, Item ID: ${subscriptionItem.id}`
        );
      }

      return {
        current_period_start: subscriptionItem.current_period_start,
        current_period_end: subscriptionItem.current_period_end,
      };
    }

    // Fallback to old location (top-level subscription) - Pre March 31, 2025 API
    if (subscription.current_period_start && subscription.current_period_end) {
      this.logger.warn(
        "[extractBillingPeriod] Billing period found at top-level subscription object (legacy API format). " +
          "Consider upgrading your Stripe API version to use the new format."
      );

      // Validate that start and end are different
      if (
        subscription.current_period_start === subscription.current_period_end
      ) {
        this.logger.error(
          `[extractBillingPeriod] ⚠️ CRITICAL: Stripe returned SAME value for both period_start and period_end! ` +
            `Value: ${subscription.current_period_start} (${new Date(subscription.current_period_start * 1000).toISOString()}). ` +
            `This indicates a Stripe API issue or incorrect billing cycle. ` +
            `Subscription ID: ${subscription.id}`
        );
      }

      return {
        current_period_start: subscription.current_period_start,
        current_period_end: subscription.current_period_end,
      };
    }

    // No billing period found
    this.logger.warn(
      "[extractBillingPeriod] Unable to extract billing period from subscription. " +
        "Checked both subscription.items.data[0] and top-level subscription object."
    );
    return {
      current_period_start: null,
      current_period_end: null,
    };
  }

  private getPlansPageUrl(userType: "customer" | "vendor"): string {
    const customerFrontend =
      this.configService.get<string>("FRONTEND_URL") ||
      "https://quotecheck.com";
    const vendorFrontend =
      this.configService.get<string>("VENDOR_FRONTEND_URL") || customerFrontend;
    const baseUrl = userType === "vendor" ? vendorFrontend : customerFrontend;
    // Prefer conventional "/plans" path; frontend can route accordingly
    return `${baseUrl}/premium`;
  }

  private async notifySubscribersAboutPlanChange(
    plan:
      | (Plan & { _id: Types.ObjectId })
      | (PlanDocument & { _id: Types.ObjectId }),
    action: "updated" | "deleted",
    options?: { match_price_id?: string }
  ): Promise<void> {
    // Find active/trialing subscriptions tied to this plan price
    const matchPriceId = options?.match_price_id || plan.price_id;
    this.logger.log(
      `[plan-change] Looking up subscribers for plan ${plan._id} (name: ${plan.name}) on price_id=${matchPriceId} [action=${action}]`
    );
    const subscriptions = await this.subscriptionModel
      .find({
        price_id: matchPriceId,
        status: { $in: ["active", "trialing"] },
      })
      .select("user_id type sub_id")
      .exec();

    if (!subscriptions || subscriptions.length === 0) {
      this.logger.log(
        `[plan-change] No active/trialing subscribers found for price_id=${matchPriceId}`
      );
      return;
    }

    this.logger.log(
      `[plan-change] Found ${subscriptions.length} active/trialing subscribers for price_id=${matchPriceId}`
    );

    // Resolve free plan per user type from plan.type (customer/vendor)
    const freePlan = await this.planModel
      .findOne({
        type: plan.type,
        unit_amount: 0,
        status: PlanStatusEnum.ACTIVE,
      })
      .exec();

    // Schedule downgrade to free plan at period end when plan is changed/deleted
    if (freePlan) {
      this.logger.log(
        `[plan-change] Scheduling downgrades at period end -> free plan ${freePlan.name} (${freePlan.price_id}) for price_id=${matchPriceId}`
      );
      await this.subscriptionModel.updateMany(
        { price_id: matchPriceId, status: { $in: ["active", "trialing"] } },
        {
          $set: {
            scheduled_downgrade: {
              price_id: freePlan.price_id,
              type: freePlan.type,
              name: freePlan.name,
              scheduled_at_period_end: true,
              enforced_by_admin: true,
            },
          },
        }
      );

      // Schedule Stripe downgrades for each subscription
      this.logger.log(
        `[plan-change] Scheduling Stripe downgrades for ${subscriptions.length} subscriptions to ${freePlan.price_id}`
      );
      for (const sub of subscriptions) {
        try {
          if (!sub.sub_id) continue;
          this.logger.log(
            `[plan-change][stripe] Scheduling downgrade sub_id=${sub.sub_id} -> price_id=${freePlan.price_id}`
          );
          await this.stripeService.downgradeSubscription(
            sub.sub_id,
            freePlan.price_id
          );
          this.logger.log(
            `[plan-change][stripe] Downgrade scheduled for sub_id=${sub.sub_id}`
          );
        } catch (stripeError) {
          this.logger.error(
            `Failed to schedule Stripe downgrade for sub ${sub.sub_id}: ${stripeError.message}`
          );
          // Continue with other subscriptions
        }
      }
    }

    // Fetch users for emailing
    const userIds = subscriptions.map((s) => s.user_id);
    const users = await this.userModel
      .find({ _id: { $in: userIds } })
      .select("email first_name last_name role")
      .exec();
    const userIdToUser = new Map(users.map((u) => [u._id.toString(), u]));

    const plansPageUrl = this.getPlansPageUrl(plan.type as any);

    // Queue emails individually
    let emailsQueued = 0;
    for (const sub of subscriptions) {
      const user = userIdToUser.get(sub.user_id.toString());
      if (!user) continue;

      const subject =
        action === "updated"
          ? "Your subscription plan has been updated"
          : "Your subscription plan is no longer available";

      const context = {
        firstName: user.first_name || "",
        lastName: user.last_name || "",
        planName: plan.name,
        action,
        message:
          action === "updated"
            ? "The plan you are subscribed to has changed (e.g., price or details). Your current benefits will continue until your current billing period ends. After that, you'll be moved to the Free plan unless you choose another plan."
            : "The plan you are subscribed to is no longer available. You'll retain access until the end of your current billing period, after which you'll be moved to the Free plan unless you choose another plan.",
        plansPageUrl: plansPageUrl,
        currentYear: new Date().getFullYear(),
      };

      // Use generic email queue with a simple template key expected by mailer setup
      this.logger.log(
        `[plan-change][email] Queueing email to ${user.email} (user_id=${sub.user_id}) for plan ${plan.name} [action=${action}]`
      );
      await this.emailService.sendMail({
        to: user.email,
        subject,
        template: "plan-change-notification",
        context,
      });
      emailsQueued++;
    }
    this.logger.log(
      `[plan-change] Emails queued: ${emailsQueued} for price_id=${matchPriceId}`
    );
  }

  async createPlan(createPlanDto: CreatePlanDto): Promise<PlanResponseDto> {
    try {
      // Validate required fields based on plan type
      if (createPlanDto.type === "customer") {
        if (
          createPlanDto.quote_uploads_count === undefined ||
          createPlanDto.quote_uploads_count === null
        ) {
          throw new BadRequestException(
            "quote_uploads_count is required for customer plans"
          );
        }
      } else if (createPlanDto.type === "vendor") {
        if (
          createPlanDto.vendor_quote_submissions_count === undefined ||
          createPlanDto.vendor_quote_submissions_count === null
        ) {
          throw new BadRequestException(
            "vendor_quote_submissions_count is required for vendor plans"
          );
        }
      }

      // Check if trying to create a free plan (unit_amount = 0)
      if (createPlanDto.unit_amount === 0) {
        // Check if a free plan already exists for this type
        const existingFreePlan = await this.planModel.findOne({
          unit_amount: 0,
          type: createPlanDto.type,
          status: PlanStatusEnum.ACTIVE,
        });

        if (existingFreePlan) {
          throw new BadRequestException(
            `A free plan already exists for ${createPlanDto.type} users. Only one free plan per user type is allowed. Existing plan: "${existingFreePlan.name}" (${existingFreePlan._id})`
          );
        }

        this.logger.log(
          `Creating free plan for ${createPlanDto.type} users - validation passed`
        );
      }

      // ✅ Check if a plan with the same name already exists for this type
      const existingNamePlan = await this.planModel.findOne({
        name: { $regex: new RegExp(`^${createPlanDto.name}$`, "i") }, // case-insensitive
        type: createPlanDto.type,
      });

      if (existingNamePlan) {
        throw new BadRequestException(
          `A ${createPlanDto.type} plan with the name "${createPlanDto.name}" already exists (Plan ID: ${existingNamePlan._id}). Please use a different name.`
        );
      }

      // ✅ Check if a plan with the same price already exists for this type
      const existingPricePlan = await this.planModel.findOne({
        unit_amount: createPlanDto.unit_amount,
        type: createPlanDto.type,
      });

      if (existingPricePlan) {
        throw new BadRequestException(
          `A ${createPlanDto.type} plan with the same price (${(
            createPlanDto.unit_amount / 100
          ).toFixed(
            2
          )} ${createPlanDto.currency.toUpperCase()}) already exists as "${existingPricePlan.name}" (Plan ID: ${existingPricePlan._id}). Please choose a different price.`
        );
      }

      // Create product and price in Stripe
      let stripeProductId: string | null = null;
      let stripePriceId: string | null = null;

      try {
        // Create product in Stripe
        const stripeProduct = await this.stripeService.createProduct({
          name: createPlanDto.name,
          description: createPlanDto.description,
          metadata: {
            plan_type: createPlanDto.type,
          },
        });
        stripeProductId = stripeProduct.id;

        // Create price in Stripe
        const stripePrice = await this.stripeService.createPrice({
          product: stripeProductId,
          unit_amount: createPlanDto.unit_amount,
          currency: createPlanDto.currency,
          recurring: {
            interval: createPlanDto.recurring_interval as
              | "day"
              | "week"
              | "month"
              | "year",
          },
          metadata: {
            product_id: stripeProductId,
          },
        });
        stripePriceId = stripePrice.id;

        this.logger.log(
          `Created Stripe product: ${stripeProductId} and price: ${stripePriceId}`
        );
      } catch (stripeError) {
        this.logger.error(
          "Failed to create Stripe product/price:",
          stripeError.message
        );
        throw new BadRequestException(
          `Stripe integration failed: ${stripeError.message}`
        );
      }

      // Create plan in database
      const planData = {
        name: createPlanDto.name,
        description: createPlanDto.description,
        product_id: stripeProductId,
        price_id: stripePriceId,
        recurring_interval: createPlanDto.recurring_interval,
        unit_amount: createPlanDto.unit_amount,
        unit_amount_decimal: (createPlanDto.unit_amount / 100).toFixed(2),
        billing_scheme: "per_unit",
        currency: createPlanDto.currency,
        quote_uploads_count: createPlanDto.quote_uploads_count,
        vendor_quote_submissions_count:
          createPlanDto.vendor_quote_submissions_count || 0,
        bullet_points: createPlanDto.bullet_points || [],
        type: createPlanDto.type,
        status: createPlanDto.status || PlanStatusEnum.ACTIVE,
      };

      const plan = new this.planModel(planData);
      const savedPlan = await plan.save();

      this.logger.log(`Plan created successfully: ${savedPlan._id}`);
      return this.mapPlanToResponse(savedPlan);
    } catch (error) {
      this.logger.error("Error creating plan:", error.message);
      throw error;
    }
  }

  async getAllPlans(
    page: number = 1,
    limit: number = 10,
    type?: "customer" | "vendor",
    search?: string
  ): Promise<PaginatedResponse<PlanResponseDto>> {
    try {
      const skip = (page - 1) * limit;
      const filter: any = { status: PlanStatusEnum.ACTIVE };

      if (type) {
        filter.type = type;
      }

      if (search) {
        filter.name = { $regex: search, $options: "i" };
      }

      const [plans, total] = await Promise.all([
        this.planModel
          .find(filter)
          .skip(skip)
          .limit(limit)
          .sort({ created_at: -1 }),
        this.planModel.countDocuments(filter),
      ]);

      const total_pages = Math.ceil(total / limit);
      const has_next = page < total_pages;
      const has_prev = page > 1;

      return {
        success: true,
        status_code: 200,
        message: "Plans retrieved successfully",
        data: plans.map((plan) => this.mapPlanToResponse(plan)),
        pagination: {
          page,
          limit,
          total,
          total_pages,
          has_next,
          has_prev,
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error("Error fetching plans:", error.message);
      throw error;
    }
  }

  async getPlanById(id: string): Promise<PlanResponseDto> {
    try {
      const plan = await this.planModel.findById(id);
      if (!plan) {
        throw new NotFoundException("Plan not found");
      }
      return this.mapPlanToResponse(plan);
    } catch (error) {
      this.logger.error("Error fetching plan:", error.message);
      throw error;
    }
  }

  async updatePlan(
    id: string,
    updatePlanDto: UpdatePlanDto
  ): Promise<PlanResponseDto> {
    try {
      const plan = await this.planModel.findById(id);
      if (!plan) {
        throw new NotFoundException("Plan not found");
      }

      // Check if this is a free plan (unit_amount = 0)
      const isFreePlan = plan.unit_amount === 0;

      // Prevent changing the price of free plans
      if (
        isFreePlan &&
        updatePlanDto.unit_amount !== undefined &&
        updatePlanDto.unit_amount !== 0
      ) {
        throw new BadRequestException(
          `Cannot change the price of a free plan. Free plans must remain at $0.00. Plan "${plan.name}" is a free ${plan.type} plan and cannot be converted to a paid plan.`
        );
      }

      // Prevent changing a paid plan to free if free plan already exists
      if (!isFreePlan && updatePlanDto.unit_amount === 0) {
        const existingFreePlan = await this.planModel.findOne({
          unit_amount: 0,
          type: plan.type,
          status: PlanStatusEnum.ACTIVE,
          _id: { $ne: plan._id }, // Exclude current plan
        });

        if (existingFreePlan) {
          throw new BadRequestException(
            `Cannot convert this plan to a free plan. A free plan already exists for ${plan.type} users: "${existingFreePlan.name}" (${existingFreePlan._id}). Only one free plan per user type is allowed.`
          );
        }

        this.logger.warn(
          `Converting paid plan "${plan.name}" to free plan for ${plan.type} users`
        );
      }

      // Check if critical fields (price-related) actually changed - not just present in DTO
      // This prevents critical path when user only updates quote_uploads_count but form sends all fields
      const criticalChanged =
        (updatePlanDto.unit_amount !== undefined &&
          updatePlanDto.unit_amount !== plan.unit_amount) ||
        (updatePlanDto.recurring_interval !== undefined &&
          updatePlanDto.recurring_interval !== plan.recurring_interval) ||
        (updatePlanDto.currency !== undefined &&
          updatePlanDto.currency !== plan.currency);

      if (criticalChanged) {
        // Fail early (before creating Stripe objects) if another active plan already uses this price
        if (
          updatePlanDto.unit_amount !== undefined &&
          updatePlanDto.unit_amount !== plan.unit_amount
        ) {
          const conflictingPlan = await this.planModel.findOne({
            unit_amount: updatePlanDto.unit_amount,
            type: plan.type,
            status: PlanStatusEnum.ACTIVE,
            _id: { $ne: plan._id },
          });

          if (conflictingPlan) {
            throw new BadRequestException(
              `Another active ${plan.type} plan "${conflictingPlan.name}" (${conflictingPlan._id}) already uses this price.`
            );
          }
        }

        // CRITICAL UPDATE: Store new details in existing document, then create old document
        this.logger.log(
          `[plan-update] Critical fields changed, storing new details in existing document first`
        );

        // 1. Store old plan details in a temporary object
        const oldPlanDetails = {
          ...plan.toObject(),
          _id: new Types.ObjectId(), // Generate new ID for old plan
          status: PlanStatusEnum.INACTIVE,
          created_at: new Date(),
          updated_at: new Date(),
        };

        // 2. Create new Stripe product and price for updated plan
        let newProductId = plan.product_id;
        let newPriceId = plan.price_id;

        if (plan.product_id && plan.price_id) {
          try {
            // Create new Stripe product
            const newStripeProduct = await this.stripeService.createProduct({
              name: updatePlanDto.name || plan.name,
              description: updatePlanDto.description || plan.description,
              metadata: {
                plan_type: plan.type,
                quote_uploads_count:
                  updatePlanDto.quote_uploads_count?.toString() ||
                  plan.quote_uploads_count?.toString() ||
                  "0",
                vendor_quote_submissions_count:
                  updatePlanDto.vendor_quote_submissions_count?.toString() ||
                  plan.vendor_quote_submissions_count?.toString() ||
                  "0",
              },
            });

            // Create new Stripe price
            const newStripePrice = await this.stripeService.createPrice({
              product: newStripeProduct.id,
              unit_amount:
                updatePlanDto.unit_amount !== undefined
                  ? updatePlanDto.unit_amount
                  : plan.unit_amount,
              currency: updatePlanDto.currency || plan.currency,
              recurring: {
                interval: (updatePlanDto.recurring_interval ||
                  plan.recurring_interval) as "day" | "week" | "month" | "year",
              },
              metadata: {
                product_id: newStripeProduct.id,
              },
            });

            newProductId = newStripeProduct.id;
            newPriceId = newStripePrice.id;

            this.logger.log(
              `[plan-update] Created new Stripe product: ${newProductId} and price: ${newPriceId}`
            );
          } catch (stripeError) {
            this.logger.error(
              "Failed to create new Stripe product/price:",
              stripeError.message
            );
            throw new BadRequestException(
              `Stripe integration failed: ${stripeError.message}`
            );
          }
        }

        // 3. Update the EXISTING document with new details FIRST
        const updateData: any = {
          ...updatePlanDto,
          status: PlanStatusEnum.ACTIVE, // Ensure status is ACTIVE
        };

        // If unit_amount is being updated, also update unit_amount_decimal
        if (updatePlanDto.unit_amount !== undefined) {
          updateData.unit_amount_decimal = (
            updatePlanDto.unit_amount / 100
          ).toFixed(2);
        }

        // Update with new Stripe IDs
        updateData.product_id = newProductId;
        updateData.price_id = newPriceId;

        const updatedPlan = await this.planModel.findByIdAndUpdate(
          id,
          updateData,
          { new: true, runValidators: true }
        );

        this.logger.log(
          `[plan-update] Updated existing plan ${id} with new details for new subscribers`
        );

        // 4. NOW create new document with old details (after updating existing document)
        let oldPlanId = null;
        try {
          const oldPlan = await this.planModel.create(oldPlanDetails);
          oldPlanId = oldPlan._id;
          this.logger.log(
            `[plan-update] Created old plan document ${oldPlanId} for existing subscribers`
          );
        } catch (duplicateError) {
          if (duplicateError.code === 11000) {
            // Duplicate key error - save old details in array instead
            this.logger.warn(
              `[plan-update] Duplicate key error, saving old details in array for plan ${id}`
            );

            // Store only essential fields (not full document) to avoid BSON 16MB limit
            const planObj = plan.toObject();
            const minimalOldDetails = {
              name: planObj.name,
              description: planObj.description,
              product_id: planObj.product_id,
              price_id: planObj.price_id,
              recurring_interval: planObj.recurring_interval,
              unit_amount: planObj.unit_amount,
              unit_amount_decimal: planObj.unit_amount_decimal,
              billing_scheme: planObj.billing_scheme,
              currency: planObj.currency,
              quote_uploads_count: planObj.quote_uploads_count,
              vendor_quote_submissions_count:
                planObj.vendor_quote_submissions_count,
              type: planObj.type,
              bullet_points: planObj.bullet_points || [],
              status: planObj.status,
              saved_at: new Date(),
              reason: "plan_updated",
            };

            // Use $slice to cap array at 5 entries - prevents BSON 16MB overflow
            await this.planModel.findByIdAndUpdate(id, {
              $push: {
                historical_details: {
                  $each: [minimalOldDetails],
                  $slice: -5,
                },
              },
            });

            this.logger.log(
              `[plan-update] Saved old details in historical_details array for plan ${id} (capped at 5 entries)`
            );
          } else {
            throw duplicateError;
          }
        }

        // 5. Notify existing subscribers about the change
        try {
          const planForNotification = oldPlanId
            ? await this.planModel.findById(oldPlanId)
            : plan;
          await this.notifySubscribersAboutPlanChange(
            planForNotification as any,
            "updated"
          );
        } catch (notifyError) {
          this.logger.error(
            `Failed to notify subscribers about plan update ${id}: ${notifyError.message}`
          );
        }

        return this.mapPlanToResponse(updatedPlan);
      } else {
        // NON-CRITICAL UPDATE: Only name, description, quote_uploads_count, vendor_quote_submissions_count, bullet_points
        // NEVER change product_id, price_id, unit_amount, currency, recurring_interval - these come from Stripe
        this.logger.log(
          `[plan-update] Non-critical fields changed, updating existing plan ${id}`
        );

        // Whitelist: only these fields can be updated without touching Stripe price/product
        const updateData: Record<string, any> = {};
        if (updatePlanDto.name !== undefined) updateData.name = updatePlanDto.name;
        if (updatePlanDto.description !== undefined)
          updateData.description = updatePlanDto.description;
        if (updatePlanDto.quote_uploads_count !== undefined)
          updateData.quote_uploads_count = updatePlanDto.quote_uploads_count;
        if (updatePlanDto.vendor_quote_submissions_count !== undefined)
          updateData.vendor_quote_submissions_count =
            updatePlanDto.vendor_quote_submissions_count;
        if (updatePlanDto.bullet_points !== undefined)
          updateData.bullet_points = updatePlanDto.bullet_points;

        // For free plans (unit_amount = 0): price never changes, only update DB - skip Stripe
        // For paid plans: update Stripe product metadata ONLY when name/description changed
        const nameOrDescChanged =
          (updatePlanDto.name !== undefined &&
            updatePlanDto.name !== plan.name) ||
          (updatePlanDto.description !== undefined &&
            updatePlanDto.description !== plan.description);

        if (
          !isFreePlan &&
          nameOrDescChanged &&
          plan.price_id &&
          plan.product_id
        ) {
          try {
            await this.stripeService.updateProduct(plan.product_id, {
              name: updatePlanDto.name ?? plan.name,
              description: updatePlanDto.description ?? plan.description,
            });
          } catch (stripeError) {
            this.logger.error(
              "Failed to update Stripe product:",
              stripeError.message
            );
            // Continue with database update even if Stripe fails
          }
        }

        // When ONLY quote_uploads_count (or vendor_quote_submissions_count) is updated: no Stripe changes
        const updatedPlan = await this.planModel.findByIdAndUpdate(
          id,
          updateData,
          { new: true, runValidators: true }
        );

        this.logger.log(`Plan updated successfully: ${id}`);
        return this.mapPlanToResponse(updatedPlan);
      }
    } catch (error) {
      this.logger.error("Error updating plan:", error.message);
      throw error;
    }
  }

  async deletePlan(id: string): Promise<{ message: string }> {
    try {
      const plan = await this.planModel.findById(id);
      if (!plan) {
        throw new NotFoundException("Plan not found");
      }

      // Archive in Stripe if plan has Stripe IDs
      if (plan.price_id && plan.product_id) {
        try {
          // Archive the product in Stripe
          await this.stripeService.archiveProduct(plan.product_id);

          // Archive the price in Stripe
          await this.stripeService.archivePrice(plan.price_id);

          this.logger.log(
            `Archived Stripe product: ${plan.product_id} and price: ${plan.price_id}`
          );
        } catch (stripeError) {
          this.logger.error(
            "Failed to archive Stripe product/price:",
            stripeError.message
          );
          // Continue with status update even if Stripe fails
        }
      }

      // Set status to INACTIVE instead of deleting
      await this.planModel.findByIdAndUpdate(
        id,
        { status: PlanStatusEnum.INACTIVE },
        { new: true, runValidators: true }
      );

      this.logger.log(`Plan status set to INACTIVE: ${id}`);

      // Notify subscribers and schedule downgrade to free plan at period end
      try {
        this.logger.log(
          `[plan-change][delete] Triggering notifications for plan ${plan._id} (name: ${plan.name}) price_id=${plan.price_id}`
        );
        await this.notifySubscribersAboutPlanChange(plan as any, "deleted");
      } catch (notifyError) {
        this.logger.error(
          `Failed to notify subscribers about plan deletion ${id}: ${notifyError.message}`
        );
      }

      return { message: "Plan deactivated successfully" };
    } catch (error) {
      this.logger.error("Error deactivating plan:", error.message);
      throw error;
    }
  }

  async getPlansByType(
    type: "customer" | "vendor"
  ): Promise<PlanResponseDto[]> {
    try {
      const plans = await this.planModel
        .find({
          type,
          status: PlanStatusEnum.ACTIVE,
        })
        .sort({ created_at: -1 });
      return plans.map((plan) => this.mapPlanToResponse(plan));
    } catch (error) {
      this.logger.error("Error fetching plans by type:", error.message);
      throw error;
    }
  }

  async getPlanStats(): Promise<{
    total_plans: number;
    customer_plans: number;
    vendor_plans: number;
    active_plans: number;
  }> {
    try {
      const [total_plans, customer_plans, vendor_plans, active_plans] =
        await Promise.all([
          this.planModel.countDocuments(),
          this.planModel.countDocuments({ type: "customer" }),
          this.planModel.countDocuments({ type: "vendor" }),
          this.planModel.countDocuments({
            status: PlanStatusEnum.ACTIVE,
          }),
        ]);

      return {
        total_plans,
        customer_plans,
        vendor_plans,
        active_plans,
      };
    } catch (error) {
      this.logger.error("Error fetching plan statistics:", error.message);
      throw error;
    }
  }

  async togglePlanStatus(id: string): Promise<PlanResponseDto> {
    try {
      const plan = await this.planModel.findById(id);
      if (!plan) {
        throw new NotFoundException("Plan not found");
      }

      // Toggle between ACTIVE and INACTIVE
      const newStatus =
        plan.status === PlanStatusEnum.ACTIVE
          ? PlanStatusEnum.INACTIVE
          : PlanStatusEnum.ACTIVE;

      // Update plan status in database
      const updatedPlan = await this.planModel.findByIdAndUpdate(
        id,
        { status: newStatus },
        { new: true, runValidators: true }
      );

      this.logger.log(`Plan status toggled to ${newStatus} for plan: ${id}`);
      return this.mapPlanToResponse(updatedPlan);
    } catch (error) {
      this.logger.error("Error toggling plan status:", error.message);
      throw error;
    }
  }

  private generatePlanId(name: string, type: string): string {
    // Generate a unique plan ID based on name and type
    const timestamp = Date.now();
    const nameSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");

    return `plan_${type}_${nameSlug}_${timestamp}`;
  }

  async upgradeSubscription(userId: string, newPriceId: string): Promise<any> {
    try {
      this.logger.log(
        `Attempting to upgrade subscription for user: ${userId} to price: ${newPriceId}`
      );
      // Check if user has a payment method
      let defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);

      // If no default payment method, check if user has any active payment method
      if (!defaultPaymentMethod) {
        const activePaymentMethods = await this.paymentMethodModel.find({
          user_id: new Types.ObjectId(userId),
          is_active: true,
        });

        if (activePaymentMethods.length === 0) {
          this.logger.warn(
            `User ${userId} does not have any payment method set up`
          );
          throw new BadRequestException(
            "Please add a payment method before upgrading your subscription"
          );
        }

        // If user has active payment methods but no default, set the first one as default
        const firstPaymentMethod = activePaymentMethods[0];
        this.logger.log(
          `User ${userId} has payment methods but no default set. Automatically setting ${firstPaymentMethod.stripe_payment_method_id} as default`
        );

        try {
          await this.setDefaultPaymentMethod(
            userId,
            firstPaymentMethod.stripe_payment_method_id
          );
          defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);
        } catch (error) {
          this.logger.error(
            `Failed to set default payment method: ${error.message}`
          );
          throw new BadRequestException(
            "Failed to set default payment method. Please set one manually before upgrading."
          );
        }
      }

      this.logger.log(
        `User ${userId} has default payment method: ${defaultPaymentMethod.id}`
      );

      // Get user's active subscription
      const subscription = await this.subscriptionModel.findOne({
        user_id: userId,
        status: { $in: ["active", "trialing"] },
      });

      if (!subscription) {
        this.logger.warn(`No active subscription found for user: ${userId}`);
        throw new NotFoundException("No active subscription found");
      }

      this.logger.log(
        `Found subscription: ${subscription.sub_id}, current price: ${subscription.price}`
      );

      // Get the new plan
      const newPlan = await this.planModel.findOne({
        price_id: newPriceId,
        status: PlanStatusEnum.ACTIVE,
      });

      if (!newPlan) {
        this.logger.error(`Plan not found for price_id: ${newPriceId}`);
        throw new BadRequestException(
          `Plan with price ID "${newPriceId}" not found or inactive`
        );
      }

      this.logger.log(
        `Found new plan: ${newPlan.name}, price: ${newPlan.unit_amount}`
      );

      // Check if it's actually an upgrade (new price is higher)
      if (newPlan.unit_amount <= subscription.price) {
        this.logger.error(
          `Invalid upgrade: new price (${newPlan.unit_amount}) <= current price (${subscription.price})`
        );
        throw new BadRequestException(
          `New plan price ($${(newPlan.unit_amount / 100).toFixed(2)}) must be higher than current plan price ($${(subscription.price / 100).toFixed(2)}) for upgrade. Use downgrade endpoint instead.`
        );
      }

      // Check if there's a pending downgrade scheduled
      const has_pending_downgrade =
        subscription.scheduled_downgrade?.scheduled_at_period_end === true;

      if (has_pending_downgrade) {
        const stripe = this.stripeService.getStripe();
        const stripeSub = await stripe.subscriptions.retrieve(
          subscription.sub_id
        );

        // Cancel schedule if it exists
        if (stripeSub.schedule) {
          await stripe.subscriptionSchedules.cancel(
            stripeSub.schedule as string
          );
        }

        // Revert pending downgrade (pending_update)
        if (stripeSub.pending_update) {
          await stripe.subscriptions.update(subscription.sub_id, {
            items: [
              {
                id: subscription.subscription_item_id,
                price: subscription.price_id,
              },
            ],
            proration_behavior: "none", // keep current plan without extra charges
          });
        }

        // Clear in DB
        subscription.scheduled_downgrade = null;
        await subscription.save();
      }

      const stripeSubscription = await this.stripeService.upgradeSubscription(
        subscription.sub_id,
        newPriceId,
        defaultPaymentMethod.id
      );

      if (!stripeSubscription) {
        throw new BadRequestException(
          "Failed to upgrade subscription on Stripe"
        );
      }

      // Return CURRENT subscription data (not updated yet - webhooks will update)
      // Note: scheduled_downgrade is excluded from upgrade responses
      return {
        _id: subscription._id.toString(),
        sub_id: subscription.sub_id,
        status: subscription.status,
        current_period_start: subscription.current_period_start,
        current_period_end: subscription.current_period_end,
        price: subscription.price,
        currency: subscription.currency,
        cancel_at_period_end: subscription.cancel_at_period_end,
        type: subscription.type,
      };
    } catch (error) {
      this.logger.error(
        `Error upgrading subscription: ${error.message}`,
        error.stack
      );

      // Re-throw the error to preserve its type (BadRequestException, NotFoundException, etc.)
      throw error;
    }
  }

  async downgradeSubscription(
    userId: string,
    newPriceId: string
  ): Promise<any> {
    try {
      this.logger.log(
        `Attempting to downgrade subscription for user: ${userId} to price: ${newPriceId}`
      );

      // Check if user has a payment method
      let defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);

      // If no default payment method, check if user has any active payment method
      if (!defaultPaymentMethod) {
        const activePaymentMethods = await this.paymentMethodModel.find({
          user_id: new Types.ObjectId(userId),
          is_active: true,
        });

        if (activePaymentMethods.length === 0) {
          this.logger.warn(
            `User ${userId} does not have any payment method set up`
          );
          throw new BadRequestException(
            "Please add a payment method before downgrading your subscription"
          );
        }

        // If user has active payment methods but no default, set the first one as default
        const firstPaymentMethod = activePaymentMethods[0];
        this.logger.log(
          `User ${userId} has payment methods but no default set. Automatically setting ${firstPaymentMethod.stripe_payment_method_id} as default`
        );

        try {
          await this.setDefaultPaymentMethod(
            userId,
            firstPaymentMethod.stripe_payment_method_id
          );
          defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);
        } catch (error) {
          this.logger.error(
            `Failed to set default payment method: ${error.message}`
          );
          throw new BadRequestException(
            "Failed to set default payment method. Please set one manually before downgrading."
          );
        }
      }

      this.logger.log(
        `User ${userId} has default payment method: ${defaultPaymentMethod.id}`
      );

      // Get user's active subscription
      const subscription = await this.subscriptionModel.findOne({
        user_id: userId,
        status: { $in: ["active", "trialing"] },
      });

      if (!subscription) {
        this.logger.warn(`No active subscription found for user: ${userId}`);
        throw new NotFoundException("No active subscription found");
      }

      this.logger.log(
        `Found subscription: ${subscription.sub_id}, current price: ${subscription.price}`
      );

      // Get the new plan
      const newPlan = await this.planModel.findOne({
        price_id: newPriceId,
        status: PlanStatusEnum.ACTIVE,
      });

      if (!newPlan) {
        this.logger.error(`Plan not found for price_id: ${newPriceId}`);
        throw new BadRequestException(
          `Plan with price ID "${newPriceId}" not found or inactive`
        );
      }

      this.logger.log(
        `Found new plan: ${newPlan.name}, price: ${newPlan.unit_amount}`
      );

      // Get the old plan for history tracking
      const oldPlan = await this.planModel.findOne({
        price_id: subscription.price_id,
      });

      if (!oldPlan) {
        this.logger.warn(
          `Old plan not found for price_id: ${subscription.price_id}`
        );
      }

      // Check if it's actually a downgrade (new price is lower)
      if (newPlan.unit_amount >= subscription.price) {
        this.logger.error(
          `Invalid downgrade: new price (${newPlan.unit_amount}) >= current price (${subscription.price})`
        );
        throw new BadRequestException(
          `New plan price ($${(newPlan.unit_amount / 100).toFixed(2)}) must be lower than current plan price ($${(subscription.price / 100).toFixed(2)}) for downgrade. Use upgrade endpoint instead.`
        );
      }

      // ⚠️ IMPORTANT: Call Stripe API to schedule downgrade
      this.logger.log(
        `Calling Stripe to schedule downgrade subscription: ${subscription.sub_id} at period end`
      );
      const stripeSubscription = await this.stripeService.downgradeSubscription(
        subscription.sub_id,
        newPriceId,
        defaultPaymentMethod.id
      );

      if (!stripeSubscription) {
        throw new BadRequestException("Failed to schedule downgrade on Stripe");
      }

      // ⚠️ IMPORTANT: Store the pending downgrade in database
      // DO NOT update active plan fields - they stay unchanged until period end
      // Store target plan in scheduled_downgrade with scheduled_at_period_end: true
      await this.subscriptionModel.updateOne(
        { _id: subscription._id },
        {
          $set: {
            scheduled_downgrade: {
              price_id: newPriceId,
              type: newPlan.type,
              name: newPlan.name,
              scheduled_at_period_end: true,
            },
          },
        }
      );

      // Fetch updated subscription to return with pending downgrade info
      const updatedSubscription = await this.subscriptionModel.findOne({
        _id: subscription._id,
      });

      // Return CURRENT subscription data with pending downgrade info
      return this.mapSubscriptionToResponse(updatedSubscription);
    } catch (error) {
      this.logger.error(
        `Error downgrading subscription: ${error.message}`,
        error.stack
      );

      // Re-throw the error to preserve its type (BadRequestException, NotFoundException, etc.)
      throw error;
    }
  }

  async cancelScheduledDowngrade(userId: string): Promise<any> {
    try {
      this.logger.log(
        `Attempting to cancel scheduled downgrade for user: ${userId}`
      );

      // Get user's active subscription
      const subscription = await this.subscriptionModel.findOne({
        user_id: userId,
        status: { $in: ["active", "trialing"] },
      });

      if (!subscription) {
        this.logger.warn(`No active subscription found for user: ${userId}`);
        throw new NotFoundException("No active subscription found");
      }

      // Check if there's a scheduled downgrade and ensure it's not admin-enforced
      if (!subscription.scheduled_downgrade?.scheduled_at_period_end) {
        this.logger.warn(
          `No scheduled downgrade found for subscription: ${subscription.sub_id}`
        );
        throw new BadRequestException(
          "No scheduled downgrade found. Your subscription is not scheduled to change."
        );
      }

      if (subscription.scheduled_downgrade?.enforced_by_admin) {
        this.logger.warn(
          `Attempt to cancel admin-enforced downgrade for subscription: ${subscription.sub_id}`
        );
        throw new BadRequestException(
          "This downgrade was scheduled by an administrator and cannot be canceled."
        );
      }

      this.logger.log(
        `Found scheduled downgrade: ${subscription.sub_id} scheduled to change to ${subscription.scheduled_downgrade.name}`
      );

      // Get the current active plan (the one user wants to keep)
      const currentPlan = await this.planModel.findOne({
        price_id: subscription.price_id,
      });

      if (!currentPlan) {
        this.logger.error(
          `Current plan not found for price_id: ${subscription.price_id}`
        );
        throw new BadRequestException("Current plan not found");
      }

      // Cancel the downgrade in Stripe by reverting to current plan
      this.logger.log(
        `Canceling downgrade in Stripe: reverting to ${currentPlan.name}`
      );

      const stripeSubscription =
        await this.stripeService.cancelScheduledDowngrade(
          subscription.sub_id,
          subscription.subscription_item_id,
          subscription.price_id // Current/original price
        );

      if (!stripeSubscription) {
        throw new BadRequestException("Failed to cancel downgrade in Stripe");
      }

      // Clear the pending downgrade from database
      await this.subscriptionModel.updateOne(
        { _id: subscription._id },
        {
          $set: {
            scheduled_downgrade: null,
          },
        }
      );

      this.logger.log(
        `✅ [CANCEL DOWNGRADE] Successfully canceled scheduled downgrade`
      );
      this.logger.log(
        `✅ [CANCEL DOWNGRADE] ${subscription.sub_id} will continue on ${currentPlan.name}`
      );
      this.logger.log(
        `📨 [CANCEL DOWNGRADE] scheduled_downgrade cleared from database`
      );

      // Fetch updated subscription to return
      const updatedSubscription = await this.subscriptionModel.findOne({
        _id: subscription._id,
      });

      return this.mapSubscriptionToResponse(updatedSubscription);
    } catch (error) {
      this.logger.error(
        `Error canceling scheduled downgrade: ${error.message}`,
        error.stack
      );

      // Re-throw the error to preserve its type
      throw error;
    }
  }

  async cancelSubscription(userId: string): Promise<any> {
    try {
      // Get user's active subscription
      const subscription = await this.subscriptionModel.findOne({
        user_id: userId,
        status: { $in: ["active", "trialing"] },
      });

      if (!subscription) {
        throw new NotFoundException("No active subscription found");
      }

      // Check if the subscription is a free plan (price = 0)
      if (subscription.price === 0) {
        throw new BadRequestException(
          "Cannot cancel free plan subscription. Free plans are the base tier and cannot be canceled."
        );
      }

      // Cancel at period end
      const stripeSubscription =
        await this.stripeService.cancelSubscriptionAtPeriodEnd(
          subscription.sub_id
        );

      // Update subscription to indicate it will cancel at period end
      await this.subscriptionModel.findByIdAndUpdate(subscription._id, {
        cancel_at_period_end: true,
      });

      this.logger.log(
        `Set subscription ${subscription.sub_id} to cancel at period end`
      );

      return {
        message:
          "Subscription will be cancelled at the end of the current period",
        current_period_end: subscription.current_period_end,
        cancel_at_period_end: true,
      };
    } catch (error) {
      this.logger.error("Error cancelling subscription:", error.message);
      throw error;
    }
  }

  async reactivateSubscription(userId: string): Promise<any> {
    try {
      // Get user's subscription that's set to cancel at period end
      const subscription = await this.subscriptionModel.findOne({
        user_id: userId,
        status: "active",
        cancel_at_period_end: true,
      });

      if (!subscription) {
        throw new NotFoundException(
          "No subscription found that is set to cancel at period end"
        );
      }

      // Reactivate subscription on Stripe
      await this.stripeService.reactivateSubscription(subscription.sub_id);

      // Update subscription in database
      const updatedSubscription =
        await this.subscriptionModel.findByIdAndUpdate(
          subscription._id,
          {
            cancel_at_period_end: false,
          },
          { new: true }
        );

      this.logger.log(`Reactivated subscription ${subscription.sub_id}`);

      return this.mapSubscriptionToResponse(updatedSubscription);
    } catch (error) {
      this.logger.error("Error reactivating subscription:", error.message);
      throw error;
    }
  }

  async getUserPlans(
    userRole: string,
    interval?: string
  ): Promise<PlanResponseDto[]> {
    try {
      // Filter plans based on user role
      const planType = userRole === RoleEnum.USER ? "customer" : "vendor";

      // Build filter criteria
      const filter: any = {
        type: planType,
        status: PlanStatusEnum.ACTIVE,
      };

      // Add interval filter if provided
      if (interval && ["month", "year"].includes(interval.toLowerCase())) {
        filter.recurring_interval = interval.toLowerCase();
      }

      const plans = await this.planModel.find(filter).sort({ unit_amount: 1 }); // Sort by price ascending

      return plans.map((plan) => this.mapPlanToResponse(plan));
    } catch (error) {
      this.logger.error("Error fetching user plans:", error.message);
      throw error;
    }
  }

  async getUserCurrentSubscription(userId: string): Promise<any> {
    try {
      const subscription = await this.subscriptionModel
        .findOne({
          user_id: new Types.ObjectId(userId),
          status: { $in: ["active", "trialing"] },
        })
        .populate("user_id", "email first_name last_name")
        .sort({ created_at: -1 });

      if (!subscription) {
        return null;
      }

      // Check and auto-reset expired flag if more than 1 day has passed
      const updatedSubscription =
        await this.checkAndResetExpiredFlag(subscription);

      console.log("subscription", updatedSubscription || subscription);

      // Get the plan details
      const plan = await this.planModel.findOne({
        price_id: (updatedSubscription || subscription).price_id,
      });
      console.log("plan", plan);
      const finalSubscription = updatedSubscription || subscription;
      return {
        subscription: {
          id: finalSubscription._id,
          sub_id: finalSubscription.sub_id,
          status: finalSubscription.status,
          current_period_start: finalSubscription.current_period_start,
          current_period_end: finalSubscription.current_period_end,
          price: finalSubscription.price,
          currency: finalSubscription.currency,
          cancel_at_period_end: finalSubscription.cancel_at_period_end,
          subscription_expired_flag:
            finalSubscription.subscription_expired_flag || false,
          scheduled_downgrade: finalSubscription.scheduled_downgrade || null,
          created_at: finalSubscription.created_at,
        },
        plan: plan ? this.mapPlanToResponse(plan) : null,
      };
    } catch (error) {
      this.logger.error(
        "Error fetching user current subscription:",
        error.message
      );
      throw error;
    }
  }

  async getPlansByProduct(productId: string): Promise<PlanResponseDto[]> {
    try {
      const plans = await this.planModel
        .find({
          product_id: productId,
          status: PlanStatusEnum.ACTIVE,
        })
        .sort({ unit_amount: 1 }); // Sort by price ascending

      return plans.map((plan) => this.mapPlanToResponse(plan));
    } catch (error) {
      this.logger.error("Error fetching plans by product:", error.message);
      throw error;
    }
  }

  async syncStripePricesToPlans(productId: string): Promise<PlanResponseDto[]> {
    try {
      // Get all prices for the product from Stripe
      const stripePrices = await this.stripeService.getStripe().prices.list({
        product: productId,
        active: true,
      });

      const syncedPlans = [];

      for (const stripePrice of stripePrices.data) {
        // Check if plan already exists with this price_id
        let existingPlan = await this.planModel.findOne({
          price_id: stripePrice.id,
        });

        if (existingPlan) {
          // Update existing plan with latest Stripe data
          existingPlan.unit_amount = stripePrice.unit_amount;
          existingPlan.currency = stripePrice.currency;
          existingPlan.recurring_interval =
            stripePrice.recurring?.interval || existingPlan.recurring_interval;
          await existingPlan.save();
          syncedPlans.push(this.mapPlanToResponse(existingPlan));
        } else {
          // Create new plan for this price
          const product = await this.stripeService.getProduct(productId);

          const newPlan = new this.planModel({
            name: `${product.name} - ${stripePrice.recurring?.interval || "one-time"}`,
            description: product.description || "",
            product_id: productId,
            price_id: stripePrice.id,
            unit_amount: stripePrice.unit_amount,
            unit_amount_decimal: (stripePrice.unit_amount / 100).toFixed(2),
            currency: stripePrice.currency,
            recurring_interval: stripePrice.recurring?.interval || "month",
            billing_scheme: "per_unit",
            type: product.metadata?.plan_type || "customer",
            status: PlanStatusEnum.ACTIVE,
            quote_uploads_count: product.metadata?.quote_uploads_count
              ? parseInt(product.metadata.quote_uploads_count)
              : 0,
            vendor_quote_submissions_count: product.metadata
              ?.vendor_quote_submissions_count
              ? parseInt(product.metadata.vendor_quote_submissions_count)
              : 0,
          });

          const savedPlan = await newPlan.save();
          syncedPlans.push(this.mapPlanToResponse(savedPlan));

          this.logger.log(
            `Created new plan for price ${stripePrice.id} from product ${productId}`
          );
        }
      }

      this.logger.log(
        `Synced ${syncedPlans.length} plans for product ${productId}`
      );
      return syncedPlans;
    } catch (error) {
      this.logger.error("Error syncing Stripe prices to plans:", error.message);
      throw error;
    }
  }

  /**
   * Update subscription billing period from invoice.payment_succeeded webhook
   * This is the SOURCE OF TRUTH for billing periods (updates only after payment confirms)
   */
  async updateSubscriptionFromInvoicePaymentSucceeded(
    invoice: any
  ): Promise<void> {
    try {
      const subscriptionId = invoice.subscription;
      const customerId = invoice.customer;

      this.logger.log(
        `[invoice.payment_succeeded] Updating subscription ${subscriptionId} from invoice ${invoice.id}`
      );

      // Find subscription in database
      const subscription = await this.subscriptionModel.findOne({
        sub_id: subscriptionId,
      });

      if (!subscription) {
        this.logger.warn(
          `[invoice.payment_succeeded] Subscription ${subscriptionId} not found in database`
        );
        return;
      }

      // Extract subscription line item from invoice
      // Support both old and new Stripe webhook structures
      const subscriptionLine = invoice.lines?.data?.find(
        (line) =>
          line.type === "subscription" ||
          line.parent?.type === "subscription_item_details"
      );

      if (!subscriptionLine) {
        this.logger.warn(
          `[invoice.payment_succeeded] No subscription line item found in invoice`
        );
        return;
      }

      // Extract price ID from the correct location based on webhook structure
      // New structure: line.pricing.price_details.price
      // Old structure: line.price.id
      const priceId =
        subscriptionLine.pricing?.price_details?.price ||
        subscriptionLine.price?.id;

      if (!priceId) {
        this.logger.error(
          `[invoice.payment_succeeded] Could not extract price ID from line item`
        );
        return;
      }

      this.logger.log(
        `[invoice.payment_succeeded] Extracted price ID: ${priceId}`
      );

      // Get the new plan details first
      const new_plan = await this.planModel.findOne({
        price_id: priceId,
      });

      if (!new_plan) {
        this.logger.error(
          `[invoice.payment_succeeded] Plan not found for price_id: ${priceId}`
        );
        return;
      }

      // Check if plan changed and handle scheduled_downgrade
      const plan_changed = priceId !== subscription.price_id;

      if (plan_changed) {
        this.logger.log(
          `[invoice.payment_succeeded] Plan changed: ${subscription.price_id} → ${priceId}`
        );

        // Check if this was a scheduled downgrade
        const was_scheduled_downgrade =
          subscription.scheduled_downgrade?.scheduled_at_period_end === true &&
          subscription.scheduled_downgrade?.price_id === priceId;

        if (was_scheduled_downgrade) {
          this.logger.log(
            `[invoice.payment_succeeded] ⬇️ Scheduled downgrade taking effect NOW`
          );
          this.logger.log(
            `[invoice.payment_succeeded] ${subscription.type} ($${subscription.price / 100}) → ${subscription.scheduled_downgrade.type} ($${new_plan.unit_amount / 100})`
          );
          this.logger.log(
            `[invoice.payment_succeeded] Clearing scheduled_downgrade after downgrade applied`
          );

          // Clear scheduled_downgrade - downgrade is now applied
          subscription.scheduled_downgrade = null;
        } else {
          // This is an upgrade or immediate plan change
          this.logger.log(
            `[invoice.payment_succeeded] ⬆️ Upgrade taking effect immediately`
          );
          this.logger.log(
            `[invoice.payment_succeeded] Clearing scheduled_downgrade (only used for pending downgrades)`
          );

          // Clear scheduled_downgrade - not used for upgrade history
          subscription.scheduled_downgrade = null;
        }
      } else {
        // No plan change - just renewal
        this.logger.log(
          `[invoice.payment_succeeded] No plan change - renewal on same plan`
        );
        this.logger.log(
          `[invoice.payment_succeeded] Clearing scheduled_downgrade if any`
        );

        // Clear scheduled_downgrade on renewal
        subscription.scheduled_downgrade = null;
      }

      // Extract billing period from invoice line item
      const periodStart = subscriptionLine.period?.start;
      const periodEnd = subscriptionLine.period?.end;

      // Validate billing periods
      if (!periodStart || !periodEnd) {
        this.logger.error(
          `[invoice.payment_succeeded] Missing period dates in invoice line item`
        );
        return;
      }

      if (periodStart === periodEnd) {
        this.logger.error(
          `[invoice.payment_succeeded] ❌ VALIDATION FAILED: Identical billing period dates: ${periodStart} - SAVE ABORTED`
        );
        return;
      }

      // Update all fields from invoice
      subscription.price_id = priceId;
      subscription.type = new_plan.type;
      subscription.price = new_plan.unit_amount;
      subscription.current_period_start = this.convertUnixToUTC(periodStart);
      subscription.current_period_end = this.convertUnixToUTC(periodEnd);
      subscription.latest_invoice = invoice.id;

      // Fetch latest subscription status from Stripe
      const stripe_subscription =
        await this.stripeService.getSubscription(subscriptionId);
      if (stripe_subscription) {
        subscription.status = stripe_subscription.status;
      }

      await subscription.save();

      this.logger.log(
        `✅ [invoice.payment_succeeded] Subscription updated successfully:`
      );
      this.logger.log(`   - Plan: ${new_plan.name} (${subscription.type})`);
      this.logger.log(`   - Price: $${(subscription.price / 100).toFixed(2)}`);
      this.logger.log(
        `   - Period: ${subscription.current_period_start} → ${subscription.current_period_end}`
      );
      this.logger.log(`   - Invoice: ${invoice.id}`);
      this.logger.log(`   - Status: ${subscription.status}`);
    } catch (error) {
      this.logger.error(
        `❌ [invoice.payment_succeeded] Error updating subscription: ${error.message}`,
        error.stack
      );
      throw error;
    }
  }

  async updateSubscriptionBillingPeriodFromInvoice(
    subscriptionId: string,
    periodStart: number,
    periodEnd: number,
    customerId: string
  ): Promise<void> {
    try {
      this.logger.log(
        `[payment_succeeded] Updating periods for ${subscriptionId}`
      );

      // Validate that dates are different
      if (periodStart === periodEnd) {
        this.logger.error(
          `❌ [payment_succeeded] Identical dates from invoice (${periodStart}), fetching from Stripe API`
        );

        // Fetch fresh data from Stripe as fallback
        try {
          const stripeSubscription =
            await this.stripeService.getSubscription(subscriptionId);
          const billingPeriod = this.extractBillingPeriod(stripeSubscription);

          if (
            billingPeriod.current_period_start &&
            billingPeriod.current_period_end &&
            billingPeriod.current_period_start !==
              billingPeriod.current_period_end
          ) {
            this.logger.log(
              `✅ [payment_succeeded] Got valid dates from Stripe API`
            );

            periodStart = billingPeriod.current_period_start;
            periodEnd = billingPeriod.current_period_end;
          } else {
            this.logger.error(
              `❌ [payment_succeeded] Stripe API also has bad data, aborting`
            );
            return;
          }
        } catch (fetchError) {
          this.logger.error(
            `❌ [payment_succeeded] Failed to fetch from Stripe: ${fetchError.message}`
          );
          return;
        }
      }

      // Find subscription
      const subscription = await this.subscriptionModel.findOne({
        sub_id: subscriptionId,
      });

      if (!subscription) {
        this.logger.warn(
          `[payment_succeeded] Subscription ${subscriptionId} not found`
        );
        return;
      }

      // Convert to UTC ISO strings
      const newPeriodStart = this.convertUnixToUTC(periodStart);
      const newPeriodEnd = this.convertUnixToUTC(periodEnd);

      this.logger.log(
        `[payment_succeeded] Updating: ${newPeriodStart} → ${newPeriodEnd}`
      );

      // Update billing period
      subscription.current_period_start = newPeriodStart;
      subscription.current_period_end = newPeriodEnd;

      await subscription.save();

      this.logger.log(`✅ [payment_succeeded] Periods updated successfully`);
    } catch (error) {
      this.logger.error(`❌ [payment_succeeded] Error: ${error.message}`);
      throw error;
    }
  }

  async updateSubscriptionFromWebhook(webhookData: any): Promise<void> {
    try {
      const { subscription, customer, skip_period_update } = webhookData;
      console.log("updateSubscriptionFromWebhooksubscription", subscription);

      // Find user by Stripe customer ID
      const user = await this.userModel.findOne({
        stripe_customer_id: customer,
      });

      if (!user) {
        return;
      }

      // Get the subscription item
      const subscriptionItem = subscription.items.data[0];
      if (!subscriptionItem || !subscriptionItem.price) {
        this.logger.warn(`[WEBHOOK] No subscription items found`);
        return;
      }

      const priceId = subscriptionItem.price.id;

      // Extract period dates ONLY if we're allowed to update them
      let periodStart = null;
      let periodEnd = null;

      if (!skip_period_update) {
        const billingPeriod = this.extractBillingPeriod(subscription);
        periodStart = billingPeriod.current_period_start;
        periodEnd = billingPeriod.current_period_end;
      } else {
        this.logger.log(
          `[WEBHOOK] Skipping billing period extraction (skip_period_update=true)`
        );
      }

      // Get the plan
      const plan = await this.planModel.findOne({ price_id: priceId });

      if (!plan) {
        this.logger.warn(`[WEBHOOK] Plan not found for price_id: ${priceId}`);
        return;
      }

      // Check if subscription exists
      const existingSubscription = await this.subscriptionModel.findOne({
        $or: [
          { sub_id: subscription.id },
          {
            user_id: user._id,
            price_id: priceId,
            status: { $in: ["active", "trialing"] },
          },
        ],
      });

      if (existingSubscription) {
        // Check if price_id has changed (upgrade/downgrade)
        const price_changed = existingSubscription.price_id !== priceId;

        if (price_changed) {
          this.logger.log(
            `[WEBHOOK] Plan change detected: ${existingSubscription.price_id} → ${priceId}`
          );

          // Check if new price is LOWER (downgrade) or HIGHER (upgrade)
          const oldPrice = existingSubscription.price;
          const newPrice = plan.unit_amount;
          const isDowngrade = newPrice < oldPrice;
          const isUpgrade = newPrice > oldPrice;

          // Check if billing period changed (indicates immediate change)
          // Only check this if we have period data (skip_period_update=false)
          const currentPeriodChanged =
            !skip_period_update &&
            periodStart &&
            existingSubscription.current_period_start &&
            this.convertUnixToUTC(periodStart) !==
              existingSubscription.current_period_start;

          // DOWNGRADE LOGIC: Only apply if billing period changed (at period end)
          if (isDowngrade && !currentPeriodChanged) {
            // This is a SCHEDULED downgrade - don't apply yet
            this.logger.log(
              `⚠️ [WEBHOOK] Downgrade SCHEDULED: ${existingSubscription.price_id} ($${oldPrice / 100}) → ${priceId} ($${newPrice / 100}) at next cycle, NOT applying now`
            );

            this.logger.log(
              `[WEBHOOK] Scheduled downgrade already stored by API, current plan ${existingSubscription.price_id} stays active`
            );

            // DON'T update price_id or price - keep current plan active
            // DON'T update scheduled_downgrade - API already saved it
          } else if (isDowngrade && currentPeriodChanged) {
            // Downgrade is taking effect NOW (period end arrived)
            this.logger.log(
              `✅ [WEBHOOK] Downgrade taking effect NOW: ${existingSubscription.price_id} ($${oldPrice / 100}) → ${priceId} ($${newPrice / 100})`
            );

            // Clear scheduled downgrade - it's now applied
            existingSubscription.scheduled_downgrade = null;

            // Update to new plan NOW
            existingSubscription.price_id = priceId;
            existingSubscription.price = plan.unit_amount;
            existingSubscription.type = plan.type;
          } else if (isUpgrade) {
            // Clear any pending downgrade - upgrade cancels it
            existingSubscription.scheduled_downgrade = null;

            // Update to new plan NOW
            existingSubscription.price_id = priceId;
            existingSubscription.price = plan.unit_amount;
            existingSubscription.type = plan.type;
          } else {
            // Same price or other change
            existingSubscription.price_id = priceId;
            existingSubscription.price = plan.unit_amount;
            existingSubscription.type = plan.type;
          }
        } else {
          // No price change - still update in case plan metadata changed
          existingSubscription.price_id = priceId;
          existingSubscription.price = plan.unit_amount;
          existingSubscription.type = plan.type;
        }

        // ⚠️ DO NOT update status here!
        // Status should only be updated when payment succeeds (updateSubscriptionFromInvoicePaymentSucceeded)
        // Updating status here would change it during upgrade payment failures, which we want to avoid
        // existingSubscription.status = subscription.status;

        // Extract period dates ONLY if not skipping period updates
        if (!skip_period_update) {
          // Validate that period dates are different BEFORE updating
          if (periodStart && periodEnd && periodStart === periodEnd) {
            this.logger.error(
              `❌ [WEBHOOK] REJECTED: Identical periods detected (${periodStart}), keeping current data`
            );
          } else if (periodStart && periodEnd) {
            // Only update if dates are different and valid
            existingSubscription.current_period_start =
              this.convertUnixToUTC(periodStart);
            existingSubscription.current_period_end =
              this.convertUnixToUTC(periodEnd);

            this.logger.log(
              `[WEBHOOK] Periods updated: ${existingSubscription.current_period_start} → ${existingSubscription.current_period_end}`
            );
          }
        }

        existingSubscription.latest_invoice = subscription.latest_invoice;
        existingSubscription.cancel_at_period_end =
          subscription.cancel_at_period_end;

        // ⚠️ DO NOT update price_id/price/type here!
        // The upgrade/downgrade logic above already handles when to update these fields
        // Updating them here would override scheduled downgrades

        if (skip_period_update) {
          this.logger.log(
            `[WEBHOOK] Saving ${existingSubscription.sub_id}: Price=${existingSubscription.price}, Status=${existingSubscription.status} (NOT synced from Stripe), Periods=NOT UPDATED (skip_period_update=true)`
          );
        } else {
          this.logger.log(
            `[WEBHOOK] Saving ${existingSubscription.sub_id}: Price=${existingSubscription.price}, Status=${existingSubscription.status} (NOT synced from Stripe), Periods=${existingSubscription.current_period_start} → ${existingSubscription.current_period_end}`
          );
        }

        await existingSubscription.save();

        // Verify saved data
        const verifySubscription = await this.subscriptionModel.findOne({
          sub_id: subscription.id,
        });
      } else {
        this.logger.log(
          `[WEBHOOK] Creating new subscription for user ${user._id}`
        );

        // If we're skipping period updates, we can't create a new subscription
        // because we need valid period dates for initial creation
        if (skip_period_update) {
          this.logger.warn(
            `[WEBHOOK] Cannot create new subscription with skip_period_update=true. Waiting for invoice.payment_succeeded.`
          );
          return;
        }

        // Validate period dates
        if (!periodStart || !periodEnd) {
          this.logger.error(
            `[WEBHOOK] Missing period timestamps, cannot create subscription`
          );
          throw new BadRequestException("Period dates missing from Stripe");
        }

        // Validate that period dates are different
        if (periodStart === periodEnd) {
          this.logger.error(
            `❌ [WEBHOOK] REJECTED: Identical periods (${periodStart}), cannot create subscription. Waiting for invoice.payment_succeeded.`
          );
          return;
        }

        // For new subscriptions, use the provided period dates
        const safe_period_start = this.convertUnixToUTC(periodStart);
        const safe_period_end = this.convertUnixToUTC(periodEnd);

        // Create new subscription
        const subscriptionData = {
          sub_id: subscription.id,
          collection_method:
            subscription.collection_method || "charge_automatically",
          currency: plan.currency,
          current_period_end: safe_period_end,
          current_period_start: safe_period_start,
          customer_id: customer,
          price_id: priceId,
          latest_invoice: subscription.latest_invoice,
          status: subscription.status,
          start_date: subscription.start_date
            ? this.convertUnixToUTC(subscription.start_date)
            : new Date().toISOString(),
          user_id: user._id,
          type: plan.type,
          price: plan.unit_amount,
          cancel_at_period_end: subscription.cancel_at_period_end,
          subscription_item_id: subscriptionItem.id,
          scheduled_downgrade: null,
        };

        this.logger.log(
          `[WEBHOOK] Creating ${subscriptionData.sub_id}: Price=${subscriptionData.price}, Periods=${subscriptionData.current_period_start} → ${subscriptionData.current_period_end}`
        );

        const newSubscription = new this.subscriptionModel(subscriptionData);

        try {
          await newSubscription.save();
          this.logger.log(
            `✅ [WEBHOOK] Created subscription ${subscription.id}`
          );
        } catch (saveError) {
          // Handle duplicate key error (E11000)
          if (saveError.code === 11000) {
            this.logger.warn(
              `Duplicate subscription detected for sub_id: ${subscription.id}. Skipping creation.`
            );
            // Fetch and return the existing subscription instead
            const existing = await this.subscriptionModel.findOne({
              sub_id: subscription.id,
            });
            if (existing) {
              this.logger.log(
                `Using existing subscription ${existing.sub_id} for user ${user._id}`
              );
            }
            return;
          }
          throw saveError;
        }
      }
    } catch (error) {
      this.logger.error(
        "Error updating subscription from webhook:",
        error.message
      );
      throw error;
    }
  }

  async listPaymentMethods(userId: string): Promise<any> {
    try {
      // Get user
      const user = await this.userModel.findById(userId);

      if (!user) {
        throw new NotFoundException("User not found");
      }

      if (!user.stripe_customer_id) {
        throw new BadRequestException(
          "No Stripe customer ID found. Please create a subscription first."
        );
      }

      // Get payment methods from Stripe
      const paymentMethods = await this.stripeService.listPaymentMethods(
        user.stripe_customer_id
      );

      // Get customer to find default payment method
      const customer = await this.stripeService.getCustomer(
        user.stripe_customer_id
      );
      const defaultPaymentMethodId =
        (customer as any).invoice_settings?.default_payment_method || null;

      // Sync payment methods to database
      await this.syncPaymentMethodsToDatabase(
        userId,
        user.stripe_customer_id,
        paymentMethods,
        defaultPaymentMethodId
      );

      // Get all payment methods from database to include is_active status
      const dbPaymentMethods = await this.paymentMethodModel
        .find({
          user_id: new Types.ObjectId(userId),
        })
        .lean();

      // Create a map for quick lookup
      const dbPaymentMethodMap = new Map(
        dbPaymentMethods.map((pm) => [pm.stripe_payment_method_id, pm])
      );

      // Format payment methods for response
      const formattedPaymentMethods = paymentMethods.map((pm) => {
        const dbPm = dbPaymentMethodMap.get(pm.id);
        return {
          id: pm.id,
          type: pm.type,
          card: pm.card
            ? {
                brand: pm.card.brand,
                last4: pm.card.last4,
                exp_month: pm.card.exp_month,
                exp_year: pm.card.exp_year,
              }
            : null,
          is_default: pm.id === defaultPaymentMethodId,
          is_active: dbPm?.is_active ?? true,
          billing_details: pm.billing_details,
          created_at: new Date((pm as any).created * 1000),
        };
      });

      this.logger.log(
        `Synced ${formattedPaymentMethods.length} payment methods to database for user ${userId}`
      );

      return {
        payment_methods: formattedPaymentMethods,
        default_payment_method_id: defaultPaymentMethodId,
      };
    } catch (error) {
      this.logger.error("Error listing payment methods:", error.message);
      throw error;
    }
  }

  private async syncPaymentMethodsToDatabase(
    userId: string,
    stripeCustomerId: string,
    stripePaymentMethods: any[],
    defaultPaymentMethodId: string | null
  ): Promise<void> {
    try {
      // Get current payment method IDs from Stripe
      const stripePaymentMethodIds = stripePaymentMethods.map((pm) => pm.id);

      // Mark payment methods not in Stripe as inactive (soft delete)
      await this.paymentMethodModel.updateMany(
        {
          user_id: new Types.ObjectId(userId),
          stripe_payment_method_id: { $nin: stripePaymentMethodIds },
          is_active: true,
        },
        {
          $set: {
            is_active: false,
            deleted_at: new Date(),
          },
        }
      );

      // Upsert payment methods from Stripe
      for (const pm of stripePaymentMethods) {
        await this.syncSinglePaymentMethodToDatabase(
          userId,
          stripeCustomerId,
          pm,
          pm.id === defaultPaymentMethodId
        );
      }

      // Update user's default payment method ID
      await this.userModel.findByIdAndUpdate(userId, {
        default_payment_method_id: defaultPaymentMethodId,
      });

      this.logger.log(
        `Synced ${stripePaymentMethods.length} payment methods to database for user ${userId}`
      );
    } catch (error) {
      this.logger.error(
        "Error syncing payment methods to database:",
        error.message
      );
      throw error;
    }
  }

  async syncSinglePaymentMethodToDatabase(
    userId: string,
    stripeCustomerId: string,
    pm: any,
    isDefault: boolean = false
  ): Promise<PaymentMethodDocument> {
    try {
      const paymentMethodData: any = {
        stripe_payment_method_id: pm.id,
        user_id: new Types.ObjectId(userId),
        stripe_customer_id: stripeCustomerId,
        type: pm.type,
        is_default: isDefault,
        is_active: true,
        deleted_at: null,
        stripe_created_at: new Date((pm as any).created * 1000),
      };

      // Add card details if available
      if (pm.card) {
        paymentMethodData.card = {
          brand: pm.card.brand,
          last4: pm.card.last4,
          exp_month: pm.card.exp_month,
          exp_year: pm.card.exp_year,
          fingerprint: pm.card.fingerprint,
          funding: pm.card.funding,
          country: pm.card.country,
        };
      }

      // Add bank account details if available
      if (pm.us_bank_account) {
        paymentMethodData.bank_account = {
          bank_name: pm.us_bank_account.bank_name,
          last4: pm.us_bank_account.last4,
          account_holder_type: pm.us_bank_account.account_holder_type,
          account_type: pm.us_bank_account.account_type,
          routing_number: pm.us_bank_account.routing_number,
          country: "US",
        };
      }

      // Add billing details
      if (pm.billing_details) {
        paymentMethodData.billing_details = {
          name: pm.billing_details.name,
          email: pm.billing_details.email,
          phone: pm.billing_details.phone,
          address: pm.billing_details.address
            ? {
                line1: pm.billing_details.address.line1,
                line2: pm.billing_details.address.line2,
                city: pm.billing_details.address.city,
                state: pm.billing_details.address.state,
                postal_code: pm.billing_details.address.postal_code,
                country: pm.billing_details.address.country,
              }
            : null,
        };
      }

      // Upsert payment method
      const savedPaymentMethod = await this.paymentMethodModel.findOneAndUpdate(
        { stripe_payment_method_id: pm.id },
        { $set: paymentMethodData },
        { upsert: true, new: true }
      );

      return savedPaymentMethod;
    } catch (error) {
      this.logger.error("Error syncing single payment method:", error.message);
      throw error;
    }
  }

  async syncPaymentMethodFromWebhook(
    paymentMethodId: string,
    stripeCustomerId: string
  ): Promise<void> {
    try {
      // Find user by stripe customer ID
      const user = await this.userModel.findOne({
        stripe_customer_id: stripeCustomerId,
      });

      if (!user) {
        this.logger.warn(
          `User not found for Stripe customer ID: ${stripeCustomerId}`
        );
        return;
      }

      // Get payment method from Stripe
      const pm = await this.stripeService.getPaymentMethod(paymentMethodId);

      // Get customer to check if this is the default
      const customer = await this.stripeService.getCustomer(stripeCustomerId);
      const isDefault =
        (customer as any).invoice_settings?.default_payment_method ===
        paymentMethodId;

      // Sync to database
      await this.syncSinglePaymentMethodToDatabase(
        user._id.toString(),
        stripeCustomerId,
        pm,
        isDefault
      );

      // Update user's default payment method ID if this is the default
      if (isDefault) {
        await this.userModel.findByIdAndUpdate(user._id, {
          default_payment_method_id: paymentMethodId,
        });
      }

      this.logger.log(
        `Synced payment method ${paymentMethodId} from webhook for customer ${stripeCustomerId}`
      );
    } catch (error) {
      this.logger.error(
        "Error syncing payment method from webhook:",
        error.message
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  async removePaymentMethodFromWebhook(paymentMethodId: string): Promise<void> {
    try {
      // Soft delete the payment method in database
      await this.paymentMethodModel.findOneAndUpdate(
        { stripe_payment_method_id: paymentMethodId },
        {
          $set: {
            is_active: false,
            deleted_at: new Date(),
          },
        }
      );

      this.logger.log(
        `Marked payment method ${paymentMethodId} as inactive from webhook`
      );
    } catch (error) {
      this.logger.error(
        "Error removing payment method from webhook:",
        error.message
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  async markPaymentMethodAsInactive(
    payment_method_id: string,
    reason?: string
  ): Promise<void> {
    try {
      if (!payment_method_id) {
        this.logger.warn("No payment method ID provided to mark as inactive");
        return;
      }

      const result = await this.paymentMethodModel.updateOne(
        { stripe_payment_method_id: payment_method_id },
        { $set: { is_active: false } }
      );

      if (result.matchedCount > 0) {
        this.logger.log(
          `✅ Marked payment method ${payment_method_id} as inactive${reason ? ` - Reason: ${reason}` : ""}`
        );
      } else {
        this.logger.warn(
          `⚠️  Payment method ${payment_method_id} not found in database`
        );
      }
    } catch (error) {
      this.logger.error(
        `Error marking payment method as inactive: ${error.message}`,
        error.stack
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  async getPaymentMethodsFromDatabase(userId: string): Promise<any[]> {
    try {
      const paymentMethods = await this.paymentMethodModel
        .find({
          user_id: new Types.ObjectId(userId),
          is_active: true,
        })
        .sort({ is_default: -1, created_at: -1 });

      return paymentMethods.map((pm) => ({
        id: pm.stripe_payment_method_id,
        type: pm.type,
        card: pm.card,
        bank_account: pm.bank_account,
        billing_details: pm.billing_details,
        is_default: pm.is_default,
        created_at: pm.stripe_created_at || pm.created_at,
      }));
    } catch (error) {
      this.logger.error(
        "Error getting payment methods from database:",
        error.message
      );
      throw error;
    }
  }

  async getDefaultPaymentMethod(userId: string): Promise<any> {
    try {
      const defaultPaymentMethod = await this.paymentMethodModel.findOne({
        user_id: new Types.ObjectId(userId),
        is_default: true,
        is_active: true,
      });

      if (!defaultPaymentMethod) {
        return null;
      }

      return {
        id: defaultPaymentMethod.stripe_payment_method_id,
        type: defaultPaymentMethod.type,
        card: defaultPaymentMethod.card,
        bank_account: defaultPaymentMethod.bank_account,
        billing_details: defaultPaymentMethod.billing_details,
        is_default: true,
      };
    } catch (error) {
      this.logger.error(
        "Error getting default payment method from database:",
        error.message
      );
      throw error;
    }
  }

  async createSetupIntent(userId: string): Promise<{ client_secret: string }> {
    try {
      // Get user
      const user = await this.userModel.findById(userId);

      if (!user) {
        throw new NotFoundException("User not found");
      }

      if (!user.stripe_customer_id) {
        throw new BadRequestException(
          "No Stripe customer ID found. Please create a subscription first."
        );
      }

      // Create setup intent
      const setupIntent = await this.stripeService.createSetupIntent(
        user.stripe_customer_id
      );

      return {
        client_secret: setupIntent.client_secret,
      };
    } catch (error) {
      this.logger.error("Error creating setup intent:", error.message);
      throw error;
    }
  }

  async attachPaymentMethod(
    userId: string,
    paymentMethodId: string,
    setAsDefault: boolean = false
  ): Promise<any> {
    try {
      // Get user
      const user = await this.userModel.findById(userId);

      if (!user) {
        throw new NotFoundException("User not found");
      }

      if (!user.stripe_customer_id) {
        throw new BadRequestException(
          "No Stripe customer ID found. Please create a subscription first."
        );
      }

      // Attach payment method to customer in Stripe
      const attachedPaymentMethod =
        await this.stripeService.attachPaymentMethod(
          paymentMethodId,
          user.stripe_customer_id
        );

      // Set as default if requested
      if (setAsDefault) {
        await this.stripeService.setDefaultPaymentMethod(
          user.stripe_customer_id,
          paymentMethodId
        );

        // Update all payment methods in database to set is_default = false
        await this.paymentMethodModel.updateMany(
          { user_id: new Types.ObjectId(userId), is_active: true },
          { $set: { is_default: false } }
        );
      }

      // Get customer to check current default
      const customer = await this.stripeService.getCustomer(
        user.stripe_customer_id
      );
      const currentDefaultId = (customer as any).invoice_settings
        ?.default_payment_method;

      // Sync to database
      await this.syncSinglePaymentMethodToDatabase(
        userId,
        user.stripe_customer_id,
        attachedPaymentMethod,
        paymentMethodId === currentDefaultId
      );

      // Update user's default payment method ID if this is default
      if (paymentMethodId === currentDefaultId) {
        await this.userModel.findByIdAndUpdate(userId, {
          default_payment_method_id: paymentMethodId,
        });
      }

      // If user is a vendor and payment method was set as default or attached,
      // resolve any vendor payment issues
      if (user.role === RoleEnum.VENDOR) {
        try {
          await this.inviteBidService.resolveVendorPaymentIssues(userId);
        } catch (error) {
          // Log but don't fail the payment method update if resolve fails
          this.logger.warn(
            `Failed to resolve vendor payment issues for user ${userId}: ${error.message}`
          );
        }
      }

      this.logger.log(
        `Attached and synced payment method ${paymentMethodId} for user ${userId}${setAsDefault ? " as default" : ""}`
      );

      return {
        message: `Payment method added successfully${setAsDefault ? " and set as default" : ""}`,
        payment_method: {
          id: attachedPaymentMethod.id,
          type: attachedPaymentMethod.type,
          card: attachedPaymentMethod.card
            ? {
                brand: attachedPaymentMethod.card.brand,
                last4: attachedPaymentMethod.card.last4,
                exp_month: attachedPaymentMethod.card.exp_month,
                exp_year: attachedPaymentMethod.card.exp_year,
              }
            : null,
          is_default: paymentMethodId === currentDefaultId,
        },
      };
    } catch (error) {
      this.logger.error("Error attaching payment method:", error.message);
      throw error;
    }
  }

  async setDefaultPaymentMethod(
    userId: string,
    paymentMethodId: string
  ): Promise<{ message: string }> {
    try {
      // Get user
      const user = await this.userModel.findById(userId);

      if (!user) {
        throw new NotFoundException("User not found");
      }

      if (!user.stripe_customer_id) {
        throw new BadRequestException(
          "No Stripe customer ID found. Please create a subscription first."
        );
      }

      // Verify payment method belongs to customer
      const paymentMethod =
        await this.stripeService.getPaymentMethod(paymentMethodId);

      // Attach payment method to customer if not already attached
      if (!paymentMethod.customer) {
        await this.stripeService
          .getStripe()
          .paymentMethods.attach(paymentMethodId, {
            customer: user.stripe_customer_id,
          });
      } else if (paymentMethod.customer !== user.stripe_customer_id) {
        throw new BadRequestException(
          "Payment method does not belong to this user"
        );
      }

      // Set as default in Stripe
      await this.stripeService.setDefaultPaymentMethod(
        user.stripe_customer_id,
        paymentMethodId
      );

      // Update all payment methods for this user to set is_default = false
      await this.paymentMethodModel.updateMany(
        { user_id: new Types.ObjectId(userId), is_active: true },
        { $set: { is_default: false } }
      );

      // Set the new default payment method in database
      await this.paymentMethodModel.findOneAndUpdate(
        {
          stripe_payment_method_id: paymentMethodId,
          user_id: new Types.ObjectId(userId),
        },
        { $set: { is_default: true } },
        { new: true }
      );

      // Update user's default payment method ID
      await this.userModel.findByIdAndUpdate(userId, {
        default_payment_method_id: paymentMethodId,
      });

      // If user is a vendor, resolve any vendor payment issues
      if (user.role === RoleEnum.VENDOR) {
        try {
          await this.inviteBidService.resolveVendorPaymentIssues(userId);
        } catch (error) {
          // Log but don't fail the payment method update if resolve fails
          this.logger.warn(
            `Failed to resolve vendor payment issues for user ${userId}: ${error.message}`
          );
        }
      }

      this.logger.log(
        `Set default payment method ${paymentMethodId} for user ${userId} and updated database`
      );

      return {
        message: "Default payment method updated successfully",
      };
    } catch (error) {
      this.logger.error("Error setting default payment method:", error.message);
      throw error;
    }
  }

  async removePaymentMethod(
    userId: string,
    paymentMethodId: string
  ): Promise<{ message: string }> {
    try {
      // Get user
      const user = await this.userModel.findById(userId);

      if (!user) {
        throw new NotFoundException("User not found");
      }

      if (!user.stripe_customer_id) {
        throw new BadRequestException(
          "No Stripe customer ID found. Please create a subscription first."
        );
      }

      // Verify payment method belongs to customer
      const paymentMethod =
        await this.stripeService.getPaymentMethod(paymentMethodId);

      if (paymentMethod.customer !== user.stripe_customer_id) {
        throw new BadRequestException(
          "Payment method does not belong to this user"
        );
      }

      // Check if this is the default payment method
      const customer = await this.stripeService.getCustomer(
        user.stripe_customer_id
      );
      const defaultPaymentMethodId = (customer as any).invoice_settings
        ?.default_payment_method;

      const isDefaultPaymentMethod = defaultPaymentMethodId === paymentMethodId;

      // Detach payment method from Stripe
      await this.stripeService.detachPaymentMethod(paymentMethodId);

      // Soft delete payment method in database
      await this.paymentMethodModel.findOneAndUpdate(
        {
          stripe_payment_method_id: paymentMethodId,
          user_id: new Types.ObjectId(userId),
        },
        {
          $set: {
            is_active: false,
            deleted_at: new Date(),
          },
        }
      );

      // If this was the default payment method, find and set a new default
      if (isDefaultPaymentMethod) {
        // Get all remaining payment methods for this customer
        const remainingPaymentMethods =
          await this.stripeService.listPaymentMethods(user.stripe_customer_id);

        // Filter out the one we're deleting
        const availablePaymentMethods = remainingPaymentMethods.filter(
          (pm) => pm.id !== paymentMethodId
        );

        if (availablePaymentMethods.length > 0) {
          // Set the first available payment method as the new default
          const newDefaultPaymentMethodId = availablePaymentMethods[0].id;

          // Update user's default payment method in database
          await this.userModel.findByIdAndUpdate(userId, {
            default_payment_method_id: newDefaultPaymentMethodId,
          });

          // Update Stripe customer's default payment method
          await this.stripeService
            .getStripe()
            .customers.update(user.stripe_customer_id, {
              invoice_settings: {
                default_payment_method: newDefaultPaymentMethodId,
              },
            });

          this.logger.log(
            `Auto-assigned new default payment method ${newDefaultPaymentMethodId} for user ${userId} after deleting ${paymentMethodId}`
          );
        } else {
          // No other payment methods available, clear the default
          await this.userModel.findByIdAndUpdate(userId, {
            $unset: { default_payment_method_id: 1 },
          });

          // Clear from Stripe customer
          await this.stripeService
            .getStripe()
            .customers.update(user.stripe_customer_id, {
              invoice_settings: {
                default_payment_method: null,
              },
            });

          this.logger.log(
            `Cleared default payment method ${paymentMethodId} from user ${userId} - no other payment methods available`
          );
        }
      }

      this.logger.log(
        `Removed payment method ${paymentMethodId} for user ${userId} and updated database`
      );

      return {
        message: "Payment method removed successfully",
      };
    } catch (error) {
      this.logger.error("Error removing payment method:", error.message);
      throw error;
    }
  }

  async handleSubscriptionCycleRenewal(
    customerId: string,
    subscriptionId: string
  ): Promise<void> {
    try {
      this.logger.log(
        `Handling subscription cycle renewal for customer ${customerId}, subscription ${subscriptionId}`
      );

      // Find user by Stripe customer ID
      const user = await this.userModel.findOne({
        stripe_customer_id: customerId,
      });

      if (!user) {
        this.logger.warn(
          `User not found for Stripe customer: ${customerId} during cycle renewal`
        );
        return;
      }

      // Find the subscription
      const subscription = await this.subscriptionModel.findOne({
        sub_id: subscriptionId,
        user_id: user._id,
      });

      if (!subscription) {
        this.logger.warn(
          `Subscription ${subscriptionId} not found for user ${user._id}`
        );
        return;
      }

      // Get the plan to check if it's a free plan
      const plan = await this.planModel.findOne({
        price_id: subscription.price_id,
      });

      if (!plan) {
        this.logger.warn(
          `Plan not found for price_id: ${subscription.price_id}`
        );
        return;
      }

      // Reset quota only for paid plans (not free plans)
      if (plan.unit_amount > 0) {
        await this.quoteUploadService.resetQuoteUploadCount(
          user._id.toString(),
          user.role as RoleEnum
        );
        this.logger.log(
          `Reset quota for user ${user._id} on subscription cycle renewal for plan ${plan.name}`
        );
      } else {
        this.logger.log(
          `Skipped quota reset for user ${user._id} - free plan (${plan.name})`
        );
      }
    } catch (error) {
      this.logger.error(
        `Error handling subscription cycle renewal: ${error.message}`,
        error.stack
      );
      throw error;
    }
  }

  async updateQuotaAfterPlanChange(
    customerId: string,
    subscriptionId: string,
    newPriceId: string
  ): Promise<void> {
    try {
      this.logger.log(
        `[PLAN CHANGE] Updating quota after plan change for customer ${customerId}, subscription ${subscriptionId}, new price ${newPriceId}`
      );

      // Find user by Stripe customer ID
      const user = await this.userModel.findOne({
        stripe_customer_id: customerId,
      });

      if (!user) {
        this.logger.warn(
          `User not found for Stripe customer: ${customerId} during plan change quota update`
        );
        return;
      }

      // Find the subscription
      const subscription = await this.subscriptionModel.findOne({
        sub_id: subscriptionId,
        user_id: user._id,
      });

      if (!subscription) {
        this.logger.warn(
          `Subscription ${subscriptionId} not found for user ${user._id}`
        );
        return;
      }

      // Get the NEW plan to check quota limits
      const newPlan = await this.planModel.findOne({
        price_id: newPriceId,
      });

      if (!newPlan) {
        this.logger.warn(`New plan not found for price_id: ${newPriceId}`);
        return;
      }

      this.logger.log(
        `[PLAN CHANGE] Scheduled downgrade has taken effect. ` +
          `Updating quota based on new plan: ${newPlan.name} ($${(newPlan.unit_amount / 100).toFixed(2)})`
      );

      // Reset quota based on new plan (only for paid plans)
      // For downgrades, user's quota is reset to the lower plan's limits
      if (newPlan.unit_amount > 0) {
        await this.quoteUploadService.resetQuoteUploadCount(
          user._id.toString(),
          user.role as RoleEnum
        );
        this.logger.log(
          `✅ [PLAN CHANGE] Reset quota for user ${user._id} to ${newPlan.name} plan limits`
        );
      } else {
        this.logger.log(
          `[PLAN CHANGE] New plan is FREE plan - quota will be based on free tier limits`
        );
      }
    } catch (error) {
      this.logger.error(
        `Error updating quota after plan change: ${error.message}`,
        error.stack
      );
      // Don't throw - we don't want to fail the webhook
    }
  }

  async moveUserToFreePlan(
    customerId: string,
    canceledSubscriptionId: string,
    shouldDowngradeExisting: boolean = false,
    isExpired: boolean = false
  ): Promise<void> {
    try {
      this.logger.log(
        `Moving user to free plan after subscription cancellation. Customer: ${customerId}, Canceled subscription: ${canceledSubscriptionId}, Downgrade existing: ${shouldDowngradeExisting}, Is expired: ${isExpired}`
      );

      // Find user by Stripe customer ID
      const user = await this.userModel.findOne({
        stripe_customer_id: customerId,
      });

      if (!user) {
        this.logger.warn(
          `User not found for Stripe customer: ${customerId} during free plan migration`
        );
        return;
      }

      // Determine user type based on role
      const userType =
        user.role === RoleEnum.USER
          ? "customer"
          : user.role === RoleEnum.VENDOR
            ? "vendor"
            : null;

      if (!userType) {
        this.logger.warn(
          `Cannot determine user type for user ${user._id}, role: ${user.role}`
        );
        return;
      }

      // Find the appropriate free plan
      // First try to find by correct type (customer/vendor)
      // If not found, fallback to type "free" for backward compatibility
      let freePlan = await this.planModel.findOne({
        unit_amount: 0,
        status: PlanStatusEnum.ACTIVE,
        type: userType,
      });

      if (!freePlan) {
        this.logger.warn(
          `Free plan not found with type "${userType}", trying fallback with type "free"`
        );
        const freePlanName =
          userType === "customer" ? "Customer Free Plan" : "Vendor Free Plan";
        freePlan = await this.planModel.findOne({
          unit_amount: 0,
          status: PlanStatusEnum.ACTIVE,
          $or: [
            { type: "free", name: freePlanName },
            { name: "Free Plan", type: userType },
          ],
        });
      }

      if (!freePlan) {
        this.logger.error(
          `Free plan not found for user type: ${userType}. Cannot move user ${user._id} to free plan.`
        );
        return;
      }

      this.logger.log(
        `Found free plan: ${freePlan.name} (${freePlan.price_id}) for user ${user._id}`
      );

      // Check if user already has a free plan subscription
      const existingFreePlanSub = await this.subscriptionModel.findOne({
        user_id: user._id,
        price_id: freePlan.price_id,
        status: { $in: ["active", "trialing"] },
      });

      if (existingFreePlanSub) {
        this.logger.log(
          `User ${user._id} already has an active free plan subscription. No action needed.`
        );
        return;
      }

      // If shouldDowngradeExisting is true, downgrade the existing subscription instead of creating new one
      if (shouldDowngradeExisting && canceledSubscriptionId) {
        this.logger.log(
          `⬇️ Downgrading existing subscription ${canceledSubscriptionId} to free plan instead of creating new subscription`
        );

        // Get the existing subscription from database
        const existingSubscription = await this.subscriptionModel.findOne({
          sub_id: canceledSubscriptionId,
        });

        if (!existingSubscription) {
          this.logger.warn(
            `Existing subscription ${canceledSubscriptionId} not found in database. Will create new free subscription.`
          );
          // Fall through to create new subscription
        } else {
          // Downgrade the existing Stripe subscription to free plan
          try {
            // First, close/void any unpaid invoice to stop Stripe from retrying payment
            this.logger.log(
              `🔍 [FREE PLAN MIGRATION] Checking for unpaid invoices on subscription ${canceledSubscriptionId}`
            );

            const latestInvoice =
              await this.stripeService.getLatestInvoiceForSubscription(
                canceledSubscriptionId
              );

            if (latestInvoice && latestInvoice.status === "open") {
              this.logger.log(
                `📄 [FREE PLAN MIGRATION] Found unpaid invoice ${latestInvoice.id}, voiding it to stop payment retries`
              );
              await this.stripeService.closeInvoice(latestInvoice.id);
              this.logger.log(
                `✅ [FREE PLAN MIGRATION] Invoice ${latestInvoice.id} voided successfully`
              );
            } else {
              this.logger.log(
                `ℹ️ [FREE PLAN MIGRATION] No unpaid invoice found for subscription ${canceledSubscriptionId}`
              );
            }

            // Now downgrade the subscription to free plan
            const updatedStripeSubscription =
              await this.stripeService.updateSubscription(
                canceledSubscriptionId,
                {
                  price_id: freePlan.price_id,
                  proration_behavior: "none",
                  payment_behavior: "allow_incomplete", // apply immediately, no payment blocking on moving user to free plan while recurring payment failed
                }
              );

            this.logger.log(
              `✅ Stripe subscription ${canceledSubscriptionId} downgraded to free plan`
            );

            // Update the subscription in database
            const subscriptionItem = updatedStripeSubscription.items?.data?.[0];
            if (!subscriptionItem) {
              throw new BadRequestException(
                "Updated Stripe subscription has no subscription item"
              );
            }

            // Extract billing period dates
            const billingPeriod = this.extractBillingPeriod(
              updatedStripeSubscription as any
            );
            if (
              !billingPeriod.current_period_start ||
              !billingPeriod.current_period_end
            ) {
              throw new BadRequestException(
                "Unable to extract billing period from updated Stripe subscription"
              );
            }

            // Update existing subscription record
            existingSubscription.price_id = freePlan.price_id;
            existingSubscription.price = freePlan.unit_amount;
            existingSubscription.currency = freePlan.currency;
            existingSubscription.status = updatedStripeSubscription.status;
            existingSubscription.current_period_start = this.convertUnixToUTC(
              billingPeriod.current_period_start
            );
            existingSubscription.current_period_end = this.convertUnixToUTC(
              billingPeriod.current_period_end
            );
            existingSubscription.subscription_item_id = subscriptionItem.id;
            existingSubscription.scheduled_downgrade = null;
            existingSubscription.cancel_at_period_end = false;
            existingSubscription.subscription_expired_flag = isExpired;
            // Set timestamp when flag is set
            if (isExpired) {
              existingSubscription.subscription_expired_flag_set_at =
                new Date();
            } else {
              existingSubscription.subscription_expired_flag_set_at = undefined;
            }

            await existingSubscription.save();

            this.logger.log(
              `✅ Successfully downgraded existing subscription ${canceledSubscriptionId} to free plan for user ${user._id}`
            );
            return;
          } catch (downgradeError) {
            this.logger.error(
              `❌ Failed to downgrade existing subscription: ${downgradeError.message}. Will create new free subscription instead.`,
              downgradeError.stack
            );
            // Fall through to create new subscription
          }
        }
      }

      // Create real Stripe subscription with the free plan
      this.logger.log(
        `Creating Stripe subscription for free plan ${freePlan.price_id} for customer ${customerId}`
      );

      const stripeSubscription = await this.stripeService.createSubscription({
        customer_id: customerId,
        price_id: freePlan.price_id,
      });

      if (!stripeSubscription) {
        throw new BadRequestException(
          "Failed to create free plan subscription in Stripe"
        );
      }

      this.logger.log(
        `Stripe subscription created: ${stripeSubscription.id} for free plan`
      );

      // Get subscription item ID
      const subscriptionItem = stripeSubscription.items?.data?.[0];
      if (!subscriptionItem) {
        throw new BadRequestException(
          "Stripe subscription created but no subscription item found"
        );
      }

      // Save subscription to database
      const stripeSubData = stripeSubscription as any;

      // Extract billing period dates using helper function (handles both old and new Stripe API)
      const billingPeriod = this.extractBillingPeriod(stripeSubData);
      console.log("billingPeriod", billingPeriod);
      if (
        !billingPeriod.current_period_start ||
        !billingPeriod.current_period_end
      ) {
        throw new BadRequestException(
          "Unable to extract billing period from Stripe subscription response"
        );
      }

      const freeSubscriptionData = {
        sub_id: stripeSubData.id,
        collection_method:
          stripeSubData.collection_method || "charge_automatically",
        currency: freePlan.currency,
        current_period_end: this.convertUnixToUTC(
          billingPeriod.current_period_end
        ),
        current_period_start: this.convertUnixToUTC(
          billingPeriod.current_period_start
        ),
        customer_id: customerId,
        price_id: freePlan.price_id,
        latest_invoice: stripeSubData.latest_invoice || null,
        status: stripeSubData.status,
        start_date: new Date(stripeSubData.start_date * 1000).toISOString(),
        user_id: user._id,
        type: userType,
        price: freePlan.unit_amount,
        cancel_at_period_end: stripeSubData.cancel_at_period_end || false,
        subscription_item_id: subscriptionItem.id,
        scheduled_downgrade: null,
        subscription_expired_flag: isExpired,
        subscription_expired_flag_set_at: isExpired ? new Date() : undefined,
      };

      // Log data before saving to database
      this.logger.log(
        `📝 [DATABASE SAVE] About to CREATE FREE PLAN subscription in database:`
      );
      this.logger.log(`   Sub ID: ${freeSubscriptionData.sub_id}`);
      this.logger.log(`   User ID: ${freeSubscriptionData.user_id}`);
      this.logger.log(`   Price: ${freeSubscriptionData.price} (FREE)`);
      this.logger.log(`   Status: ${freeSubscriptionData.status}`);
      this.logger.log(
        `   Period Start: ${freeSubscriptionData.current_period_start}`
      );
      this.logger.log(
        `   Period End: ${freeSubscriptionData.current_period_end}`
      );
      this.logger.log(
        `   Are dates SAME? ${freeSubscriptionData.current_period_start === freeSubscriptionData.current_period_end ? "❌ YES (BUG!)" : "✅ NO"}`
      );

      const newFreeSubscription = new this.subscriptionModel(
        freeSubscriptionData
      );
      await newFreeSubscription.save();

      this.logger.log(
        `✅ Successfully created real free plan subscription ${stripeSubscription.id} for user ${user._id} after canceling subscription ${canceledSubscriptionId}`
      );

      // Note: We don't reset quota here because free plan quota doesn't reset
    } catch (error) {
      this.logger.error(
        `Error moving user to free plan: ${error.message}`,
        error.stack
      );
      throw error;
    }
  }

  async getSubscriptionByStripeId(
    stripeSubscriptionId: string
  ): Promise<SubscriptionDocument | null> {
    try {
      const subscription = await this.subscriptionModel.findOne({
        sub_id: stripeSubscriptionId,
      });

      return subscription;
    } catch (error) {
      this.logger.error(
        `Error fetching subscription by Stripe ID ${stripeSubscriptionId}: ${error.message}`
      );
      return null;
    }
  }

  async getUserByCustomerId(customerId: string): Promise<UserDocument | null> {
    try {
      const user = await this.userModel.findOne({
        stripe_customer_id: customerId,
      });

      return user;
    } catch (error) {
      this.logger.error(
        `Error fetching user by customer ID ${customerId}: ${error.message}`
      );
      return null;
    }
  }

  /**
   * Check and auto-reset subscription expired flag if more than 1 day has passed
   * @param subscription - Subscription document
   * @returns Updated subscription or null
   */
  private async checkAndResetExpiredFlag(
    subscription: SubscriptionDocument | null
  ): Promise<SubscriptionDocument | null> {
    if (!subscription || !subscription.subscription_expired_flag) {
      return subscription;
    }

    // Check if flag was set more than 1 day ago
    if (subscription.subscription_expired_flag_set_at) {
      const oneDayAgo = new Date();
      oneDayAgo.setDate(oneDayAgo.getDate() - 1);

      if (subscription.subscription_expired_flag_set_at < oneDayAgo) {
        // More than 1 day has passed, reset the flag
        subscription.subscription_expired_flag = false;
        subscription.subscription_expired_flag_set_at = undefined;
        await subscription.save();

        this.logger.log(
          `✅ Auto-reset subscription expired flag for subscription ${subscription.sub_id} (more than 1 day has passed)`
        );

        return subscription;
      }
    }

    return subscription;
  }

  /**
   * Reset subscription expired flag for a user
   * @param userId - User ID
   * @returns Updated subscription or null
   */
  async resetSubscriptionExpiredFlag(
    userId: string
  ): Promise<Subscription | null> {
    try {
      const subscription = await this.subscriptionModel
        .findOne({ user_id: new Types.ObjectId(userId) })
        .exec();

      if (!subscription) {
        this.logger.warn(
          `Subscription not found for user ${userId} when trying to reset expired flag`
        );
        return null;
      }

      subscription.subscription_expired_flag = false;
      subscription.subscription_expired_flag_set_at = undefined;
      await subscription.save();

      this.logger.log(
        `✅ Successfully reset subscription expired flag for user ${userId}`
      );

      return subscription;
    } catch (error) {
      this.logger.error(
        `Error resetting subscription expired flag for user ${userId}: ${error.message}`,
        error.stack
      );
      throw error;
    }
  }

  /**
   * Get all admin users
   * @returns Array of admin users
   */
  async getAllAdminUsers(): Promise<UserDocument[]> {
    try {
      return await this.userModel.find({ role: RoleEnum.ADMIN }).exec();
    } catch (error) {
      this.logger.error(`Error fetching admin users: ${error.message}`);
      return [];
    }
  }

  /**
   * Get plan by price ID
   * @param priceId Stripe price ID
   * @returns Plan document or null
   */
  async getPlanByPriceId(priceId: string): Promise<PlanDocument | null> {
    try {
      return await this.planModel.findOne({ price_id: priceId }).exec();
    } catch (error) {
      this.logger.error(
        `Error fetching plan by price ID ${priceId}: ${error.message}`
      );
      return null;
    }
  }

  private mapSubscriptionToResponse(subscription: SubscriptionDocument): any {
    return {
      _id: subscription._id.toString(),
      sub_id: subscription.sub_id,
      status: subscription.status,
      current_period_start: subscription.current_period_start,
      current_period_end: subscription.current_period_end,
      price: subscription.price,
      currency: subscription.currency,
      cancel_at_period_end: subscription.cancel_at_period_end,
      type: subscription.type,
      scheduled_downgrade: subscription.scheduled_downgrade || null,
    };
  }

  private mapPlanToResponse(plan: PlanDocument): PlanResponseDto {
    return {
      _id: plan._id.toString(),
      name: plan.name,
      description: plan.description,
      product_id: plan.product_id,
      price_id: plan.price_id,
      recurring_interval: plan.recurring_interval,
      unit_amount: plan.unit_amount,
      unit_amount_decimal: (plan.unit_amount / 100).toFixed(2),
      billing_scheme: "per_unit",
      currency: plan.currency,
      quote_uploads_count: plan.quote_uploads_count,
      vendor_quote_submissions_count:
        (plan as any).vendor_quote_submissions_count || 0,
      bullet_points: (plan as any).bullet_points || [],
      type: plan.type,
      status: plan.status,
      created_at: (plan as any).created_at,
      updated_at: (plan as any).updated_at,
    };
  }

  /**
   * Get payment history for a user
   * @param userId - User ID (optional for admin/subadmin)
   * @param userRole - User role for filtering
   * @param page - Page number
   * @param limit - Items per page
   * @param requestingUser - The user making the request
   * @returns Payment history with pagination
   */
  async getPaymentHistory(
    userId: string | undefined,
    userRole: string | undefined,
    page: number = 1,
    limit: number = 10,
    requestingUser: any,
    search?: string,
    status?: string,
    minAmount?: number,
    maxAmount?: number,
    currency?: string,
    dateFrom?: string,
    dateTo?: string,
    sortBy?: string,
    sortOrder?: string
  ) {
    try {
      // Validate requesting user
      if (!requestingUser) {
        throw new BadRequestException("User information not found");
      }

      const requestingUserRole = requestingUser.role;
      const requestingUserId = requestingUser._id;

      // Determine which user's payment history to fetch
      let targetUserId: string;

      // If admin or subadmin provided a user_id, use it
      if (
        (requestingUserRole === RoleEnum.ADMIN ||
          requestingUserRole === RoleEnum.SUB_ADMIN) &&
        userId
      ) {
        targetUserId = userId;
      } else if (
        requestingUserRole === RoleEnum.ADMIN ||
        requestingUserRole === RoleEnum.SUB_ADMIN
      ) {
        // Admin/subadmin without user_id - fetch all users
        targetUserId = undefined;
      } else {
        // Regular users can only view their own payment history
        targetUserId = requestingUserId;
      }

      // Build query for subscriptions
      const subscriptionQuery: any = {};

      if (targetUserId) {
        subscriptionQuery.user_id = new Types.ObjectId(targetUserId);
      }

      // Filter by role if provided
      if (userRole) {
        const roleMap = {
          USER: "customer",
          VENDOR: "vendor",
        };
        subscriptionQuery.type = { $regex: roleMap[userRole], $options: "i" };
      }

      // Get subscriptions
      const subscriptions = await this.subscriptionModel
        .find(subscriptionQuery)
        .populate("user_id", "email first_name last_name role")
        .exec();

      if (subscriptions.length === 0) {
        return {
          success: true,
          message: "Payment history retrieved successfully",
          data: [],
          pagination: {
            page,
            limit,
            total: 0,
            total_pages: 0,
          },
        };
      }

      // Get all invoices from Stripe for the subscriptions
      const allInvoices: any[] = [];

      for (const subscription of subscriptions) {
        try {
          // Get invoices for this subscription
          const stripeInvoices = await this.stripeService
            .getStripe()
            .invoices.list({
              subscription: subscription.sub_id,
              limit: 100, // Get all invoices for this subscription
            });

          for (const invoice of stripeInvoices.data) {
            // Get plan details from the invoice line item (historical price_id)
            // Extract price ID from invoice line items for accurate historical plan name
            const lineItem: any = invoice.lines?.data[0];
            const invoicePriceId =
              lineItem?.price?.id ||
              lineItem?.pricing?.price_details?.price ||
              subscription.price_id; // Fallback to current subscription price_id

            const plan = await this.planModel
              .findOne({ price_id: invoicePriceId })
              .exec();

            const user = subscription.user_id as any;
            const invoiceData = invoice as any;

            // Convert timestamps to ISO format for consistency between API and CSV
            const createdIso = new Date(invoice.created * 1000).toISOString();
            const paidIso = invoice.status_transitions?.paid_at
              ? new Date(
                  invoice.status_transitions.paid_at * 1000
                ).toISOString()
              : null;
            const periodStartIso = invoice.lines?.data[0]?.period?.start
              ? new Date(
                  invoice.lines.data[0].period.start * 1000
                ).toISOString()
              : null;
            const periodEndIso = invoice.lines?.data[0]?.period?.end
              ? new Date(invoice.lines.data[0].period.end * 1000).toISOString()
              : null;

            allInvoices.push({
              invoice_id: invoice.id,
              invoice_number: invoice.number || "N/A",
              status: invoice.status,
              amount_paid: invoice.amount_paid,
              currency: invoice.currency,
              created_at: createdIso,
              paid_at: paidIso,
              subscription_id: invoiceData.subscription as string,
              plan_name: plan?.name || "Unknown Plan",
              period_start: periodStartIso,
              period_end: periodEndIso,
              hosted_invoice_url: invoice.hosted_invoice_url,
              invoice_pdf: invoice.invoice_pdf,
              payment_method: await this.getPaymentMethodDetails(invoice),
              user: {
                user_id: user._id.toString(),
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                role: user.role,
              },
            });
          }
        } catch (error) {
          this.logger.error(
            `Error fetching invoices for subscription ${subscription.sub_id}: ${error.message}`
          );
          // Continue with other subscriptions
        }
      }

      // Apply search and filters
      let filteredInvoices = allInvoices;

      // Search filter
      if (search && search.trim()) {
        const searchTerm = search.trim().toLowerCase();
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return (
            invoice.invoice_number?.toLowerCase().includes(searchTerm) ||
            invoice.plan_name?.toLowerCase().includes(searchTerm) ||
            invoice.user?.email?.toLowerCase().includes(searchTerm) ||
            invoice.user?.first_name?.toLowerCase().includes(searchTerm) ||
            invoice.user?.last_name?.toLowerCase().includes(searchTerm)
          );
        });
      }

      // Status filter
      if (status) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.status === status;
        });
      }

      // Amount filters
      if (minAmount !== undefined) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.amount_paid >= minAmount;
        });
      }

      if (maxAmount !== undefined) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.amount_paid <= maxAmount;
        });
      }

      // Currency filter
      if (currency) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.currency?.toLowerCase() === currency.toLowerCase();
        });
      }

      // Date filters
      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return new Date(invoice.created_at) >= fromDate;
        });
      }

      if (dateTo) {
        const toDate = new Date(dateTo);
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return new Date(invoice.created_at) <= toDate;
        });
      }

      // Sort invoices based on sort_by and sort_order parameters
      const sortField = sortBy || "created_at";
      const sortDirection = sortOrder || "desc";

      filteredInvoices.sort((a, b) => {
        let aValue: any;
        let bValue: any;

        switch (sortField) {
          case "amount_paid":
            aValue = a.amount_paid || 0;
            bValue = b.amount_paid || 0;
            break;
          case "paid_at":
            aValue = a.paid_at
              ? new Date(a.paid_at).getTime()
              : Number.MIN_SAFE_INTEGER;
            bValue = b.paid_at
              ? new Date(b.paid_at).getTime()
              : Number.MIN_SAFE_INTEGER;
            break;
          case "plan_name":
            aValue = (a.plan_name || "").toLowerCase();
            bValue = (b.plan_name || "").toLowerCase();
            break;
          case "created_at":
          default:
            aValue = new Date(a.created_at).getTime();
            bValue = new Date(b.created_at).getTime();
            break;
        }

        // Compare values
        if (aValue < bValue) {
          return sortDirection === "asc" ? -1 : 1;
        }
        if (aValue > bValue) {
          return sortDirection === "asc" ? 1 : -1;
        }
        return 0;
      });

      // Pagination
      const total = filteredInvoices.length;
      const totalPages = Math.ceil(total / limit);
      const skip = (page - 1) * limit;
      const paginatedInvoices = filteredInvoices.slice(skip, skip + limit);

      return {
        success: true,
        message: "Payment history retrieved successfully",
        data: paginatedInvoices,
        pagination: {
          page,
          limit,
          total,
          total_pages: totalPages,
        },
      };
    } catch (error) {
      this.logger.error(
        `Error fetching payment history: ${error.message}`,
        error.stack
      );
      throw new BadRequestException(
        "Failed to fetch payment history. Please try again later."
      );
    }
  }

  /**
   * Export payment history to CSV format
   * @param userId - User ID to fetch payment history for
   * @param userRole - User role filter
   * @param requestingUser - The user making the request
   * @param search - Search term
   * @param status - Payment status filter
   * @param minAmount - Minimum amount filter
   * @param maxAmount - Maximum amount filter
   * @param currency - Currency filter
   * @param dateFrom - Date from filter
   * @param dateTo - Date to filter
   * @returns CSV string
   */
  async exportPaymentHistoryCsv(
    userId: string | undefined,
    userRole: string | undefined,
    requestingUser: any,
    search?: string,
    status?: string,
    minAmount?: number,
    maxAmount?: number,
    currency?: string,
    dateFrom?: string,
    dateTo?: string
  ): Promise<string> {
    try {
      // Validate requesting user
      if (!requestingUser) {
        throw new BadRequestException("User information not found");
      }

      const requestingUserRole = requestingUser.role;
      const requestingUserId = requestingUser._id;

      // Determine which user's payment history to fetch
      let targetUserId: string;

      // If admin or subadmin provided a user_id, use it
      if (
        (requestingUserRole === RoleEnum.ADMIN ||
          requestingUserRole === RoleEnum.SUB_ADMIN) &&
        userId
      ) {
        targetUserId = userId;
      } else if (
        requestingUserRole === RoleEnum.ADMIN ||
        requestingUserRole === RoleEnum.SUB_ADMIN
      ) {
        // Admin/subadmin without user_id - fetch all users
        targetUserId = undefined;
      } else {
        // Regular users can only view their own payment history
        targetUserId = requestingUserId;
      }

      // Build query for subscriptions
      const subscriptionQuery: any = {};

      if (targetUserId) {
        subscriptionQuery.user_id = new Types.ObjectId(targetUserId);
      }

      // Filter by role if provided
      if (userRole) {
        const roleMap = {
          USER: "customer",
          VENDOR: "vendor",
        };
        subscriptionQuery.type = { $regex: roleMap[userRole], $options: "i" };
      }

      // Get subscriptions
      const subscriptions = await this.subscriptionModel
        .find(subscriptionQuery)
        .populate("user_id", "email first_name last_name role")
        .exec();

      if (subscriptions.length === 0) {
        // Return CSV with headers only
        return this.generateCsvHeader();
      }

      // Get all invoices from Stripe for the subscriptions
      const allInvoices: any[] = [];

      for (const subscription of subscriptions) {
        try {
          // Get invoices for this subscription
          const stripeInvoices = await this.stripeService
            .getStripe()
            .invoices.list({
              subscription: subscription.sub_id,
              limit: 100, // Get all invoices for this subscription
            });

          for (const invoice of stripeInvoices.data) {
            // Get plan details from the invoice line item (historical price_id)
            // Extract price ID from invoice line items for accurate historical plan name
            const lineItem: any = invoice.lines?.data[0];
            const invoicePriceId =
              lineItem?.price?.id ||
              lineItem?.pricing?.price_details?.price ||
              subscription.price_id; // Fallback to current subscription price_id

            const plan = await this.planModel
              .findOne({ price_id: invoicePriceId })
              .exec();

            const user = subscription.user_id as any;
            const invoiceData = invoice as any;

            // Convert timestamps to ISO format for consistency between API and CSV
            const createdIso = new Date(invoice.created * 1000).toISOString();
            const paidIso = invoice.status_transitions?.paid_at
              ? new Date(
                  invoice.status_transitions.paid_at * 1000
                ).toISOString()
              : null;
            const periodStartIso = invoice.lines?.data[0]?.period?.start
              ? new Date(
                  invoice.lines.data[0].period.start * 1000
                ).toISOString()
              : null;
            const periodEndIso = invoice.lines?.data[0]?.period?.end
              ? new Date(invoice.lines.data[0].period.end * 1000).toISOString()
              : null;

            allInvoices.push({
              invoice_id: invoice.id,
              invoice_number: invoice.number || "N/A",
              status: invoice.status,
              amount_paid: invoice.amount_paid,
              currency: invoice.currency,
              created_at: createdIso,
              paid_at: paidIso,
              subscription_id: invoiceData.subscription as string,
              plan_name: plan?.name || "Unknown Plan",
              period_start: periodStartIso,
              period_end: periodEndIso,
              hosted_invoice_url: invoice.hosted_invoice_url,
              invoice_pdf: invoice.invoice_pdf,
              payment_method: await this.getPaymentMethodDetails(invoice),
              user: {
                user_id: user._id.toString(),
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                role: user.role,
              },
            });
          }
        } catch (error) {
          this.logger.error(
            `Error fetching invoices for subscription ${subscription.sub_id}: ${error.message}`
          );
          // Continue with other subscriptions
        }
      }

      // Apply search and filters (same logic as getPaymentHistory)
      let filteredInvoices = allInvoices;

      // Search filter
      if (search && search.trim()) {
        const searchTerm = search.trim().toLowerCase();
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return (
            invoice.invoice_number?.toLowerCase().includes(searchTerm) ||
            invoice.plan_name?.toLowerCase().includes(searchTerm) ||
            invoice.user?.email?.toLowerCase().includes(searchTerm) ||
            invoice.user?.first_name?.toLowerCase().includes(searchTerm) ||
            invoice.user?.last_name?.toLowerCase().includes(searchTerm)
          );
        });
      }

      // Status filter
      if (status) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.status === status;
        });
      }

      // Amount filters
      if (minAmount !== undefined) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.amount_paid >= minAmount;
        });
      }

      if (maxAmount !== undefined) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.amount_paid <= maxAmount;
        });
      }

      // Currency filter
      if (currency) {
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return invoice.currency?.toLowerCase() === currency.toLowerCase();
        });
      }

      // Date filters
      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return new Date(invoice.created_at) >= fromDate;
        });
      }

      if (dateTo) {
        const toDate = new Date(dateTo);
        filteredInvoices = filteredInvoices.filter((invoice) => {
          return new Date(invoice.created_at) <= toDate;
        });
      }

      // Sort by created_at descending (newest first)
      filteredInvoices.sort((a, b) => {
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });

      // Generate CSV
      return this.generateCsvData(filteredInvoices);
    } catch (error) {
      this.logger.error(
        `Error exporting payment history to CSV: ${error.message}`,
        error.stack
      );
      throw new BadRequestException(
        "Failed to export payment history. Please try again later."
      );
    }
  }

  /**
   * Generate CSV header row
   */
  private generateCsvHeader(): string {
    return (
      [
        "Invoice ID",
        "Invoice Number",
        "Status",
        "Amount Paid (Dollars)",
        "Currency",
        "Payment Method",
        "Paid At",
        "Plan Name",
        "Period Start",
        "Period End",
        "User ID",
        "User Email",
        "User First Name",
        "User Last Name",
        "User Role",
        "Hosted Invoice URL",
        "Invoice PDF URL",
      ].join(",") + "\n"
    );
  }

  /**
   * Convert UTC date to Eastern Time (America/New_York) and return as ISO string
   * This ensures API and CSV show the same date
   */
  private convertToEasternTime(
    dateString: string | null | undefined
  ): string | null {
    if (!dateString) {
      return null;
    }

    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) {
        return null;
      }

      // Convert to America/New_York timezone
      const timeZone = "America/New_York";
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });

      const parts = formatter.formatToParts(date);
      const year = parts.find((p) => p.type === "year")?.value;
      const month = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      const hour = parts.find((p) => p.type === "hour")?.value;
      const minute = parts.find((p) => p.type === "minute")?.value;
      const second = parts.find((p) => p.type === "second")?.value;

      if (!year || !month || !day || !hour || !minute || !second) {
        return dateString; // Return original if conversion fails
      }

      // Create ISO string in Eastern Time (but as UTC for consistency)
      // Format: YYYY-MM-DDTHH:mm:ss.sssZ
      return `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`;
    } catch (error) {
      return dateString; // Return original if conversion fails
    }
  }

  /**
   * Format date to "MM/DD/YYYY HH:MM:SS AM/PM" format with correct timezone
   * Converts UTC dates to America/New_York (Eastern Time) timezone
   */
  private formatDateForCsv(dateString: string | null | undefined): string {
    if (!dateString) {
      return "";
    }

    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) {
        return "";
      }

      // Convert to America/New_York timezone (Eastern Time - handles DST automatically)
      const timeZone = "America/New_York";

      // Use Intl.DateTimeFormat to get properly formatted parts in the target timezone
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      });

      const parts = formatter.formatToParts(date);

      // Extract values from parts
      const year = parts.find((p) => p.type === "year")?.value;
      const month = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      const hour = parts.find((p) => p.type === "hour")?.value;
      const minute = parts.find((p) => p.type === "minute")?.value;
      const second = parts.find((p) => p.type === "second")?.value;
      const dayPeriod = parts.find((p) => p.type === "dayPeriod")?.value;

      // If any required part is missing, fall back to UTC formatting
      if (
        !year ||
        !month ||
        !day ||
        !hour ||
        !minute ||
        !second ||
        !dayPeriod
      ) {
        throw new Error(
          "Failed to extract all date parts from timezone conversion"
        );
      }

      // Format: MM/DD/YYYY HH:MM:SS AM/PM (e.g., "11/03/2025 04:25:30 PM")
      return `${month}/${day}/${year} ${hour}:${minute}:${second} ${dayPeriod.toUpperCase()}`;
    } catch (error) {
      // Fallback to UTC formatting if timezone conversion fails
      this.logger.warn(
        `Failed to format date with timezone conversion, using UTC fallback: ${error.message}`
      );

      try {
        const date = new Date(dateString);
        const month = (date.getUTCMonth() + 1).toString().padStart(2, "0");
        const day = date.getUTCDate().toString().padStart(2, "0");
        const year = date.getUTCFullYear();

        let hours = date.getUTCHours();
        const minutes = date.getUTCMinutes().toString().padStart(2, "0");
        const seconds = date.getUTCSeconds().toString().padStart(2, "0");
        const ampm = hours >= 12 ? "PM" : "AM";
        hours = hours % 12;
        hours = hours ? hours : 12; // 0 should be 12
        const hoursFormatted = hours.toString().padStart(2, "0");

        // Format: MM/DD/YYYY HH:MM:SS AM/PM
        return `${month}/${day}/${year} ${hoursFormatted}:${minutes}:${seconds} ${ampm}`;
      } catch (fallbackError) {
        this.logger.error(
          `Failed to format date even with UTC fallback: ${fallbackError.message}`
        );
        return "";
      }
    }
  }

  /**
   * Format date to "Nov 04, 2025, 10:37 AM" format
   * Converts UTC dates to IST (Asia/Kolkata) timezone to match frontend display
   */
  private formatDateForCsvReadable(
    dateString: string | null | undefined
  ): string {
    if (!dateString) {
      return "";
    }

    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) {
        return "";
      }

      // Convert to Asia/Kolkata timezone (IST - UTC+5:30) to match frontend
      const timeZone = "Asia/Kolkata";

      // Use Intl.DateTimeFormat to get properly formatted parts in the target timezone
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone,
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });

      const parts = formatter.formatToParts(date);

      // Extract values from parts
      const year = parts.find((p) => p.type === "year")?.value;
      const month = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      const hour = parts.find((p) => p.type === "hour")?.value;
      const minute = parts.find((p) => p.type === "minute")?.value;
      const dayPeriod = parts.find((p) => p.type === "dayPeriod")?.value;

      // If any required part is missing, fall back to UTC formatting
      if (!year || !month || !day || !hour || !minute || !dayPeriod) {
        throw new Error(
          "Failed to extract all date parts from timezone conversion"
        );
      }

      // Format: "Nov 04, 2025, 10:37 AM"
      return `${month} ${day}, ${year}, ${hour}:${minute} ${dayPeriod.toUpperCase()}`;
    } catch (error) {
      // Fallback to UTC formatting if timezone conversion fails
      this.logger.warn(
        `Failed to format date with timezone conversion, using UTC fallback: ${error.message}`
      );

      try {
        const date = new Date(dateString);
        const monthNames = [
          "Jan",
          "Feb",
          "Mar",
          "Apr",
          "May",
          "Jun",
          "Jul",
          "Aug",
          "Sep",
          "Oct",
          "Nov",
          "Dec",
        ];
        const month = monthNames[date.getUTCMonth()];
        const day = date.getUTCDate().toString().padStart(2, "0");
        const year = date.getUTCFullYear();

        let hours = date.getUTCHours();
        const minutes = date.getUTCMinutes().toString().padStart(2, "0");
        const ampm = hours >= 12 ? "PM" : "AM";
        hours = hours % 12;
        hours = hours ? hours : 12; // 0 should be 12

        // Format: "Nov 04, 2025, 10:37 AM"
        return `${month} ${day}, ${year}, ${hours}:${minutes} ${ampm}`;
      } catch (fallbackError) {
        this.logger.error(
          `Failed to format date even with UTC fallback: ${fallbackError.message}`
        );
        return "";
      }
    }
  }

  /**
   * Format payment method type for display
   */
  private formatPaymentMethodType(paymentMethod: any): string {
    if (!paymentMethod || !paymentMethod.type) {
      return "";
    }

    const type = paymentMethod.type.toLowerCase();
    const typeMap: Record<string, string> = {
      card: "Card",
      us_bank_account: "Bank Account",
      sepa_debit: "SEPA Debit",
      ideal: "iDEAL",
      sofort: "Sofort",
      bancontact: "Bancontact",
      giropay: "Giropay",
      eps: "EPS",
      p24: "Przelewy24",
      alipay: "Alipay",
      wechat_pay: "WeChat Pay",
      paypal: "PayPal",
      link: "Link",
      cashapp: "Cash App",
      customer_balance: "Customer Balance",
    };

    return typeMap[type] || type.charAt(0).toUpperCase() + type.slice(1);
  }

  /**
   * Format user role for display (customer or Vendor)
   */
  private formatUserRole(role: string | null | undefined): string {
    if (!role) {
      return "";
    }

    const roleUpper = role.toUpperCase();
    if (roleUpper === "USER") {
      return "customer";
    } else if (roleUpper === "VENDOR") {
      return "Vendor";
    }

    return role;
  }

  /**
   * Create clickable hyperlink for CSV export
   * Uses HYPERLINK formula that works in LibreOffice Calc and Excel
   * LibreOffice uses semicolons (;) as formula separators, Excel uses commas (,)
   * We use semicolons for LibreOffice compatibility - Excel can also interpret it
   */
  // private createHyperlink(
  //   url: string | null | undefined,
  //   linkText: string
  // ): string {
  //   if (!url) {
  //     return "";
  //   }

  //   // Escape quotes in URL and link text by doubling them (CSV/Excel style)
  //   const escapedUrl = url.replace(/"/g, '""');
  //   const escapedLinkText = linkText.replace(/"/g, '""');

  //   // Use HYPERLINK formula with semicolons for LibreOffice Calc compatibility
  //   // Format: =HYPERLINK("url";"display_text")
  //   // LibreOffice uses semicolons, Excel can also interpret this format
  //   return `=HYPERLINK("${escapedUrl}";"${escapedLinkText}")`;
  // }

  private createHyperlink(
    url: string | null | undefined,
    linkText: string
  ): string {
    if (!url) {
      return "";
    }

    // For CSV files, return plain URL instead of HYPERLINK formula
    // Plain URLs are automatically clickable in Excel, LibreOffice, Google Sheets, and most CSV readers
    // This avoids #ERROR! issues and formulas being displayed as text
    return url;
  }

  /**
   * Generate CSV data rows
   */
  private generateCsvData(invoices: any[]): string {
    const header = this.generateCsvHeader();
    const rows = invoices.map((invoice) => {
      const amountInDollars = (invoice.amount_paid / 100).toFixed(2);
      const paymentMethodType = this.formatPaymentMethodType(
        invoice.payment_method
      );
      const userRole = this.formatUserRole(invoice.user?.role);
      const hostedInvoiceLink = this.createHyperlink(
        invoice.hosted_invoice_url,
        "View Invoice"
      );
      const invoicePdfLink = this.createHyperlink(
        invoice.invoice_pdf,
        "Download PDF"
      );

      return [
        this.escapeCsvField(invoice.invoice_id),
        this.escapeCsvField(invoice.invoice_number),
        this.escapeCsvField(invoice.status),
        amountInDollars,
        this.escapeCsvField(invoice.currency),
        this.escapeCsvField(paymentMethodType),
        this.escapeCsvField(this.formatDateForCsvReadable(invoice.paid_at)),
        this.escapeCsvField(invoice.plan_name),
        this.escapeCsvField(
          this.formatDateForCsvReadable(invoice.period_start)
        ),
        this.escapeCsvField(this.formatDateForCsvReadable(invoice.period_end)),
        this.escapeCsvField(invoice.user?.user_id || ""),
        this.escapeCsvField(invoice.user?.email || ""),
        this.escapeCsvField(invoice.user?.first_name || ""),
        this.escapeCsvField(invoice.user?.last_name || ""),
        this.escapeCsvField(userRole),
        this.escapeCsvField(hostedInvoiceLink),
        this.escapeCsvField(invoicePdfLink),
      ].join(",");
    });

    return header + rows.join("\n");
  }

  /**
   * Escape CSV field to handle commas, quotes, and newlines
   * Special handling for formulas (starting with =)
   * Formulas should NOT be wrapped in quotes so LibreOffice/Excel can interpret them
   * Commas inside HYPERLINK formula parameters are safe because they're inside quoted strings
   */
  private escapeCsvField(field: string): string {
    if (field === null || field === undefined) {
      return "";
    }

    const stringField = String(field);

    // Formulas starting with = should NEVER be wrapped in quotes
    // This allows LibreOffice Calc and Excel to interpret HYPERLINK formulas
    // Commas inside the formula are safe because they're inside quoted parameters
    if (stringField.startsWith("=")) {
      return stringField;
    }

    // If field contains comma, quote, or newline, wrap in quotes and escape quotes
    if (
      stringField.includes(",") ||
      stringField.includes('"') ||
      stringField.includes("\n") ||
      stringField.includes("\r")
    ) {
      return '"' + stringField.replace(/"/g, '""') + '"';
    }

    return stringField;
  }

  /**
   * Get payment method details for an invoice
   * @param invoice - Stripe invoice object
   * @returns Payment method details or null
   */
  /**
   * Extract payment method ID from invoice with multiple fallback options
   * Public method for use in webhooks and other services
   * @param invoice Stripe invoice object
   * @returns Payment method ID or null
   */
  async getPaymentMethodIdFromInvoice(invoice: any): Promise<string | null> {
    let paymentMethodId: string | null = null;

    // Try to get payment method from payment_intent first
    if (invoice.payment_intent) {
      try {
        const paymentIntent = await this.stripeService
          .getStripe()
          .paymentIntents.retrieve(invoice.payment_intent as string);

        if (paymentIntent.payment_method) {
          paymentMethodId = paymentIntent.payment_method as string;
          this.logger.log(
            `Payment method found from payment_intent: ${paymentMethodId}`
          );
          return paymentMethodId;
        }
      } catch (error) {
        this.logger.warn(
          `Failed to retrieve payment intent ${invoice.payment_intent}: ${error.message}`
        );
      }
    }

    // If payment_intent doesn't have payment_method, try to get from invoice directly
    if (!paymentMethodId && invoice.payment_method) {
      paymentMethodId = invoice.payment_method as string;
      this.logger.log(
        `Payment method found from invoice.payment_method: ${paymentMethodId}`
      );
      return paymentMethodId;
    }

    // If still no payment method, try to get from default payment method of customer
    if (!paymentMethodId && invoice.customer) {
      try {
        const customer = await this.stripeService
          .getStripe()
          .customers.retrieve(invoice.customer as string);

        if ((customer as any).invoice_settings?.default_payment_method) {
          paymentMethodId = (customer as any).invoice_settings
            .default_payment_method;
          this.logger.log(
            `Payment method found from customer default: ${paymentMethodId}`
          );
          return paymentMethodId;
        }
      } catch (error) {
        this.logger.warn(
          `Failed to retrieve customer ${invoice.customer}: ${error.message}`
        );
      }
    }

    if (!paymentMethodId) {
      this.logger.warn(`No payment method found for invoice ${invoice.id}`);
    }

    return paymentMethodId;
  }

  private async getPaymentMethodDetails(invoice: any): Promise<any> {
    try {
      const paymentMethodId = await this.getPaymentMethodIdFromInvoice(invoice);

      if (!paymentMethodId) {
        return null;
      }

      const paymentMethod = await this.stripeService
        .getStripe()
        .paymentMethods.retrieve(paymentMethodId);

      return {
        id: paymentMethod.id,
        type: paymentMethod.type,
        card: paymentMethod.card
          ? {
              brand: paymentMethod.card.brand,
              last4: paymentMethod.card.last4,
              exp_month: paymentMethod.card.exp_month,
              exp_year: paymentMethod.card.exp_year,
              funding: paymentMethod.card.funding,
              country: paymentMethod.card.country,
            }
          : null,
        bank_account: paymentMethod.us_bank_account
          ? {
              bank_name: paymentMethod.us_bank_account.bank_name,
              last4: paymentMethod.us_bank_account.last4,
              account_holder_type:
                paymentMethod.us_bank_account.account_holder_type,
              account_type: paymentMethod.us_bank_account.account_type,
              routing_number: paymentMethod.us_bank_account.routing_number,
            }
          : null,
        billing_details: paymentMethod.billing_details
          ? {
              name: paymentMethod.billing_details.name,
              email: paymentMethod.billing_details.email,
              phone: paymentMethod.billing_details.phone,
              address: paymentMethod.billing_details.address
                ? {
                    line1: paymentMethod.billing_details.address.line1,
                    line2: paymentMethod.billing_details.address.line2,
                    city: paymentMethod.billing_details.address.city,
                    state: paymentMethod.billing_details.address.state,
                    postal_code:
                      paymentMethod.billing_details.address.postal_code,
                    country: paymentMethod.billing_details.address.country,
                  }
                : null,
            }
          : null,
      };
    } catch (error) {
      this.logger.warn(
        `Could not fetch payment method details for invoice ${invoice.id}: ${error.message}`
      );
      return null;
    }
  }
}
