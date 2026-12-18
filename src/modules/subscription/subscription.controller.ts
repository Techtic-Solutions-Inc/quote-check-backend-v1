import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  ParseIntPipe,
  BadRequestException,
  Res,
} from "@nestjs/common";
import { Response } from "express";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from "@nestjs/swagger";
import { SubscriptionService } from "./subscription.service";
import { CreatePlanDto } from "./dto/create-plan.dto";
import { UpdatePlanDto } from "./dto/update-plan.dto";
import { PlanResponseDto, PlanListResponseDto } from "./dto/plan-response.dto";
import {
  UpgradeSubscriptionDto,
  DowngradeSubscriptionDto,
  CancelSubscriptionDto,
  SubscriptionResponseDto,
} from "./dto/manage-subscription.dto";
import {
  PaymentMethodDto,
  SetupIntentResponseDto,
  SetDefaultPaymentMethodDto,
  AttachPaymentMethodDto,
  PaymentMethodListResponseDto,
} from "./dto/payment-method.dto";
import { PaginatedResponse } from "../../common/dto/api-response.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";
import { User } from "../../common/decorators/user.decorator";
import { JWTUserPayload } from "@/common/types/jwt.types";

@ApiTags("Subscription Plan Management")
@Controller("admin/subscription-plans")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Roles(RoleEnum.ADMIN)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Create a new subscription plan",
    description:
      "Create a new subscription plan. Note: Only one free plan (unit_amount = 0) per user type (customer/vendor) is allowed.",
  })
  @ApiResponse({
    status: 201,
    description: "Plan created successfully",
    type: PlanResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - Invalid input data, plan already exists, or duplicate free plan",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async createPlan(
    @Body() createPlanDto: CreatePlanDto,
  ): Promise<PlanResponseDto> {
    return await this.subscriptionService.createPlan(createPlanDto);
  }

  @Roles(
    RoleEnum.ADMIN,
    RoleEnum.SUB_ADMIN,
    RoleEnum.VENDOR,
    RoleEnum.USER,
    RoleEnum.GUEST,
  )
  @Get()
  @ApiOperation({ summary: "Get all subscription plans with pagination" })
  @ApiQuery({
    name: "page",
    required: false,
    type: Number,
    description: "Page number (default: 1)",
  })
  @ApiQuery({
    name: "limit",
    required: false,
    type: Number,
    description: "Items per page (default: 10)",
  })
  @ApiQuery({
    name: "type",
    required: false,
    enum: ["customer", "vendor"],
    description: "Filter by plan type (customer/vendor)",
  })
  @ApiQuery({
    name: "search",
    required: false,
    type: String,
    description: "Search plans by name",
  })
  @ApiResponse({
    status: 200,
    description: "Plans retrieved successfully",
    type: PaginatedResponse,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async getAllPlans(
    @Query("page", new ParseIntPipe({ optional: true })) page: number = 1,
    @Query("limit", new ParseIntPipe({ optional: true })) limit: number = 10,
    @Query("type") type?: "customer" | "vendor",
    @Query("search") search?: string,
  ): Promise<PaginatedResponse<PlanResponseDto>> {
    return await this.subscriptionService.getAllPlans(
      page,
      limit,
      type,
      search,
    );
  }

  @Roles(
    RoleEnum.ADMIN,
    RoleEnum.SUB_ADMIN,
    RoleEnum.VENDOR,
    RoleEnum.USER,
    RoleEnum.GUEST,
  )
  @Get("type/:type")
  @ApiOperation({ summary: "Get plans by type" })
  @ApiParam({
    name: "type",
    description: "Plan type (customer/vendor)",
    enum: ["customer", "vendor"],
    example: "customer",
  })
  @ApiResponse({
    status: 200,
    description: "Plans retrieved successfully",
    type: [PlanResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async getPlansByType(
    @Param("type") type: "customer" | "vendor",
  ): Promise<PlanResponseDto[]> {
    return await this.subscriptionService.getPlansByType(type);
  }

  @Roles(
    RoleEnum.ADMIN,
    RoleEnum.SUB_ADMIN,
    RoleEnum.VENDOR,
    RoleEnum.USER,
    RoleEnum.GUEST,
  )
  @Get(":id")
  @ApiOperation({ summary: "Get a specific subscription plan by ID" })
  @ApiParam({
    name: "id",
    description: "Plan ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Plan retrieved successfully",
    type: PlanResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Plan not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async getPlanById(@Param("id") id: string): Promise<PlanResponseDto> {
    return await this.subscriptionService.getPlanById(id);
  }

  @Roles(RoleEnum.ADMIN)
  @Patch(":id")
  @ApiOperation({
    summary: "Update a subscription plan",
    description:
      "Update a subscription plan. Note: Free plans (unit_amount = 0) cannot have their price changed. Only one free plan per user type is allowed.",
  })
  @ApiParam({
    name: "id",
    description: "Plan ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Plan updated successfully",
    type: PlanResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - Invalid input data, attempting to change free plan price, or duplicate free plan",
  })
  @ApiResponse({
    status: 404,
    description: "Plan not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async updatePlan(
    @Param("id") id: string,
    @Body() updatePlanDto: UpdatePlanDto,
  ): Promise<PlanResponseDto> {
    return await this.subscriptionService.updatePlan(id, updatePlanDto);
  }

  @Roles(RoleEnum.ADMIN)
  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Delete a subscription plan" })
  @ApiParam({
    name: "id",
    description: "Plan ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Plan deleted successfully",
    schema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          example: "Plan deleted successfully",
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Plan not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async deletePlan(@Param("id") id: string): Promise<{ message: string }> {
    return await this.subscriptionService.deletePlan(id);
  }

  @Roles(RoleEnum.ADMIN)
  @Get("stats/overview")
  @ApiOperation({ summary: "Get plan statistics overview" })
  @ApiResponse({
    status: 200,
    description: "Plan statistics retrieved successfully",
    schema: {
      type: "object",
      properties: {
        total_plans: { type: "number" },
        customer_plans: { type: "number" },
        vendor_plans: { type: "number" },
        active_plans: { type: "number" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin role required",
  })
  async getPlanStats(): Promise<{
    total_plans: number;
    customer_plans: number;
    vendor_plans: number;
    active_plans: number;
  }> {
    return await this.subscriptionService.getPlanStats();
  }

  // @Patch(":id/toggle-status")
  // @ApiOperation({ summary: "Toggle plan status between ACTIVE and INACTIVE" })
  // @ApiParam({
  //   name: "id",
  //   description: "Plan ID",
  //   example: "507f1f77bcf86cd799439011",
  // })
  // @ApiResponse({
  //   status: 200,
  //   description: "Plan status toggled successfully",
  //   type: PlanResponseDto,
  // })
  // @ApiResponse({
  //   status: 404,
  //   description: "Plan not found",
  // })
  // @ApiResponse({
  //   status: 401,
  //   description: "Unauthorized - Invalid or missing JWT token",
  // })
  // @ApiResponse({
  //   status: 403,
  //   description: "Forbidden - Admin role required",
  // })
  // async togglePlanStatus(@Param("id") id: string): Promise<PlanResponseDto> {
  //   return await this.subscriptionService.togglePlanStatus(id);
  // }
}

// User-facing subscription controller for purchasing plans
@ApiTags("Subscription Purchase")
@Controller("subscription")
export class UserSubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get("plans")
  @ApiOperation({
    summary: "Get available subscription plans (Public)",
    description:
      "Public endpoint to retrieve subscription plans by user type (customer or vendor) with optional monthly/yearly filtering. No authentication required.",
  })
  @ApiQuery({
    name: "type",
    required: true,
    enum: ["customer", "vendor"],
    description: "User type to filter plans",
    example: "customer",
  })
  @ApiQuery({
    name: "interval",
    required: false,
    enum: ["month", "year"],
    description: "Filter plans by billing interval (monthly or yearly)",
    example: "month",
  })
  @ApiResponse({
    status: 200,
    description: "Plans retrieved successfully",
    type: [PlanResponseDto],
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Customer plans retrieved successfully",
        data: [
          {
            _id: "507f1f77bcf86cd799439011",
            name: "Free Plan",
            description: "Basic plan with limited features",
            type: "customer",
            unit_amount: 0,
            unit_amount_decimal: "0.00",
            currency: "usd",
            recurring_interval: "month",
            quote_uploads_count: 5,
            status: "active",
          },
          {
            _id: "507f1f77bcf86cd799439012",
            name: "Premium Plan",
            description: "Full-featured plan",
            type: "customer",
            unit_amount: 2999,
            unit_amount_decimal: "29.99",
            currency: "usd",
            recurring_interval: "month",
            quote_uploads_count: 50,
            status: "active",
          },
        ],
        type: "customer",
        interval: "month",
        timestamp: "2025-10-09T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid type or interval parameter",
  })
  async getPublicPlans(
    @Query("type") type: "customer" | "vendor",
    @Query("interval") interval?: "month" | "year",
  ): Promise<any> {
    // Validate type parameter
    if (!type || !["customer", "vendor"].includes(type)) {
      throw new BadRequestException(
        'Invalid type parameter. Must be either "customer" or "vendor".',
      );
    }

    // Validate interval parameter if provided
    if (interval && !["month", "year"].includes(interval)) {
      throw new BadRequestException(
        'Invalid interval parameter. Must be either "month" or "year".',
      );
    }

    // Map type to role for the service
    const userRole = type === "customer" ? RoleEnum.USER : RoleEnum.VENDOR;
    const plans = await this.subscriptionService.getUserPlans(
      userRole,
      interval,
    );

    const response: any = {
      success: true,
      status_code: 200,
      message: `${type.charAt(0).toUpperCase() + type.slice(1)} plans retrieved successfully`,
      data: plans,
      type,
      timestamp: new Date().toISOString(),
    };

    // Add interval to response if provided
    if (interval) {
      response.interval = interval;
    }

    return response;
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("current")
  @ApiOperation({
    summary: "Get user's current active subscription",
    description:
      "Get current active subscription. For admin and subadmin roles, user_id query parameter is required to specify which user's subscription to retrieve.",
  })
  @ApiQuery({
    name: "user_id",
    required: false,
    description:
      "User ID to fetch subscription for (required for admin/subadmin to view specific user)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Current subscription retrieved successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - user_id is required for admin/subadmin roles",
  })
  @ApiResponse({
    status: 404,
    description: "No active subscription found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  async getCurrentSubscription(
    @User() user: JWTUserPayload,
    @Query("user_id") userId?: string,
  ): Promise<any> {
    // For admin and subadmin, user_id is required
    if (
      (user.role === RoleEnum.ADMIN || user.role === RoleEnum.SUB_ADMIN) &&
      !userId
    ) {
      throw new BadRequestException(
        "user_id query parameter is required for admin and subadmin roles",
      );
    }

    // Determine which user ID to use
    const targetUserId =
      user.role === RoleEnum.ADMIN || user.role === RoleEnum.SUB_ADMIN
        ? userId
        : user._id;

    const subscription =
      await this.subscriptionService.getUserCurrentSubscription(targetUserId);

    if (!subscription) {
      return {
        success: true,
        status_code: 200,
        message: "No active subscription found",
        data: null,
        timestamp: new Date().toISOString(),
      };
    }

    return {
      success: true,
      status_code: 200,
      message: "Current subscription retrieved successfully",
      data: subscription,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Get("plans/product/:productId")
  @ApiOperation({ summary: "Get all prices for a specific product" })
  @ApiParam({
    name: "productId",
    description: "Stripe Product ID",
    example: "prod_1234567890",
  })
  @ApiResponse({
    status: 200,
    description: "Plans retrieved successfully",
    type: [PlanResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - User or Vendor role required",
  })
  async getPlansByProduct(
    @Param("productId") productId: string,
  ): Promise<PlanResponseDto[]> {
    return await this.subscriptionService.getPlansByProduct(productId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("upgrade")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Upgrade subscription to a higher plan",
    description:
      "Upgrade your subscription to a higher-priced plan. Proration will be applied and you'll be charged immediately for the difference.",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription upgraded successfully",
    type: SubscriptionResponseDto,
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Subscription upgraded successfully",
        data: {
          _id: "507f1f77bcf86cd799439011",
          sub_id: "sub_1234567890",
          status: "active",
          price: 2999,
          currency: "usd",
          cancel_at_period_end: false,
          type: "premium",
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - Invalid price ID or new price is not higher than current price",
  })
  @ApiResponse({
    status: 404,
    description: "No active subscription found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async upgradeSubscription(
    @User() user: JWTUserPayload,
    @Body() upgradeDto: UpgradeSubscriptionDto,
  ): Promise<any> {
    const result = await this.subscriptionService.upgradeSubscription(
      user._id,
      upgradeDto.price_id,
    );

    return {
      success: true,
      status_code: 200,
      message: "Subscription upgraded successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("downgrade")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Downgrade subscription to a lower plan",
    description:
      "Downgrade your subscription to a lower-priced plan. Change will take effect at the end of the current billing period.",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription downgraded successfully",
    type: SubscriptionResponseDto,
    schema: {
      example: {
        success: true,
        status_code: 200,
        message:
          "Subscription downgraded successfully. Change will take effect at the end of current period.",
        data: {
          _id: "507f1f77bcf86cd799439011",
          sub_id: "sub_1234567890",
          status: "active",
          price: 999,
          currency: "usd",
          cancel_at_period_end: false,
          type: "basic",
          scheduled_downgrade: {
            price_id: "price_1234567890",
            type: "premium",
            name: "Premium Plan",
          },
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - Invalid price ID or new price is not lower than current price",
  })
  @ApiResponse({
    status: 404,
    description: "No active subscription found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async downgradeSubscription(
    @User() user: JWTUserPayload,
    @Body() downgradeDto: DowngradeSubscriptionDto,
  ): Promise<any> {
    const result = await this.subscriptionService.downgradeSubscription(
      user._id,
      downgradeDto.price_id,
    );

    return {
      success: true,
      status_code: 200,
      message:
        "Subscription downgraded successfully. Change will take effect at the end of current period.",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Cancel subscription at period end",
    description:
      "Cancel your subscription at the end of the current billing period. User retains access until the period ends, then automatically moves to Free Plan. Note: Free plans cannot be canceled as they are the base tier.",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription cancelled successfully",
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Subscription cancelled successfully",
        data: {
          message:
            "Subscription will be cancelled at the end of the current period",
          current_period_end: "2025-11-08T12:00:00.000Z",
          cancel_at_period_end: true,
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Cannot cancel free plan subscription",
  })
  @ApiResponse({
    status: 404,
    description: "No active subscription found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async cancelSubscription(@User() user: JWTUserPayload): Promise<any> {
    const result = await this.subscriptionService.cancelSubscription(user._id);

    return {
      success: true,
      status_code: 200,
      message: "Subscription cancelled successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("cancel-downgrade")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Cancel scheduled downgrade",
    description:
      "Cancel a scheduled downgrade to keep your current plan. This can only be done before the downgrade takes effect at the end of the billing period.",
  })
  @ApiResponse({
    status: 200,
    description: "Scheduled downgrade cancelled successfully",
    type: SubscriptionResponseDto,
    schema: {
      example: {
        success: true,
        status_code: 200,
        message:
          "Your scheduled downgrade has been canceled. You'll continue with your current plan.",
        data: {
          _id: "507f1f77bcf86cd799439011",
          sub_id: "sub_1234567890",
          status: "active",
          price: 2999,
          currency: "usd",
          type: "premium",
          scheduled_downgrade: null,
        },
        timestamp: "2025-10-10T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - No scheduled downgrade found or current plan not found",
  })
  @ApiResponse({
    status: 404,
    description: "Not found - No active subscription found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async cancelScheduledDowngrade(@User() user: JWTUserPayload): Promise<any> {
    const result = await this.subscriptionService.cancelScheduledDowngrade(
      user._id,
    );

    return {
      success: true,
      status_code: 200,
      message:
        "Your scheduled downgrade has been canceled. You'll continue with your current plan.",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("reactivate")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Reactivate a subscription set to cancel at period end",
    description:
      "Reactivate a subscription that was previously set to cancel at the end of the billing period.",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription reactivated successfully",
    type: SubscriptionResponseDto,
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Subscription reactivated successfully",
        data: {
          _id: "507f1f77bcf86cd799439011",
          sub_id: "sub_1234567890",
          status: "active",
          price: 2999,
          currency: "usd",
          cancel_at_period_end: false,
          type: "premium",
          current_period_start: "2025-10-08T12:00:00.000Z",
          current_period_end: "2025-11-08T12:00:00.000Z",
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "No subscription found that is set to cancel at period end",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async reactivateSubscription(@User() user: JWTUserPayload): Promise<any> {
    const result = await this.subscriptionService.reactivateSubscription(
      user._id,
    );

    return {
      success: true,
      status_code: 200,
      message: "Subscription reactivated successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  // ==================== Payment Methods ====================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("payment-methods")
  @ApiOperation({
    summary: "List user's payment methods",
    description:
      "Get all saved payment methods (active and inactive) for the authenticated user, including card details and default payment method. For admin and subadmin roles, user_id query parameter is required to specify which user's payment methods to retrieve.",
  })
  @ApiQuery({
    name: "user_id",
    required: false,
    description:
      "User ID to fetch payment methods for (required for admin/subadmin to view specific user)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Payment methods retrieved successfully",
    type: PaymentMethodListResponseDto,
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Payment methods retrieved successfully",
        data: {
          payment_methods: [
            {
              id: "pm_1234567890",
              type: "card",
              card: {
                brand: "visa",
                last4: "4242",
                exp_month: 12,
                exp_year: 2025,
              },
              is_default: true,
              is_active: true,
            },
            {
              id: "pm_0987654321",
              type: "card",
              card: {
                brand: "mastercard",
                last4: "5555",
                exp_month: 6,
                exp_year: 2024,
              },
              is_default: false,
              is_active: false,
            },
          ],
          default_payment_method_id: "pm_1234567890",
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - No Stripe customer ID found or user_id is required for admin/subadmin roles",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  async listPaymentMethods(
    @User() user: JWTUserPayload,
    @Query("user_id") userId?: string,
  ): Promise<any> {
    // For admin and subadmin, user_id is required
    if (
      (user.role === RoleEnum.ADMIN || user.role === RoleEnum.SUB_ADMIN) &&
      !userId
    ) {
      throw new BadRequestException(
        "user_id query parameter is required for admin and subadmin roles",
      );
    }

    // Determine which user ID to use
    const targetUserId =
      user.role === RoleEnum.ADMIN || user.role === RoleEnum.SUB_ADMIN
        ? userId
        : user._id;

    const result =
      await this.subscriptionService.listPaymentMethods(targetUserId);

    return {
      success: true,
      status_code: 200,
      message: "Payment methods retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("payment-methods/setup-intent")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Create setup intent for adding payment method",
    description:
      "Creates a Stripe setup intent that can be used with Stripe.js to add a new payment method without charging the customer. Use this when you want to collect card details securely on the frontend.",
  })
  @ApiResponse({
    status: 200,
    description: "Setup intent created successfully",
    type: SetupIntentResponseDto,
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Setup intent created successfully",
        data: {
          client_secret: "seti_1234567890_secret_abcdefg",
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - No Stripe customer ID found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async createSetupIntent(@User() user: JWTUserPayload): Promise<any> {
    const result = await this.subscriptionService.createSetupIntent(user._id);

    return {
      success: true,
      status_code: 200,
      message: "Setup intent created successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("payment-methods/attach")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Attach payment method to customer",
    description:
      "Attaches an existing Stripe payment method to the customer and saves it to the database. The payment method should be created on the frontend using Stripe.js first.",
  })
  @ApiResponse({
    status: 200,
    description: "Payment method attached successfully",
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Payment method added successfully and set as default",
        data: {
          message: "Payment method added successfully and set as default",
          payment_method: {
            id: "pm_1234567890",
            type: "card",
            card: {
              brand: "visa",
              last4: "4242",
              exp_month: 12,
              exp_year: 2025,
            },
            is_default: true,
          },
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid payment method ID or already attached",
  })
  @ApiResponse({
    status: 404,
    description: "User not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async attachPaymentMethod(
    @User() user: JWTUserPayload,
    @Body() attachDto: AttachPaymentMethodDto,
  ): Promise<any> {
    const result = await this.subscriptionService.attachPaymentMethod(
      user._id,
      attachDto.payment_method_id,
      attachDto.set_as_default || false,
    );

    return {
      success: true,
      status_code: 200,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Post("payment-methods/:paymentMethodId/set-default")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Set default payment method",
    description:
      "Sets the specified payment method as the default for future subscription payments.",
  })
  @ApiParam({
    name: "paymentMethodId",
    description: "Stripe Payment Method ID",
    example: "pm_1234567890",
  })
  @ApiResponse({
    status: 200,
    description: "Default payment method updated successfully",
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Default payment method updated successfully",
        data: {
          message: "Default payment method updated successfully",
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - Payment method does not belong to user or no Stripe customer ID",
  })
  @ApiResponse({
    status: 404,
    description: "User not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async setDefaultPaymentMethod(
    @User() user: JWTUserPayload,
    @Param("paymentMethodId") paymentMethodId: string,
  ): Promise<any> {
    const result = await this.subscriptionService.setDefaultPaymentMethod(
      user._id,
      paymentMethodId,
    );

    return {
      success: true,
      status_code: 200,
      message: "Default payment method updated successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.USER, RoleEnum.VENDOR)
  @Delete("payment-methods/:paymentMethodId")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Remove payment method",
    description:
      "Removes the specified payment method from the user's account. If it's the default payment method, another available payment method will be automatically set as the new default.",
  })
  @ApiParam({
    name: "paymentMethodId",
    description: "Stripe Payment Method ID",
    example: "pm_1234567890",
  })
  @ApiResponse({
    status: 200,
    description: "Payment method removed successfully",
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Payment method removed successfully",
        data: {
          message: "Payment method removed successfully",
        },
        timestamp: "2025-10-08T12:00:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Payment method does not belong to user",
  })
  @ApiResponse({
    status: 404,
    description: "User not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async removePaymentMethod(
    @User() user: JWTUserPayload,
    @Param("paymentMethodId") paymentMethodId: string,
  ): Promise<any> {
    const result = await this.subscriptionService.removePaymentMethod(
      user._id,
      paymentMethodId,
    );

    return {
      success: true,
      status_code: 200,
      message: "Payment method removed successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @ApiOperation({
    summary: "Get payment history",
    description:
      "Get payment history for users and vendors with search and filter capabilities. Admins and sub-admins can view any user's payment history by providing user_id. Regular users can only view their own payment history.",
  })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER)
  @Get("payment-history")
  @ApiQuery({
    name: "user_id",
    required: false,
    description:
      "User ID to fetch payment history for (required for admin/subadmin to view specific user)",
  })
  @ApiQuery({
    name: "role",
    required: false,
    description: "Filter by user role (USER or VENDOR)",
    enum: ["USER", "VENDOR"],
  })
  @ApiQuery({
    name: "search",
    required: false,
    description:
      "Search term to filter by invoice number, plan name, or user email",
    example: "INV-2024-001",
  })
  @ApiQuery({
    name: "status",
    required: false,
    description: "Filter by payment status",
    enum: ["paid", "open", "void", "uncollectible"],
    example: "paid",
  })
  @ApiQuery({
    name: "min_amount",
    required: false,
    description: "Filter by minimum amount (in cents)",
    example: 1000,
  })
  @ApiQuery({
    name: "max_amount",
    required: false,
    description: "Filter by maximum amount (in cents)",
    example: 5000,
  })
  @ApiQuery({
    name: "currency",
    required: false,
    description: "Filter by currency",
    example: "usd",
  })
  @ApiQuery({
    name: "date_from",
    required: false,
    description: "Filter by date from (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @ApiQuery({
    name: "date_to",
    required: false,
    description: "Filter by date to (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @ApiQuery({
    name: "page",
    required: false,
    description: "Page number for pagination",
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    required: false,
    description: "Number of items per page",
    example: 10,
  })
  @ApiQuery({
    name: "sort_by",
    required: false,
    description: "Sort field (created_at, amount_paid, paid_at, plan_name)",
    example: "created_at",
    enum: ["created_at", "amount_paid", "paid_at", "plan_name"],
  })
  @ApiQuery({
    name: "sort_order",
    required: false,
    description: "Sort order (asc or desc)",
    example: "desc",
    enum: ["asc", "desc"],
  })
  @ApiResponse({
    status: 200,
    description: "Payment history retrieved successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid input data",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  async getPaymentHistory(
    @User() user: JWTUserPayload,
    @Query("user_id") userId?: string,
    @Query("role") role?: string,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("min_amount") minAmount?: number,
    @Query("max_amount") maxAmount?: number,
    @Query("currency") currency?: string,
    @Query("date_from") dateFrom?: string,
    @Query("date_to") dateTo?: string,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("sort_by") sortBy?: string,
    @Query("sort_order") sortOrder?: string,
  ): Promise<any> {
    if (!user) {
      throw new BadRequestException(
        "User information not found. Please ensure you are authenticated.",
      );
    }

    const result = await this.subscriptionService.getPaymentHistory(
      userId,
      role,
      page || 1,
      limit || 10,
      user,
      search,
      status,
      minAmount,
      maxAmount,
      currency,
      dateFrom,
      dateTo,
      sortBy,
      sortOrder,
    );

    return {
      success: result.success,
      status_code: 200,
      message: result.message,
      data: result.data,
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    };
  }

  @ApiOperation({
    summary: "Export payment history to CSV",
    description:
      "Export payment history for users and vendors to CSV format with search and filter capabilities. Admins and sub-admins can export any user's payment history by providing user_id. Regular users can only export their own payment history.",
  })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER)
  @Get("payment-history/export")
  @ApiQuery({
    name: "user_id",
    required: false,
    description:
      "User ID to export payment history for (required for admin/subadmin to export specific user)",
  })
  @ApiQuery({
    name: "role",
    required: false,
    description: "Filter by user role (USER or VENDOR)",
    enum: ["USER", "VENDOR"],
  })
  @ApiQuery({
    name: "search",
    required: false,
    description:
      "Search term to filter by invoice number, plan name, or user email",
    example: "INV-2024-001",
  })
  @ApiQuery({
    name: "status",
    required: false,
    description: "Filter by payment status",
    enum: ["paid", "open", "void", "uncollectible"],
    example: "paid",
  })
  @ApiQuery({
    name: "min_amount",
    required: false,
    description: "Filter by minimum amount (in cents)",
    example: 1000,
  })
  @ApiQuery({
    name: "max_amount",
    required: false,
    description: "Filter by maximum amount (in cents)",
    example: 5000,
  })
  @ApiQuery({
    name: "currency",
    required: false,
    description: "Filter by currency",
    example: "usd",
  })
  @ApiQuery({
    name: "date_from",
    required: false,
    description: "Filter by date from (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @ApiQuery({
    name: "date_to",
    required: false,
    description: "Filter by date to (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @ApiResponse({
    status: 200,
    description: "CSV file downloaded successfully",
    content: {
      "text/csv": {
        schema: {
          type: "string",
          format: "binary",
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid input data",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  async exportPaymentHistoryCsv(
    @User() user: JWTUserPayload,
    @Res() res: Response,
    @Query("user_id") userId?: string,
    @Query("role") role?: string,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("min_amount") minAmount?: number,
    @Query("max_amount") maxAmount?: number,
    @Query("currency") currency?: string,
    @Query("date_from") dateFrom?: string,
    @Query("date_to") dateTo?: string,
  ): Promise<void> {
    if (!user) {
      throw new BadRequestException(
        "User information not found. Please ensure you are authenticated.",
      );
    }

    const csvData = await this.subscriptionService.exportPaymentHistoryCsv(
      userId,
      role,
      user,
      search,
      status,
      minAmount,
      maxAmount,
      currency,
      dateFrom,
      dateTo,
    );

    const timestamp = new Date().toISOString().split("T")[0];
    const filename = `payment-history-${timestamp}.csv`;

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csvData);
  }
}
