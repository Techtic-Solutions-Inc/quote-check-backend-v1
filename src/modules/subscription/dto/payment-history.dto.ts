import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsOptional,
  IsString,
  IsEnum,
  IsNumber,
  IsDateString,
} from "class-validator";
import { Transform } from "class-transformer";

export enum PaymentHistoryRoleEnum {
  USER = "USER",
  VENDOR = "VENDOR",
}

export enum PaymentHistoryStatusEnum {
  PAID = "paid",
  OPEN = "open",
  VOID = "void",
  UNCOLLECTIBLE = "uncollectible",
}

export class PaymentHistoryQueryDto {
  @ApiPropertyOptional({
    description:
      "User ID to fetch payment history for (required for admin/subadmin)",
    example: "507f1f77bcf86cd799439011",
  })
  @IsOptional()
  @IsString()
  user_id?: string;

  @ApiPropertyOptional({
    description: "Filter by user role (USER or VENDOR)",
    enum: PaymentHistoryRoleEnum,
    example: "USER",
  })
  @IsOptional()
  @IsEnum(PaymentHistoryRoleEnum)
  role?: PaymentHistoryRoleEnum;

  @ApiPropertyOptional({
    description:
      "Search term to filter by invoice number, plan name, or user email",
    example: "INV-2024-001",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by payment status",
    enum: PaymentHistoryStatusEnum,
    example: "paid",
  })
  @IsOptional()
  @IsEnum(PaymentHistoryStatusEnum)
  status?: PaymentHistoryStatusEnum;

  @ApiPropertyOptional({
    description: "Filter by minimum amount (in cents)",
    example: 1000,
  })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  min_amount?: number;

  @ApiPropertyOptional({
    description: "Filter by maximum amount (in cents)",
    example: 5000,
  })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  max_amount?: number;

  @ApiPropertyOptional({
    description: "Filter by currency",
    example: "usd",
  })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({
    description: "Filter by date from (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @IsOptional()
  @IsDateString()
  date_from?: string;

  @ApiPropertyOptional({
    description: "Filter by date to (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @IsOptional()
  @IsDateString()
  date_to?: string;

  @ApiPropertyOptional({
    description: "Page number for pagination",
    example: 1,
    default: 1,
  })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  page?: number;

  @ApiPropertyOptional({
    description: "Number of items per page",
    example: 10,
    default: 10,
  })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  limit?: number;
}

export class PaymentHistoryItemDto {
  @ApiProperty({
    description: "Invoice ID",
    example: "in_1234567890",
  })
  invoice_id: string;

  @ApiProperty({
    description: "Invoice number",
    example: "INV-2024-001",
  })
  invoice_number: string;

  @ApiProperty({
    description: "Invoice status",
    example: "paid",
  })
  status: string;

  @ApiProperty({
    description: "Amount paid",
    example: 2999,
  })
  amount_paid: number;

  @ApiProperty({
    description: "Currency",
    example: "usd",
  })
  currency: string;

  @ApiProperty({
    description: "Invoice date",
    example: "2024-01-15T10:30:00Z",
  })
  created_at: string;

  @ApiProperty({
    description: "Payment date",
    example: "2024-01-15T10:35:00Z",
  })
  paid_at: string;

  @ApiProperty({
    description: "Subscription ID",
    example: "sub_1234567890",
  })
  subscription_id: string;

  @ApiProperty({
    description: "Plan name",
    example: "Premium Plan",
  })
  plan_name: string;

  @ApiProperty({
    description: "Billing period start",
    example: "2024-01-01T00:00:00Z",
  })
  period_start: string;

  @ApiProperty({
    description: "Billing period end",
    example: "2024-02-01T00:00:00Z",
  })
  period_end: string;

  @ApiProperty({
    description: "Hosted invoice URL",
    example: "https://invoice.stripe.com/i/acct_123/test",
  })
  hosted_invoice_url: string;

  @ApiProperty({
    description: "Invoice PDF URL",
    example: "https://pay.stripe.com/invoice/test/pdf",
  })
  invoice_pdf: string;

  @ApiProperty({
    description: "User information",
  })
  user: {
    user_id: string;
    email: string;
    first_name: string;
    last_name: string;
    role: string;
  };
}

export class PaymentHistoryResponseDto {
  @ApiProperty({
    description: "Success status",
    example: true,
  })
  success: boolean;

  @ApiProperty({
    description: "Message",
    example: "Payment history retrieved successfully",
  })
  message: string;

  @ApiProperty({
    description: "Payment history items",
    type: [PaymentHistoryItemDto],
  })
  data: PaymentHistoryItemDto[];

  @ApiProperty({
    description: "Pagination metadata",
  })
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}
