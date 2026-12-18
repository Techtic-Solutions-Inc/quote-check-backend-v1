import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class CustomerResponseDto {
  @ApiProperty({ description: "Customer ID" })
  id: string;

  @ApiProperty({ description: "Customer's email address" })
  email: string;

  @ApiProperty({ description: "Customer's first name" })
  first_name: string;

  @ApiProperty({ description: "Customer's last name" })
  last_name: string;

  @ApiPropertyOptional({ description: "Customer's phone number" })
  phone_number?: string;

  @ApiPropertyOptional({ description: "Customer's country code" })
  country_code?: string;

  @ApiPropertyOptional({ description: "Customer's address" })
  address?: string;

  @ApiPropertyOptional({ description: "Customer's city" })
  city?: string;

  @ApiPropertyOptional({ description: "Customer's state" })
  state?: string;

  @ApiPropertyOptional({ description: "Customer's country" })
  country?: string;

  @ApiPropertyOptional({ description: "Customer's role" })
  role?: string;

  @ApiPropertyOptional({ description: "Customer's role ID" })
  role_id?: string;

  @ApiPropertyOptional({ description: "Customer's deleted at" })
  deleted_at?: Date;

  @ApiPropertyOptional({ description: "Customer's zip code" })
  zip_code?: string;

  @ApiPropertyOptional({ description: "Customer's profile picture URL" })
  profile_pic?: string;

  @ApiProperty({
    description: "Customer account status",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  status: UserStatusEnum;

  @ApiProperty({
    description:
      "Reason for suspension (only present when status is SUSPENDED)",
    required: false,
    example: "Violation of terms of service",
  })
  suspension_reason?: string;

  @ApiProperty({ description: "Whether the customer's email is verified" })
  is_email_verified: boolean;

  @ApiPropertyOptional({ description: "Customer's last login date" })
  last_login_at?: Date;

  @ApiProperty({ description: "Number of quote uploads by customer" })
  quote_uploads_count: number;

  @ApiPropertyOptional({ description: "Customer's last quote upload date" })
  last_quote_upload_at?: Date;

  @ApiPropertyOptional({
    description:
      "Admin-set quote upload limit override. If set, this value overrides the plan's quote upload limit. Use -1 for unlimited.",
  })
  admin_quote_upload_limit?: number;

  @ApiProperty({ description: "Customer's creation date" })
  created_at: Date;

  @ApiProperty({ description: "Customer's last update date" })
  updated_at: Date;

  @ApiPropertyOptional({ description: "Customer's subscription information" })
  subscription?: {
    id: string;
    sub_id: string;
    status: string;
    type: string;
    price: number;
    currency: string;
    current_period_start: string;
    current_period_end: string;
    cancel_at_period_end: boolean;
    subscription_expired_flag?: boolean;
    plan: {
      id: string;
      name: string;
      type: string;
      description?: string;
      billing_cycle?: string;
    };
  };
}

export class CustomerListResponseDto {
  @ApiProperty({ description: "Success message" })
  message: string;

  @ApiProperty({ description: "Total number of customers" })
  total: number;

  @ApiProperty({ description: "Current page number" })
  page: number;

  @ApiProperty({ description: "Number of items per page" })
  limit: number;

  @ApiProperty({ description: "Total number of pages" })
  total_pages: number;

  @ApiProperty({
    description: "Array of customers",
    type: [CustomerResponseDto],
  })
  customers: CustomerResponseDto[];
}

export class CustomerDetailResponseDto {
  @ApiProperty({ description: "Success message" })
  message: string;

  @ApiProperty({ description: "Customer details", type: CustomerResponseDto })
  customer: CustomerResponseDto;
}
