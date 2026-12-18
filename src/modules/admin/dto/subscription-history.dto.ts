import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsOptional,
  IsString,
  IsEnum,
  IsNumber,
  IsDateString,
  IsObject,
  Min,
  Max,
} from "class-validator";
import { Transform } from "class-transformer";
import { SubscriptionEventType } from "../../../database/schemas/subscription-history.schema";

export class SubscriptionHistoryResponseDto {
  @ApiProperty({ description: "History record ID" })
  id: string;

  @ApiProperty({ description: "User ID" })
  user_id: string;

  @ApiProperty({ description: "Subscription ID" })
  subscription_id: string;

  @ApiProperty({ description: "Event type", enum: SubscriptionEventType })
  event_type: SubscriptionEventType;

  @ApiProperty({ description: "Event description" })
  description: string;

  @ApiPropertyOptional({ description: "Previous subscription data" })
  previous_data?: Record<string, any>;

  @ApiPropertyOptional({ description: "New subscription data" })
  new_data?: Record<string, any>;

  @ApiPropertyOptional({ description: "Reason for the change" })
  reason?: string;

  @ApiPropertyOptional({ description: "Admin notes" })
  admin_notes?: string;

  @ApiPropertyOptional({ description: "User who performed the action" })
  performed_by?: string;

  @ApiPropertyOptional({ description: "IP address" })
  ip_address?: string;

  @ApiPropertyOptional({ description: "User agent" })
  user_agent?: string;

  @ApiPropertyOptional({ description: "Additional metadata" })
  metadata?: Record<string, any>;

  @ApiProperty({ description: "Event timestamp" })
  event_timestamp: Date;

  @ApiProperty({ description: "Created at" })
  created_at: Date;

  @ApiProperty({ description: "Updated at" })
  updated_at: Date;
}

export class SubscriptionHistoryListDto {
  @ApiPropertyOptional({ description: "Page number", minimum: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: "Items per page",
    minimum: 1,
    maximum: 100,
    default: 10,
  })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ description: "Search term for description or reason" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by event type",
    enum: SubscriptionEventType,
  })
  @IsOptional()
  @IsEnum(SubscriptionEventType)
  event_type?: SubscriptionEventType;

  @ApiPropertyOptional({ description: "Filter by user ID" })
  @IsOptional()
  @IsString()
  user_id?: string;

  @ApiPropertyOptional({ description: "Filter by subscription ID" })
  @IsOptional()
  @IsString()
  subscription_id?: string;

  @ApiPropertyOptional({ description: "Filter by performed by user ID" })
  @IsOptional()
  @IsString()
  performed_by?: string;

  @ApiPropertyOptional({ description: "Start date filter (ISO string)" })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({ description: "End date filter (ISO string)" })
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    default: "event_timestamp",
  })
  @IsOptional()
  @IsString()
  sort_by?: string = "event_timestamp";

  @ApiPropertyOptional({ description: "Sort order", default: "desc" })
  @IsOptional()
  @IsString()
  sort_order?: "asc" | "desc" = "desc";
}

export class SubscriptionHistoryListResponseDto {
  @ApiProperty({
    description: "List of subscription history records",
    type: [SubscriptionHistoryResponseDto],
  })
  data: SubscriptionHistoryResponseDto[];

  @ApiProperty({ description: "Total number of records" })
  total: number;

  @ApiProperty({ description: "Current page number" })
  page: number;

  @ApiProperty({ description: "Items per page" })
  limit: number;

  @ApiProperty({ description: "Total number of pages" })
  total_pages: number;

  @ApiProperty({ description: "Has next page" })
  has_next: boolean;

  @ApiProperty({ description: "Has previous page" })
  has_previous: boolean;
}

export class CustomerSubscriptionHistoryDto {
  @ApiPropertyOptional({ description: "Page number", minimum: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: "Items per page",
    minimum: 1,
    maximum: 100,
    default: 10,
  })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: "Filter by event type",
    enum: SubscriptionEventType,
  })
  @IsOptional()
  @IsEnum(SubscriptionEventType)
  event_type?: SubscriptionEventType;

  @ApiPropertyOptional({ description: "Start date filter (ISO string)" })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({ description: "End date filter (ISO string)" })
  @IsOptional()
  @IsDateString()
  end_date?: string;
}

export class AdminSubscriptionManagementDto {
  @ApiProperty({
    description: "Action to perform",
    enum: [
      "cancel",
      "pause",
      "resume",
      "upgrade",
      "downgrade",
      "extend",
      "refund",
    ],
  })
  @IsString()
  action: string;

  @ApiPropertyOptional({ description: "Reason for the action" })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ description: "Admin notes" })
  @IsOptional()
  @IsString()
  admin_notes?: string;

  @ApiPropertyOptional({ description: "New plan ID for upgrade/downgrade" })
  @IsOptional()
  @IsString()
  new_plan_id?: string;

  @ApiPropertyOptional({ description: "Extension period in days" })
  @IsOptional()
  @IsNumber()
  extension_days?: number;

  @ApiPropertyOptional({ description: "Refund amount" })
  @IsOptional()
  @IsNumber()
  refund_amount?: number;
}

export class AdminSubscriptionManagementResponseDto {
  @ApiProperty({ description: "Success status" })
  success: boolean;

  @ApiProperty({ description: "Response message" })
  message: string;

  @ApiPropertyOptional({ description: "Updated subscription data" })
  subscription?: Record<string, any>;

  @ApiPropertyOptional({ description: "History record created" })
  history_record?: SubscriptionHistoryResponseDto;
}

export class SubscriptionHistoryExportDto {
  @ApiPropertyOptional({ description: "Search term for description or reason" })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by event type",
    enum: SubscriptionEventType,
  })
  @IsOptional()
  @IsEnum(SubscriptionEventType)
  event_type?: SubscriptionEventType;

  @ApiPropertyOptional({ description: "Filter by user ID" })
  @IsOptional()
  @IsString()
  user_id?: string;

  @ApiPropertyOptional({ description: "Filter by subscription ID" })
  @IsOptional()
  @IsString()
  subscription_id?: string;

  @ApiPropertyOptional({ description: "Filter by performed by user ID" })
  @IsOptional()
  @IsString()
  performed_by?: string;

  @ApiPropertyOptional({ description: "Start date filter (ISO string)" })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({ description: "End date filter (ISO string)" })
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    default: "event_timestamp",
  })
  @IsOptional()
  @IsString()
  sort_by?: string = "event_timestamp";

  @ApiPropertyOptional({ description: "Sort order", default: "desc" })
  @IsOptional()
  @IsString()
  sort_order?: "asc" | "desc" = "desc";
}

export class SubscriptionStatsDto {
  @ApiProperty({ description: "Total active subscriptions" })
  total_active: number;

  @ApiProperty({ description: "Total cancelled subscriptions" })
  total_cancelled: number;

  @ApiProperty({ description: "Total expired subscriptions" })
  total_expired: number;

  @ApiProperty({ description: "Total revenue" })
  total_revenue: number;

  @ApiProperty({ description: "Monthly recurring revenue" })
  monthly_recurring_revenue: number;

  @ApiProperty({ description: "Average subscription value" })
  average_subscription_value: number;

  @ApiProperty({ description: "Churn rate percentage" })
  churn_rate: number;

  @ApiProperty({ description: "Renewal rate percentage" })
  renewal_rate: number;

  @ApiProperty({ description: "Stats period" })
  period: string;

  @ApiProperty({ description: "Generated at" })
  generated_at: Date;
}
