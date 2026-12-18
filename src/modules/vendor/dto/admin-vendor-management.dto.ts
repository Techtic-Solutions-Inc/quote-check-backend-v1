import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateIf,
  MinLength,
} from "class-validator";
import { Transform } from "class-transformer";
import { VendorStatusEnum } from "../../../common/constants/vendor-status.constant";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";
import {
  ServiceCategoryEnum,
  normalizeServiceCategories,
} from "../../../common/constants/service-categories.constant";
import { VendorLeadSourceEnum } from "../../../common/constants/vendor-lead-source.constant";
import { RequiresOtherServiceDescription } from "../../../common/decorators/requires-other-service-description.decorator";

export class ApproveRejectVendorDto {
  @ApiProperty({
    description: "Status to set for vendor profile",
    example: "VERIFIED",
    enum: VendorStatusEnum,
  })
  @IsString({ message: "Status must be a string" })
  @IsNotEmpty({ message: "Status is required" })
  @IsEnum(VendorStatusEnum, {
    message: `Status must be one of: ${Object.values(VendorStatusEnum).join(", ")}`,
  })
  status: VendorStatusEnum;

  @ApiProperty({
    description:
      "Note for rejection or suspension (required when status is REJECTED or SUSPENDED)",
    example:
      "Business license document is not clear. Please upload a clearer copy.",
    required: false,
  })
  @IsString({ message: "Note must be a string" })
  @IsOptional()
  note?: string;
}

export class VendorWithBusinessDetailsDto {
  @ApiProperty({
    description: "Vendor ID",
    example: "507f1f77bcf86cd799439011",
  })
  id: string;

  @ApiProperty({
    description: "User ID",
    example: "507f1f77bcf86cd799439012",
  })
  user_id: string;

  @ApiProperty({
    description: "User email",
    example: "vendor@example.com",
  })
  email: string;

  @ApiProperty({
    description: "User first name",
    example: "John",
  })
  first_name: string;

  @ApiProperty({
    description: "User last name",
    example: "Doe",
  })
  last_name: string;

  @ApiProperty({
    description: "User phone number",
    example: "+1234567890",
  })
  phone?: string;

  @ApiProperty({
    description: "User's personal address",
    example: "123 Personal St, City, State 12345",
  })
  user_address?: string;

  @ApiProperty({
    description: "User's profile picture URL",
    example: "https://example.com/profile.jpg",
  })
  profile_pic?: string;

  @ApiProperty({
    description: "User status",
    example: "ACTIVE",
    enum: UserStatusEnum,
  })
  user_status?: UserStatusEnum;

  @ApiProperty({
    description: "Whether the user's email is verified",
    example: true,
  })
  is_email_verified?: boolean;

  @ApiProperty({
    description: "Suspension reason (if user is suspended)",
    example: "Violation of terms of service",
  })
  suspension_reason?: string;

  @ApiProperty({
    description: "Business name",
    example: "ABC Company Ltd",
  })
  business_name: string;

  @ApiProperty({
    description: "Business license number",
    example: "BL123456789",
  })
  business_license_number: string;

  @ApiProperty({
    description: "Service categories",
    example: ["plumbing", "electrical"],
    type: [String],
  })
  service_categories: string[];

  @ApiPropertyOptional({
    description:
      "Specific service offered when Other is among service categories",
    example: "Custom pool tile repair",
  })
  other_service_description?: string;

  @ApiProperty({
    description: "Service zip codes",
    example: ["12345", "67890"],
    type: [String],
  })
  service_zip_codes: string[];

  @ApiPropertyOptional({
    description:
      "Vendor base zip code used as the center point for service radius calculations",
    example: "12345",
  })
  base_zip_code?: string;

  @ApiProperty({
    description: "Business address",
    example: "123 Main St, City, State 12345",
  })
  address?: string;

  @ApiPropertyOptional({
    description:
      "Lead source from vendor self-registration; unset for admin-invited vendors",
    enum: VendorLeadSourceEnum,
    example: VendorLeadSourceEnum.GOOGLE,
  })
  referred_by?: VendorLeadSourceEnum;

