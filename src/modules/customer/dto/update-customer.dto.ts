import {
  IsOptional,
  IsString,
  IsEmail,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  ValidateIf,
  Matches,
  MinLength,
  MaxLength,
  IsNumber,
  IsInt,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { UserStatusEnum } from "@/common/constants/user-status.constant";

export class UpdateCustomerDto {
  @ApiPropertyOptional({
    description: "Customer's first name",
    example: "John",
  })
  @IsOptional()
  @IsString({ message: "First name must be a string" })
  @MinLength(1, { message: "First name cannot be empty" })
  @MaxLength(50, { message: "First name cannot exceed 50 characters" })
  @Matches(/^[a-zA-Z\s\-'\.]+$/, {
    message:
      "First name can only contain letters, spaces, hyphens, apostrophes, and periods",
  })
  first_name?: string;

  @ApiPropertyOptional({
    description: "Customer's last name",
    example: "Doe",
  })
  @IsOptional()
  @IsString({ message: "Last name must be a string" })
  @MinLength(1, { message: "Last name cannot be empty" })
  @MaxLength(50, { message: "Last name cannot exceed 50 characters" })
  @Matches(/^[a-zA-Z\s\-'\.]+$/, {
    message:
      "Last name can only contain letters, spaces, hyphens, apostrophes, and periods",
  })
  last_name?: string;

  @ApiPropertyOptional({
    description: "Customer's phone number (numeric only)",
    example: "1234567890",
  })
  @IsOptional()
  @IsString({ message: "Phone number must be a string" })
  @Matches(/^[0-9]+$/, {
    message: "Phone number must contain only numeric characters",
  })
  @MinLength(10, { message: "Phone number must be at least 10 digits" })
  @MaxLength(15, { message: "Phone number cannot exceed 15 digits" })
  phone_number?: string;

  @ApiPropertyOptional({
    description: "Customer's email address (must be unique)",
    example: "john.doe@example.com",
  })
  @IsOptional()
  @IsEmail({}, { message: "Please enter a valid email address" })
  @MaxLength(255, { message: "Email cannot exceed 255 characters" })
  email?: string;

  @ApiPropertyOptional({ description: "Customer's country code" })
  @IsOptional()
  @IsString()
  country_code?: string;

  @ApiPropertyOptional({ description: "Customer's address" })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ description: "Customer's zip code" })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({ description: "Customer's profile picture URL" })
  @IsOptional()
  @IsString()
  profile_pic?: string;

  @ApiPropertyOptional({
    description: "New status for the customer",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  @IsOptional()
  @IsEnum(UserStatusEnum, { message: "Status must be a valid user status" })
  status?: UserStatusEnum;

  @ApiPropertyOptional({
    description: "Reason for suspension (required when status is SUSPENDED)",
    example: "Violation of terms of service",
  })
  @ValidateIf((o) => o.status === UserStatusEnum.SUSPENDED)
  @IsString({ message: "Suspension reason must be a string" })
  @IsNotEmpty({
    message: "Suspension reason is required when status is SUSPENDED",
  })
  suspension_reason?: string;

  @ApiPropertyOptional({
    description:
      "Admin-set quote upload limit override. Use -1 for unlimited, or any positive number for a specific limit. Set to null to use plan limit.",
    example: 100,
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((o) => o.admin_quote_upload_limit !== null)
  @IsNumber({}, { message: "Admin quote upload limit must be a number" })
  @IsInt({ message: "Admin quote upload limit must be an integer" })
  admin_quote_upload_limit?: number | null;
}
