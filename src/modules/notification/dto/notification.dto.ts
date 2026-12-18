import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsEnum,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsMongoId,
  IsDateString,
  Min,
  Max,
} from "class-validator";
import { Type, Transform } from "class-transformer";
import {
  NotificationType,
  NotificationPriority,
} from "../../../database/schemas/notification.schema";

export class CreateNotificationDto {
  @ApiProperty({
    enum: NotificationType,
    description: "Type of notification event",
  })
  @IsEnum(NotificationType)
  notification_type: NotificationType;

  @ApiPropertyOptional({
    description: "ID of the related entity",
  })
  @IsOptional()
  @IsMongoId()
  related_entity_id?: string;

  @ApiPropertyOptional({
    description: "Type of the related entity",
  })
  @IsOptional()
  @IsString()
  related_entity_type?: string;

  @ApiProperty({
    description: "Notification message",
  })
  @IsString()
  message: string;

  @ApiProperty({
    enum: NotificationPriority,
    description: "Priority level of the notification",
  })
  @IsEnum(NotificationPriority)
  priority_level: NotificationPriority;

  @ApiPropertyOptional({
    description: "Deep link to admin panel action page",
  })
  @IsOptional()
  @IsString()
  link_to_action?: string;

  @ApiPropertyOptional({
    description: "Additional metadata",
  })
  @IsOptional()
  metadata?: Record<string, any>;

  @ApiPropertyOptional({
    description: "ID of the user who should receive this notification",
  })
  @IsOptional()
  @IsMongoId()
  recipient_id?: string;
}

export class NotificationQueryDto {
  @ApiPropertyOptional({
    description: "Page number",
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: "Number of items per page",
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    enum: NotificationType,
    description: "Filter by notification type",
  })
  @IsOptional()
  @IsEnum(NotificationType)
  notification_type?: NotificationType;

  @ApiPropertyOptional({
    enum: NotificationPriority,
    description: "Filter by priority level",
  })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority_level?: NotificationPriority;

  @ApiPropertyOptional({
    description: "Filter by read status",
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") return value === "true";
    return Boolean(value);
  })
  @IsBoolean()
  is_read?: boolean;

  @ApiPropertyOptional({
    description: "Filter by start date (ISO 8601)",
  })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({
    description: "Filter by end date (ISO 8601)",
  })
  @IsOptional()
  @IsDateString()
  end_date?: string;

  @ApiPropertyOptional({
    description: "Search in notification message",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    default: "created_at",
  })
  @IsOptional()
  @IsString()
  sort_by?: string = "created_at";

  @ApiPropertyOptional({
    description: "Sort order (asc or desc)",
    default: "desc",
  })
  @IsOptional()
  @IsString()
  sort_order?: "asc" | "desc" = "desc";

  @ApiPropertyOptional({
    description: "Filter by recipient ID (for user-specific notifications)",
  })
  @IsOptional()
  @IsMongoId()
  recipient_id?: string;
}

export class NotificationResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  notification_type: NotificationType;

  @ApiProperty()
  event_timestamp: Date;

  @ApiPropertyOptional()
  related_entity_id?: string;

  @ApiPropertyOptional()
  related_entity_type?: string;

  @ApiProperty()
  message: string;

  @ApiProperty()
  priority_level: NotificationPriority;

  @ApiPropertyOptional()
  link_to_action?: string;

  @ApiProperty()
  is_read: boolean;

  @ApiPropertyOptional()
  read_at?: Date;

  @ApiPropertyOptional()
  metadata?: Record<string, any>;

  @ApiProperty()
  created_at: Date;

  @ApiPropertyOptional({
    description: "User type: vendor, customer, or user",
    enum: ["vendor", "customer", "user"],
  })
  user_type?: "vendor" | "customer" | "user";

  @ApiPropertyOptional({
    description: "User ID associated with the notification",
  })
  user_id?: string;

  @ApiPropertyOptional({
    description: "Business ID (only for vendors)",
  })
  business_id?: string;

  @ApiPropertyOptional({
    description:
      "Recipient ID - if present, this notification is for a specific user (vendor/customer). If null/undefined, it's an admin notification.",
  })
  recipient_id?: string;
}

export class NotificationListResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  status_code: number;

  @ApiProperty()
  message: string;

  @ApiProperty({ type: [NotificationResponseDto] })
  data: NotificationResponseDto[];

  @ApiProperty()
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };

  @ApiProperty()
  timestamp: Date;
}

export class UnreadCountResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  status_code: number;

  @ApiProperty()
  message: string;

  @ApiProperty()
  unread_count: number;

  @ApiProperty()
  timestamp: Date;
}

export class MarkAsReadResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  status_code: number;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({ type: NotificationResponseDto })
  data?: NotificationResponseDto;

  @ApiProperty()
  timestamp: Date;
}