  @ApiProperty({
    description: "Business status (vendor status)",
    example: "PENDING",
    enum: VendorStatusEnum,
  })
  business_status: VendorStatusEnum;

  @ApiProperty({
    description: "Rejection note (if rejected)",
    example: "Business license document is not clear",
  })
  rejection_note?: string;

  @ApiProperty({
    description: "Business documents",
    type: "array",
    items: {
      type: "object",
      properties: {
        document_type: { type: "string" },
        file_name: { type: "string" },
        file_url: { type: "string" },
        file_size: { type: "number" },
        mime_type: { type: "string" },
        uploaded_at: { type: "string", format: "date-time" },
        description: { type: "string" },
      },
    },
  })
  business_documents: any[];

  @ApiProperty({
    description: "Vendor rating",
    example: 4.5,
  })
  rating: number;

  @ApiProperty({
    description: "Created at timestamp",
    example: "2024-01-01T00:00:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Updated at timestamp",
    example: "2024-01-01T00:00:00.000Z",
  })
  updated_at: Date;

  @ApiPropertyOptional({ description: "Vendor's subscription information" })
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

export class VendorListResponseDto {
  @ApiProperty({
    description: "Array of vendors with business details",
    type: [VendorWithBusinessDetailsDto],
  })
  vendors: VendorWithBusinessDetailsDto[];

  @ApiProperty({
    description: "Total number of vendors",
    example: 25,
  })
  total: number;

  @ApiProperty({
    description: "Current page number",
    example: 1,
  })
  page: number;

  @ApiProperty({
    description: "Number of items per page",
    example: 10,
  })
  limit: number;

  @ApiProperty({
    description: "Total number of pages",
    example: 3,
  })
  total_pages: number;

  @ApiProperty({
    description: "Whether there is a next page",
    example: true,
  })
  has_next: boolean;

  @ApiProperty({
    description: "Whether there is a previous page",
    example: false,
  })
  has_prev: boolean;
}

// Keep the old DTO for backward compatibility if needed
export class GetAllVendorsResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Vendors retrieved successfully",
  })
  message: string;

  @ApiProperty({
    description: "Total number of vendors",
    example: 25,
  })
  total: number;

  @ApiProperty({
    description: "Array of vendors with business details",
    type: [VendorWithBusinessDetailsDto],
  })
  vendors: VendorWithBusinessDetailsDto[];
}

export class ApproveRejectVendorResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Vendor profile approved successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated vendor profile",
    type: VendorWithBusinessDetailsDto,
  })
  vendor: VendorWithBusinessDetailsDto;
}

export class UpdateVendorByAdminDto {
  // User fields
  @ApiProperty({
    description: "User's email address",
    example: "vendor@example.com",
    required: false,
  })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({
    description: "User's first name",
    example: "John",
    required: false,
  })
  @IsString()
  @IsOptional()
  first_name?: string;

  @ApiProperty({
    description: "User's last name",
    example: "Doe",
    required: false,
  })
  @IsString()
  @IsOptional()
  last_name?: string;

  @ApiProperty({
    description: "User's phone number",
    example: "1234567890",
    required: false,
  })
  @IsString()
  @IsOptional()
  phone_number?: string;

  @ApiProperty({
    description: "User's country code",
    example: "+1",
    required: false,
  })
  @IsString()
  @IsOptional()
  country_code?: string;

  @ApiProperty({
    description: "User's complete phone number (country_code + phone_number)",
    example: "+11234567890",
    required: false,
  })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({
    description: "User's personal address",
    example: "123 Personal St, City, State 12345",
    required: false,
  })
  @IsString()
  @IsOptional()
  user_address?: string;

  @ApiProperty({
    description: "User's profile picture URL",
    example: "https://example.com/profile.jpg",
    required: false,
  })
  @IsString()
  @IsOptional()
  profile_pic?: string;

