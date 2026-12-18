import {
  Injectable,
  ForbiddenException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { RoleEnum } from "../constants/roles.constant";

export interface PlanLimitCheckResult {
  has_access: boolean;
  current_count: number;
  limit: number;
  remaining: number;
  plan_name: string;
  plan_id: string;
  subscription_id: string;
  error_message?: string;
  upgrade_message?: string;
}

export interface UserPlanDetails {
  subscription: SubscriptionDocument;
  plan: PlanDocument;
  limit: number;
  plan_name: string;
  admin_quote_upload_limit?: number | null;
}

@Injectable()
export class PlanLimitService {
  private readonly logger = new Logger(PlanLimitService.name);

  constructor(
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name)
    private planModel: Model<PlanDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>
  ) {}

  /**
   * Get user's plan limit based on their role and subscription
   * @param userId - User ID
   * @param userRole - User role (customer/vendor)
   * @returns Plan limit number or throws exception
   */
  async getUserPlanLimit(userId: string, userRole: RoleEnum): Promise<number> {
    const planDetails = await this.getUserPlanDetails(userId, userRole);
    return planDetails.limit;
  }

  /**
   * Get comprehensive user plan details
   * @param userId - User ID
   * @param userRole - User role (customer/vendor)
   * @returns UserPlanDetails object
   */
  async getUserPlanDetails(
    userId: string,
    userRole: RoleEnum
  ): Promise<UserPlanDetails> {
    // Get user's active subscription
    const subscription = await this.subscriptionModel.findOne({
      user_id: new Types.ObjectId(userId),
      status: { $in: ["active", "trialing"] },
    });

    if (!subscription) {
      this.logger.warn(`No active subscription found for user: ${userId}`);
      throw new ForbiddenException(
        "No active subscription found. Please subscribe to a plan to continue."
      );
    }

    // Get the plan details
    const plan = await this.planModel.findOne({
      price_id: subscription.price_id,
    });

    if (!plan) {
      this.logger.error(
        `Plan not found for price_id: ${subscription.price_id}, user: ${userId}`
      );
      throw new NotFoundException(
        "Subscription plan not found. Please contact support."
      );
    }

    // Determine limit based on user role
    // Use -1 for unlimited, otherwise use the plan limit or 0
    const limit =
      userRole === RoleEnum.VENDOR
        ? (plan.vendor_quote_submissions_count ?? 0)
        : (plan.quote_uploads_count ?? 0);

    // Check for admin-set quote upload limit (only for customers)
    // Add it as a separate field, don't override the plan limit
    let adminQuoteUploadLimit: number | null | undefined = undefined;
    if (userRole === RoleEnum.USER) {
      const user = await this.userModel
        .findById(new Types.ObjectId(userId))
        .select("admin_quote_upload_limit")
        .lean()
        .exec();

      if (user) {
        adminQuoteUploadLimit = user.admin_quote_upload_limit;
        if (
          adminQuoteUploadLimit !== undefined &&
          adminQuoteUploadLimit !== null
        ) {
          this.logger.log(
            `Admin-set quote upload limit found for user: ${userId}, Admin Limit: ${adminQuoteUploadLimit === -1 ? "unlimited" : adminQuoteUploadLimit}, Plan Limit: ${limit === -1 ? "unlimited" : limit}, Plan: ${plan.name}`
          );
        }
      }
    }

    this.logger.log(
      `Retrieved plan details for user: ${userId}, Role: ${userRole}, Plan: ${plan.name}, Limit: ${limit === -1 ? "unlimited" : limit}`
    );

    return {
      subscription,
      plan,
      limit,
      plan_name: plan.name,
      admin_quote_upload_limit: adminQuoteUploadLimit,
    };
  }

  /**
   * Check if user can perform an action based on their plan limit
   * @param userId - User ID
   * @param userRole - User role (customer/vendor)
   * @param currentCount - Current usage count
   * @param actionName - Name of the action (for logging/error messages)
   * @returns PlanLimitCheckResult
   */
  async checkPlanLimit(
    userId: string,
    userRole: RoleEnum,
    currentCount: number,
    actionName: string = "action"
  ): Promise<PlanLimitCheckResult> {
    try {
      const planDetails = await this.getUserPlanDetails(userId, userRole);
      const { subscription, plan, limit, admin_quote_upload_limit } =
        planDetails;

      // Use admin limit if set, otherwise use plan limit (only for quote uploads)
      const effectiveLimit =
        actionName === "quote upload" &&
        userRole === RoleEnum.USER &&
        admin_quote_upload_limit !== undefined &&
        admin_quote_upload_limit !== null
          ? admin_quote_upload_limit
          : limit;

      // If limit is -1, it means unlimited
      const is_unlimited = effectiveLimit === -1;
      const has_access = is_unlimited || currentCount < effectiveLimit;
      const remaining = is_unlimited
        ? -1
        : Math.max(0, effectiveLimit - currentCount);

      if (!has_access) {
        this.logger.warn(
          `User ${userId} exceeded ${actionName} limit: ${currentCount}/${effectiveLimit} on plan: ${plan.name}${admin_quote_upload_limit !== undefined && admin_quote_upload_limit !== null ? " (admin override)" : ""}`
        );
      }

      return {
        has_access,
        current_count: currentCount,
        limit: limit, // Always return plan limit, not effective limit
        remaining,
        plan_name: plan.name,
        plan_id: plan._id.toString(),
        subscription_id: subscription._id.toString(),
        error_message: !has_access
          ? `${actionName} limit reached. Please upgrade your plan.`
          : undefined,
        upgrade_message:
          !has_access && effectiveLimit === 0
            ? `Your current plan does not include ${actionName}. Please upgrade to a paid plan.`
            : !has_access
              ? `Upgrade to a higher plan to increase your ${actionName} limit.`
              : undefined,
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      this.logger.error(`Error checking plan limit for user ${userId}:`, error);
      throw new ForbiddenException(
        "Unable to verify plan limits. Please try again."
      );
    }
  }

  /**
   * Enforce plan limit - throws exception if limit exceeded
   * @param userId - User ID
   * @param userRole - User role (customer/vendor)
   * @param currentCount - Current usage count
   * @param actionName - Name of the action (for error messages)
   * @throws ForbiddenException if limit exceeded
   */
  async enforcePlanLimit(
    userId: string,
    userRole: RoleEnum,
    currentCount: number,
    actionName: string = "action"
  ): Promise<void> {
    const result = await this.checkPlanLimit(
      userId,
      userRole,
      currentCount,
      actionName
    );

    if (!result.has_access) {
      throw new ForbiddenException({
        success: false,
        message: result.error_message,
        current_count: result.current_count,
        limit: result.limit,
        plan_name: result.plan_name,
        upgrade_message: result.upgrade_message,
      });
    }
  }

  /**
   * Get plan limit information without checking current usage
   * Useful for displaying limits to users
   * @param userId - User ID
   * @param userRole - User role (customer/vendor)
   * @returns Plan limit information
   */
  async getPlanLimitInfo(
    userId: string,
    userRole: RoleEnum
  ): Promise<{
    limit: number;
    plan_name: string;
    plan_type: string;
    subscription_status: string;
  }> {
    const planDetails = await this.getUserPlanDetails(userId, userRole);

    return {
      limit: planDetails.limit,
      plan_name: planDetails.plan.name,
      plan_type: planDetails.plan.type,
      subscription_status: planDetails.subscription.status,
    };
  }

  /**
   * Check if user's plan allows a specific feature
   * @param userId - User ID
   * @param userRole - User role (customer/vendor)
   * @param featureName - Name of the feature to check
   * @returns boolean indicating if feature is available
   */
  async hasFeatureAccess(
    userId: string,
    userRole: RoleEnum,
    featureName: string
  ): Promise<boolean> {
    try {
      const planDetails = await this.getUserPlanDetails(userId, userRole);

      // Check if limit > 0 or unlimited (-1)
      // Can be extended to check specific feature flags in plan
      const limit = planDetails.limit;
      const has_access = limit > 0 || limit === -1;

      this.logger.log(
        `Checking ${featureName} access for user ${userId}: ${has_access ? "granted" : "denied"}`
      );

      return has_access;
    } catch (error) {
      this.logger.error(
        `Error checking feature access for user ${userId}:`,
        error
      );
      return false;
    }
  }
}
