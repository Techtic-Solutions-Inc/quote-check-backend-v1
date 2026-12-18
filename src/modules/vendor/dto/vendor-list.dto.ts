import {
  IsOptional,
  IsString,
  IsNumber,
  Min,
  Max,
  IsEnum,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { VendorStatusEnum } from "../../../common/constants/vendor-status.constant";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class VendorListDto {
  @ApiPropertyOptional({
    description: "Page number for pagination",
    default: 1,
  })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: "Number of items per page", default: 10 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description:
      "Search term for business name, email, first name, last name, or business license number",
    example: "john",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    default: "created_at",
    example: "created_at",
  })
  @IsOptional()
  @IsString()
  sort_by?: string = "created_at";

  @ApiPropertyOptional({
    description: "Sort order",
    default: "desc",
    enum: ["asc", "desc"],
  })
  @IsOptional()
  @IsString()
  sort_order?: "asc" | "desc" = "desc";

  @ApiPropertyOptional({
    description:
      "Filter by business status (vendor approval status). Alias: use 'status' for the same filter.",
    enum: VendorStatusEnum,
    example: "PENDING",
  })
  @IsOptional()
  @IsEnum(VendorStatusEnum, { message: "Invalid vendor status" })
  business_status?: VendorStatusEnum;

  @ApiPropertyOptional({
    description:
      "Filter by vendor approval status (alias for business_status). Accepted: PENDING, VERIFIED, REJECTED, SUSPENDED",
    enum: VendorStatusEnum,
    example: "PENDING",
  })
  @IsOptional()
  @IsEnum(VendorStatusEnum, { message: "Invalid vendor status" })
  status?: VendorStatusEnum;

  @ApiPropertyOptional({
    description: "Filter by user status (account status)",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserStatusEnum, { message: "Invalid user status" })
  user_status?: UserStatusEnum;

  @ApiPropertyOptional({
    description: "Filter by service category",
    example: "plumbing",
  })
  @IsOptional()
  @IsString()
  service_category?: string;

  @ApiPropertyOptional({
    description: "Filter by zip code",
    example: "12345",
  })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({
    description: "Filter by subscription plan type (free, premium, etc.)",
    example: "free",
  })
  @IsOptional()
  @IsString()
  subscription_plan_type?: string;

  @ApiPropertyOptional({
    description: "Filter by subscription status",
    example: "active",
  })
  @IsOptional()
  @IsString()
  subscription_status?: string;

  @ApiPropertyOptional({
    description: "Filter by created date range - start date (ISO string)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @IsOptional()
  @IsString()
  date_from?: string;

  @ApiPropertyOptional({
    description: "Filter by created date range - end date (ISO string)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @IsOptional()
  @IsString()
  date_to?: string;

  @ApiPropertyOptional({
    description: "Filter by created period (overrides date range)",
    example: "lifetime",
    enum: ["lifetime", "current_cycle", "this_month", "this_year"],
  })
  @IsOptional()
  @IsString()
  period?: "lifetime" | "current_cycle" | "this_month" | "this_year";
}