  // Vendor business fields
  @ApiProperty({
    description: "Business name",
    example: "ABC Company Ltd",
    required: false,
  })
  @IsString()
  @IsOptional()
  business_name?: string;

  @ApiProperty({
    description: "Business license number",
    example: "BL123456789",
    required: false,
  })
  @IsString()
  @IsOptional()
  business_license_number?: string;

  @ApiProperty({
    description: "Service categories",
    example: ["plumbing", "electrical"],
    type: [String],
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return value;
    return normalizeServiceCategories(Array.isArray(value) ? value : []);
  })
  @IsArray()
  @IsString({ each: true })
  service_categories?: string[];

  @ApiPropertyOptional({
    description:
      "Required when Other is among service categories. Describes the specific service offered.",
    example: "Custom pool tile repair",
  })
  @IsOptional()
  @ValidateIf((dto) =>
    normalizeServiceCategories(dto.service_categories || []).includes(
      ServiceCategoryEnum.OTHER,
    ),
  )
  @IsNotEmpty({
    message:
      "A specific service description is required when the Other category is selected",
  })
  @IsString()
  @MinLength(3, {
    message: "Other service description must be at least 3 characters",
  })
  @RequiresOtherServiceDescription()
  other_service_description?: string;

  @ApiProperty({
    description: "Service zip codes",
    example: ["12345", "67890"],
    type: [String],
    required: false,
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  service_zip_codes?: string[];

  @ApiPropertyOptional({
    description:
      "Vendor base zip code used as the center point for service radius calculations",
    example: "12345",
  })
  @IsString()
  @IsOptional()
  base_zip_code?: string;

  @ApiProperty({
    description: "Business address",
    example: "123 Main St, City, State 12345",
    required: false,
  })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiProperty({
    description: "Business documents",
    type: "array",
    items: {
      type: "object",
      properties: {
        document_type: { type: "string" },
        file_name: { type: "string" },
        file_url: { type: "string" },
        file_size: { type: "number" },
        mime_type: { type: "string" },
        uploaded_at: { type: "string", format: "date-time" },
        description: { type: "string" },
      },
    },
    required: false,
  })
  @IsArray()
  @IsOptional()
  business_documents?: any[];

  @ApiProperty({
    description: "Vendor rating",
    example: 4.5,
    required: false,
  })
  @IsOptional()
  rating?: number;

  // User status fields
  @ApiProperty({
    description: "User status",
    example: "ACTIVE",
    enum: UserStatusEnum,
    required: false,
  })
  @IsEnum(UserStatusEnum, {
    message: `User status must be one of: ${Object.values(UserStatusEnum).join(", ")}`,
  })
  @IsOptional()
  user_status?: UserStatusEnum;

  @ApiProperty({
    description: "Suspension reason (required when user status is SUSPENDED)",
    example: "Violation of terms of service",
    required: false,
  })
  @IsString()
  @IsOptional()
  suspension_reason?: string;
}

export class UpdateVendorResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Vendor updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated vendor profile",
    type: VendorWithBusinessDetailsDto,
  })
  vendor: VendorWithBusinessDetailsDto;
}

export class UpdateUserStatusDto {
  @ApiProperty({
    description: "User status to set",
    example: "ACTIVE",
    enum: UserStatusEnum,
  })
  @IsString({ message: "User status must be a string" })
  @IsNotEmpty({ message: "User status is required" })
  @IsEnum(UserStatusEnum, {
    message: `User status must be one of: ${Object.values(UserStatusEnum).join(", ")}`,
  })
  user_status: UserStatusEnum;

  @ApiProperty({
    description: "Suspension reason (required when user status is SUSPENDED)",
    example: "Violation of terms of service",
    required: false,
  })
  @IsString()
  @IsOptional()
  suspension_reason?: string;
}

export class UpdateUserStatusResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "User status updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated vendor profile with user status information",
    type: VendorWithBusinessDetailsDto,
  })
  vendor: VendorWithBusinessDetailsDto;
}
