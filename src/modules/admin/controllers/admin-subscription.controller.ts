import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  Req,
  Res,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { Request, Response } from "express";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { SubscriptionHistoryService } from "../services/subscription-history.service";
import { JwtAuthGuard } from "../../../common/guards/jwt.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { RoleEnum } from "../../../common/constants/roles.constant";
import { User } from "../../../common/decorators/user.decorator";
import { JWTUserPayload } from "../../../common/types/jwt.types";
import { ResponseInterceptor } from "../../../common/interceptors/response.interceptor";
import { ErrorResponseInterceptor } from "../../../common/interceptors/error-response.interceptor";
import {
  SubscriptionHistoryListDto,
  SubscriptionHistoryListResponseDto,
  CustomerSubscriptionHistoryDto,
  AdminSubscriptionManagementDto,
  AdminSubscriptionManagementResponseDto,
  SubscriptionStatsDto,
  SubscriptionHistoryExportDto,
} from "../dto/subscription-history.dto";

@ApiTags("Admin Subscription Management")
@ApiBearerAuth()
@Controller("admin/subscriptions")
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
export class AdminSubscriptionController {
  constructor(
    private readonly subscriptionHistoryService: SubscriptionHistoryService
  ) {}

  @Get("history")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get subscription history with filtering and pagination",
    description:
      "Retrieve paginated subscription history with comprehensive filtering options for admin management.",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription history retrieved successfully",
    type: SubscriptionHistoryListResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid parameters",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async getSubscriptionHistory(
    @Query() filters: SubscriptionHistoryListDto
  ): Promise<SubscriptionHistoryListResponseDto> {
    return this.subscriptionHistoryService.getSubscriptionHistory(filters);
  }

  @Get("customers/:customerId/history")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get subscription history for a specific customer",
    description:
      "Retrieve subscription history for a specific customer with filtering options.",
  })
  @ApiParam({
    name: "customerId",
    description: "Customer ID (MongoDB ObjectId)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Customer subscription history retrieved successfully",
    type: SubscriptionHistoryListResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Customer not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async getCustomerSubscriptionHistory(
    @Param("customerId") customerId: string,
    @Query() filters: CustomerSubscriptionHistoryDto
  ): Promise<SubscriptionHistoryListResponseDto> {
    return this.subscriptionHistoryService.getCustomerSubscriptionHistory(
      customerId,
      filters
    );
  }

  @Get("subscription/:subscriptionId/history")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get subscription history for a specific subscription",
    description:
      "Retrieve subscription history for a specific subscription ID.",
  })
  @ApiParam({
    name: "subscriptionId",
    description: "Subscription ID",
    example: "sub_1234567890",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription history retrieved successfully",
    type: SubscriptionHistoryListResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Subscription not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async getSubscriptionHistoryById(
    @Param("subscriptionId") subscriptionId: string,
    @Query() filters: Omit<SubscriptionHistoryListDto, "subscription_id">
  ): Promise<SubscriptionHistoryListResponseDto> {
    return this.subscriptionHistoryService.getSubscriptionHistoryById(
      subscriptionId,
      filters
    );
  }

  @Patch("subscription/:subscriptionId/manage")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Manage subscription (cancel, pause, resume, upgrade, downgrade, extend, refund)",
    description:
      "Perform administrative actions on subscriptions including cancellation, pausing, resuming, upgrades, downgrades, extensions, and refunds.",
  })
  @ApiParam({
    name: "subscriptionId",
    description: "Subscription ID",
    example: "sub_1234567890",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription management action completed successfully",
    type: AdminSubscriptionManagementResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid action or missing required parameters",
  })
  @ApiResponse({
    status: 404,
    description: "Subscription not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async manageSubscription(
    @Param("subscriptionId") subscriptionId: string,
    @Body() managementData: AdminSubscriptionManagementDto,
    @User() user: JWTUserPayload,
    @Req() req: Request
  ): Promise<AdminSubscriptionManagementResponseDto> {
    const ipAddress = req.ip || req.connection.remoteAddress;
    const userAgent = req.get("User-Agent");

    return this.subscriptionHistoryService.manageSubscription(
      subscriptionId,
      managementData,
      user._id,
      ipAddress,
      userAgent
    );
  }

  @Get("stats")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get subscription statistics for admin dashboard",
    description:
      "Retrieve comprehensive subscription statistics including revenue, churn rate, renewal rate, and other key metrics.",
  })
  @ApiQuery({
    name: "period",
    required: false,
    type: String,
    description: "Statistics period (7d, 30d, 90d, 1y)",
    example: "30d",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription statistics retrieved successfully",
    type: SubscriptionStatsDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid period parameter",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async getSubscriptionStats(
    @Query("period") period?: string
  ): Promise<SubscriptionStatsDto> {
    return this.subscriptionHistoryService.getSubscriptionStats(period);
  }

  @Get("export/history")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Export subscription history to CSV",
    description:
      "Export subscription history data to CSV format for analysis and reporting. Returns all matching records without pagination.",
  })
  @ApiResponse({
    status: 200,
    description: "Subscription history exported successfully",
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
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async exportSubscriptionHistory(
    @Query() filters: SubscriptionHistoryExportDto,
    @Res() res: Response
  ): Promise<void> {
    try {
      const csvData =
        await this.subscriptionHistoryService.exportSubscriptionHistoryToCsv(
          filters
        );

      // Set headers for CSV download
      const timestamp = new Date().toISOString().split("T")[0];
      const filename = `subscription_history_export_${timestamp}.csv`;

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`
      );
      res.setHeader("Cache-Control", "no-cache");

      res.status(200).send(csvData);
    } catch (error) {
      console.error("Export failed:", error);
      res.status(500).json({
        success: false,
        message: "Failed to export subscription history",
        error: error.message,
      });
    }
  }
}
