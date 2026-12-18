import { ApiProperty } from "@nestjs/swagger";

export class QuoteStatsDto {
  @ApiProperty({
    description: "Total quotes uploaded today",
    example: 25,
  })
  today: number;

  @ApiProperty({
    description: "Total quotes uploaded this week",
    example: 150,
  })
  weekly: number;

  @ApiProperty({
    description: "Total quotes uploaded this month",
    example: 680,
  })
  monthly: number;

  @ApiProperty({
    description: "Total quotes uploaded (lifetime)",
    example: 5420,
  })
  lifetime: number;

  @ApiProperty({
    description: "Quotes uploaded by free users (lifetime)",
    example: 3200,
  })
  by_free_users: number;

  @ApiProperty({
    description: "Quotes uploaded by premium users (lifetime)",
    example: 2220,
  })
  by_premium_users: number;
}

export class UserStatsDto {
  @ApiProperty({
    description: "Total number of free users",
    example: 1250,
  })
  free_users_count: number;

  @ApiProperty({
    description: "Total number of premium users",
    example: 320,
  })
  premium_users_count: number;

  @ApiProperty({
    description: "Total active users",
    example: 1570,
  })
  total_active_users: number;
}

export class VendorStatsDto {
  @ApiProperty({
    description: "Total number of onboarded (verified) vendors",
    example: 85,
  })
  total_onboarded: number;

  @ApiProperty({
    description: "Number of vendors pending approval",
    example: 12,
  })
  pending_approval: number;

  @ApiProperty({
    description: "Number of active vendors",
    example: 78,
  })
  active: number;

  @ApiProperty({
    description: "Number of suspended vendors",
    example: 5,
  })
  suspended: number;

  @ApiProperty({
    description: "Number of rejected vendors",
    example: 8,
  })
  rejected: number;
}

export class RevenueStatsDto {
  @ApiProperty({
    description: "Total revenue Month-To-Date (MTD) in cents",
    example: 125000,
  })
  mtd: number;

  @ApiProperty({
    description: "Total revenue Year-To-Date (YTD) in cents",
    example: 1450000,
  })
  ytd: number;

  @ApiProperty({
    description: "Revenue from user subscriptions in cents",
    example: 850000,
  })
  user_subscription_revenue: number;

  @ApiProperty({
    description: "Revenue from vendor subscriptions in cents",
    example: 550000,
  })
  vendor_subscription_revenue: number;

  @ApiProperty({
    description: "Total refunds issued in cents",
    example: 15000,
  })
  refunds_issued: number;

  @ApiProperty({
    description: "Currency code",
    example: "usd",
  })
  currency: string;
}

export class DashboardKpisResponseDto {
  @ApiProperty({
    description: "Total quotes statistics",
    type: QuoteStatsDto,
  })
  quote_stats: QuoteStatsDto;

  @ApiProperty({
    description: "Active users statistics (free vs premium split)",
    type: UserStatsDto,
  })
  user_stats: UserStatsDto;

  @ApiProperty({
    description: "Vendor statistics by status",
    type: VendorStatsDto,
  })
  vendor_stats: VendorStatsDto;

  @ApiProperty({
    description: "Revenue snapshot data",
    type: RevenueStatsDto,
  })
  revenue_stats: RevenueStatsDto;

  @ApiProperty({
    description: "Date filter applied to the data (if any)",
    example: "2024-01-01 to 2024-12-31",
    required: false,
  })
  date_filter?: string;

  @ApiProperty({
    description: "Timestamp of when this data was generated",
    example: "2025-09-30T10:30:00.000Z",
  })
  timestamp: string;

  @ApiProperty({
    description: "Success message",
    example: "Dashboard KPIs fetched successfully",
  })
  message: string;
}
