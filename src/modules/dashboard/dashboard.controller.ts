import {
  Controller,
  Get,
  UseGuards,
  Query,
  Param,
  BadRequestException,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from "@nestjs/swagger";
import { ServiceCategoryEnum } from "@/common/constants/service-categories.constant";
import { DashboardService } from "./dashboard.service";
import { DashboardKpisResponseDto } from "./dto/dashboard-kpis.dto";
import { DashboardKpisQueryDto } from "./dto/dashboard-kpis-query.dto";
import { QuoteMetricsResponseDto } from "./dto/quote-metrics.dto";
import { UserSplitResponseDto } from "./dto/user-split.dto";
import {
  ServiceCategoryBreakdownResponseDto,
  ServiceCategoryBreakdownQueryDto,
} from "./dto/service-category-breakdown.dto";
import {
  CategoryDrillDownQueryDto,
  CategoryDrillDownResponseDto,
} from "./dto/category-drill-down.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";

@ApiTags("Dashboard")
@Controller("admin/dashboard")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
@ApiBearerAuth()
export class DashboardController {
  constructor(private readonly dashboard_service: DashboardService) {}

  @Get("kpis")
  @ApiOperation({
    summary: "Get Dashboard KPIs",
    description:
      "Fetches comprehensive dashboard KPI data including quote statistics, user statistics (free vs premium), vendor statistics, and revenue snapshots. Only accessible by Super Admin. Supports optional date range filtering.",
  })
  @ApiQuery({
    name: "start_date",
    required: false,
    description: "Start date for filtering KPIs (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @ApiQuery({
    name: "end_date",
    required: false,
    description: "End date for filtering KPIs (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @ApiResponse({
    status: 200,
    description: "Dashboard KPIs fetched successfully",
    type: DashboardKpisResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid date format or parameters",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  async get_dashboard_kpis(
    @Query() query: DashboardKpisQueryDto
  ): Promise<DashboardKpisResponseDto> {
    return this.dashboard_service.get_dashboard_kpis(query);
  }

  @Get("quotes/metrics")
  @ApiOperation({
    summary: "Get Total Quotes Uploaded Metrics",
    description:
      "Fetches total quotes uploaded metrics across different timeframes (today, weekly, monthly, lifetime) and user types (free vs premium). This API provides real-time visibility into platform usage statistics for the Admin Dashboard.",
  })
  @ApiResponse({
    status: 200,
    description: "Quote metrics fetched successfully",
    type: QuoteMetricsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid parameters",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  @ApiResponse({
    status: 500,
    description: "Internal server error",
  })
  async get_quote_metrics(): Promise<QuoteMetricsResponseDto> {
    return this.dashboard_service.get_quote_metrics();
  }

  @Get("users/split")
  @ApiOperation({
    summary: "Get Active Users Split (Free vs Premium)",
    description:
      "Fetches the count of active users split into Free and Premium categories. Only includes users with ACTIVE status (excludes suspended/deleted accounts). Helps monitor adoption trends and measure subscription growth.",
  })
  @ApiResponse({
    status: 200,
    description: "Active users split fetched successfully",
    type: UserSplitResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only admin roles)",
  })
  @ApiResponse({
    status: 500,
    description: "Internal server error - Database or service unavailable",
  })
  async get_active_users_split(): Promise<UserSplitResponseDto> {
    return this.dashboard_service.get_active_users_split();
  }

  @Get("service-categories/breakdown")
  @ApiOperation({
    summary: "Get Service Category Breakdown Data",
    description:
      "Fetches aggregated data on quote volume and average fairness scores per service category. This API provides insights into platform trends and identifies which service types are most active or have specific performance characteristics. Supports optional date range filtering.",
  })
  @ApiQuery({
    name: "start_date",
    required: false,
    description: "Start date for filtering quotes (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @ApiQuery({
    name: "end_date",
    required: false,
    description: "End date for filtering quotes (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @ApiResponse({
    status: 200,
    description: "Service category breakdown data fetched successfully",
    type: ServiceCategoryBreakdownResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid date format or parameters",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only admin roles)",
  })
  @ApiResponse({
    status: 500,
    description: "Internal server error - Database or service unavailable",
  })
  async get_service_category_breakdown(
    @Query() query: ServiceCategoryBreakdownQueryDto
  ): Promise<ServiceCategoryBreakdownResponseDto> {
    return this.dashboard_service.get_service_category_breakdown(query);
  }

  @Get("service-categories/:service_category_id/drill-down")
  @ApiOperation({
    summary: "Get Category-Specific Quotes Drill-Down Data",
    description:
      "Fetches detailed quote information and aggregated metrics for a specific service category. This API allows Super Admins to drill down into analytics for specific service categories to identify performance trends and make data-driven decisions. Supports optional date range filtering.",
  })
  @ApiParam({
    name: "service_category_id",
    description: "The unique identifier for the service category being queried",
    enum: ServiceCategoryEnum,
    example: ServiceCategoryEnum.ELECTRICAL,
  })
  @ApiQuery({
    name: "start_date",
    required: false,
    description: "The beginning of the date range filter (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @ApiQuery({
    name: "end_date",
    required: false,
    description: "The end of the date range filter (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @ApiResponse({
    status: 200,
    description: "Category drill-down data fetched successfully",
    type: CategoryDrillDownResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid service category or date format",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  @ApiResponse({
    status: 500,
    description: "Internal server error - Database or service unavailable",
  })
  async get_category_drill_down(
    @Param("service_category_id") service_category_id: string,
    @Query() query: CategoryDrillDownQueryDto
  ): Promise<CategoryDrillDownResponseDto> {
    // Validate the service category manually since path params don't go through DTO validation
    const validCategories = Object.values(ServiceCategoryEnum);
    if (!validCategories.includes(service_category_id as ServiceCategoryEnum)) {
      throw new BadRequestException(
        `Invalid service category. Must be one of: ${validCategories.join(", ")}`
      );
    }

    // Combine path parameter with query parameters
    const full_query = {
      start_date: query.start_date,
      end_date: query.end_date,
      service_category_id: service_category_id as ServiceCategoryEnum,
    };
    return this.dashboard_service.get_category_drill_down(full_query);
  }
}
