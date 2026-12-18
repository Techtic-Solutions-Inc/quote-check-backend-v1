import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsString,
  ArrayMinSize,
  ValidateIf,
  MinLength,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";
import {
  ServiceCategoryEnum,
  normalizeServiceCategories,
} from "../../../common/constants/service-categories.constant";
import { VendorLeadSourceEnum } from "../../../common/constants/vendor-lead-source.constant";
import { RequiresOtherServiceDescription } from "../../../common/decorators/requires-other-service-description.decorator";

export class AdminCreateVendorDto {
  @ApiProperty({
    description: "Vendor email address",
    example: "vendor@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  email: string;

  @ApiProperty({
    description: "Vendor first name",
    example: "John",
  })
  @IsString({ message: "First name must be a string" })
  @IsNotEmpty({ message: "First name is required" })
  first_name: string;

  @ApiProperty({
    description: "Vendor last name",
    example: "Doe",
  })
  @IsString({ message: "Last name must be a string" })
  @IsNotEmpty({ message: "Last name is required" })
  last_name: string;

  @ApiPropertyOptional({
    description: "Vendor phone number",
    example: "1234567890",
  })
  @IsOptional()
  @IsString({ message: "Phone number must be a string" })
  phone_number?: string;

  @ApiPropertyOptional({
    description: "Vendor country code",
    example: "+1",
  })
  @IsOptional()
  @IsString({ message: "Country code must be a string" })
  country_code?: string;

  @ApiPropertyOptional({
    description: "Vendor business address",
    example: "123 Main St, City, State 12345",
  })
  @IsOptional()
  @IsString({ message: "Address must be a string" })
  address?: string;

  @ApiProperty({
    description: "Vendor business name",
    example: "ABC Company Ltd",
  })
  @IsString({ message: "Business name must be a string" })
  @IsNotEmpty({ message: "Business name is required" })
  business_name: string;

  @ApiPropertyOptional({
    description: "Vendor business license number",
    example: "BL123456789",
  })
  @IsOptional()
  @IsString({ message: "Business license number must be a string" })
  business_license_number?: string;

  @ApiProperty({
    description: "Vendor service categories (multi-select)",
    example: ["PLUMBING", "ELECTRICAL"],
    isArray: true,
  })
  @Transform(({ value }) =>
    normalizeServiceCategories(Array.isArray(value) ? value : []),
  )
  @IsArray({ message: "Service categories must be an array" })
  @ArrayMinSize(1, { message: "At least one service category is required" })
  @IsString({ each: true, message: "Each service category must be a string" })
  service_categories: string[];

  @ApiPropertyOptional({
    description:
      "Required when Other is selected. Describes the specific service the vendor offers.",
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
    description:
      "Vendor service area zip codes. Can be empty when base_zip_code is provided.",
    example: ["12345", "67890"],
    isArray: true,
  })
  @IsOptional()
  @IsArray({ message: "Service zip codes must be an array" })
  @IsString({ each: true, message: "Each zip code must be a string" })
  service_zip_codes?: string[];

  @ApiPropertyOptional({
    description:
      "Vendor base zip code used as the center point for service radius calculations.",
    example: "12345",
  })
  @IsOptional()
  @IsString({ message: "Base zip code must be a string" })
  base_zip_code?: string;

  @ApiPropertyOptional({
    description: "How this vendor heard about us",
    enum: VendorLeadSourceEnum,
    example: VendorLeadSourceEnum.GOOGLE,
  })
  @IsOptional()
  @IsEnum(VendorLeadSourceEnum, {
    message: `Referred by must be one of: ${Object.values(VendorLeadSourceEnum).join(", ")}`,
  })
  referred_by?: VendorLeadSourceEnum;

  @ApiPropertyOptional({
    description:
      "Business documents uploaded by admin for the vendor. Optional.",
    type: "array",
    items: {
      type: "object",
      properties: {
        documentType: { type: "string", enum: Object.values(DocumentTypeEnum) },
        fileUrl: { type: "string" },
        fileName: { type: "string" },
        fileSize: { type: "number" },
        mimeType: { type: "string" },
        description: { type: "string" },
      },
    },
    required: false,
  })
  @IsOptional()
  @IsArray({ message: "Business documents must be an array" })
  business_documents?: Array<{
    documentType: DocumentTypeEnum;
    fileUrl: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    description?: string;
  }>;
}

