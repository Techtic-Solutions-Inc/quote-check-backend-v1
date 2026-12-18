import {
  IsOptional,
  IsString,
  IsEmail,
  IsArray,
  Matches,
  MinLength,
  MaxLength,
  ValidateIf,
  IsNotEmpty,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  ServiceCategoryEnum,
  normalizeServiceCategories,
} from "../../../common/constants/service-categories.constant";
import { RequiresOtherServiceDescription } from "../../../common/decorators/requires-other-service-description.decorator";

export class UpdateVendorProfileDto {
  @ApiPropertyOptional({
    description: "Vendor's first name",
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
    description: "Vendor's last name",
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
    description: "Vendor's phone number (numeric only)",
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
    description: "Vendor's email address (must be unique)",
    example: "john.doe@example.com",
  })
  @IsOptional()
  @IsEmail({}, { message: "Please enter a valid email address" })
  @MaxLength(255, { message: "Email cannot exceed 255 characters" })
  email?: string;

  @ApiPropertyOptional({ description: "Vendor's country code" })
  @IsOptional()
  @IsString()
  country_code?: string;

  @ApiPropertyOptional({ description: "Vendor's address" })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ description: "Vendor's profile picture URL" })
  @IsOptional()
  @IsString()
  profile_pic?: string;

  @ApiPropertyOptional({
    description: "Business name",
    example: "ABC Plumbing Services",
  })
  @IsOptional()
  @IsString({ message: "Business name must be a string" })
  @MinLength(1, { message: "Business name cannot be empty" })
  @MaxLength(100, { message: "Business name cannot exceed 100 characters" })
  business_name?: string;

  @ApiPropertyOptional({
    description: "Business license number",
    example: "BL123456789",
  })
  @IsOptional()
  @IsString({ message: "Business license number must be a string" })
  @MaxLength(50, {
    message: "Business license number cannot exceed 50 characters",
  })
  business_license_number?: string;

  @ApiPropertyOptional({
    description: "Service categories",
    example: ["plumbing", "electrical"],
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return value;
    return normalizeServiceCategories(Array.isArray(value) ? value : []);
  })
  @IsArray({ message: "Service categories must be an array" })
  @IsString({ each: true, message: "Each service category must be a string" })
  service_categories?: string[];

  @ApiPropertyOptional({
    description:
      "Required when Other is among service categories. Describes the specific service offered.",
    example: "Custom pool tile repair",
  })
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

  @ApiPropertyOptional({
    description: "Service zip codes",
    example: ["12345", "67890"],
  })
  @IsOptional()
  @IsArray({ message: "Service zip codes must be an array" })
  @IsString({ each: true, message: "Each zip code must be a string" })
  service_zip_codes?: string[];

  @ApiPropertyOptional({
    description:
      "Base zip code used as the center point for this vendor's service radius",
  })
  @IsOptional()
  @IsString()
  base_zip_code?: string;

  @ApiPropertyOptional({ description: "Business address" })
  @IsOptional()
  @IsString()
  business_address?: string;
}
