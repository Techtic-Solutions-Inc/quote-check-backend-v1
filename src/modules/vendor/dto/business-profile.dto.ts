import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsString,
  IsNotEmpty,
  IsArray,
  ArrayMinSize,
  IsOptional,
  ValidateNested,
  IsNumber,
  ValidateIf,
  MinLength,
} from "class-validator";
import { Transform, Type } from "class-transformer";
import {
  ServiceCategoryEnum,
  normalizeServiceCategories,
} from "../../../common/constants/service-categories.constant";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";
import { RequiresOtherServiceDescription } from "../../../common/decorators/requires-other-service-description.decorator";
// import { ContainsRequiredDocuments } from "../../../common/decorators/contains-required-documents.decorator"; // Commented: documents no longer mandatory

export class BusinessProfileDto {
  @ApiProperty({
    description: "User email address",
    example: "vendor@example.com",
    required: true,
  })
  @IsString({ message: "Email must be a string" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiProperty({
    description: "Vendor business name",
    example: "ABC Company Ltd",
    required: true,
  })
  @IsString({ message: "Business name must be a string" })
  @IsNotEmpty({ message: "Business name is required" })
  business_name: string;

  @ApiPropertyOptional({
    description:
      "Vendor business license number.",
    example: "BL123456789",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Business license number must be a string" })
  business_license_number?: string;

  @ApiProperty({
    description: "Vendor service categories (multi-select)",
    example: ["plumbing", "electrical"],
    required: true,
    enum: ServiceCategoryEnum,
    isArray: true,
  })
  @Transform(({ value }) =>
    normalizeServiceCategories(Array.isArray(value) ? value : []),
  )
  @IsArray({ message: "Service categories must be an array" })
  @ArrayMinSize(1, { message: "At least one service category is required" })
  @IsString({ each: true, message: "Each service category must be a string" })
  @IsNotEmpty({ each: true, message: "Service categories cannot be empty" })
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

  @ApiProperty({
    description:
      "Vendor service area zip codes. Required when base_zip_code is not provided. When base_zip_code is provided, this can be empty and only the radius logic will be used.",
    example: ["12345", "67890"],
    required: false,
  })
  @ValidateIf((o) => !o.base_zip_code)
  @IsArray({ message: "Service zip codes must be an array" })
  @ArrayMinSize(1, { message: "At least one service zip code is required" })
  @IsString({ each: true, message: "Each zip code must be a string" })
  @IsNotEmpty({ each: true, message: "Zip codes cannot be empty" })
  @IsOptional()
  service_zip_codes?: string[];

  @ApiPropertyOptional({
    description:
      "Vendor base zip code used as the center point for service radius calculations",
    example: "12345",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Base zip code must be a string" })
  base_zip_code?: string;

  @ApiProperty({
    description: "Vendor business address",
    example: "123 Main St, City, State 12345",
    required: false,
  })
  @IsString({ message: "Address must be a string" })
  @IsOptional()
  address?: string;

  // VENDOR REGISTRATION: Business documents no longer mandatory - commented out (can be re-enabled later)
  @ApiPropertyOptional({
    description:
      "Business documents uploaded by frontend. Optional. Vendors can submit documents later from their profile.",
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
  // @ValidateIf((o) => {
  //   if (!o.service_categories || !Array.isArray(o.service_categories)) {
  //     return false;
  //   }
  //   return o.service_categories.some((category: string) =>
  //     LICENSE_REQUIRED_CATEGORIES.includes(category as ServiceCategoryEnum)
  //   );
  // })
  @IsArray({ message: "Business documents must be an array" })
  // @ArrayMinSize(3, {
  //   message:
  //     "All required documents must be uploaded: Business License, Workman's Compensation, and Insurance Certificate.",
  // })
  // @ContainsRequiredDocuments({
  //   message:
  //     "All required documents must be uploaded: Business License, Workman's Compensation, and Insurance Certificate.",
  // })
  @ValidateNested({ each: true })
  @Type(() => BusinessDocumentDto)
  @IsOptional()
  business_documents?: BusinessDocumentDto[];
}

export class BusinessDocumentDto {
  @ApiProperty({
    description: "Type of vendor document",
    example: "business_license",
    enum: DocumentTypeEnum,
  })
  @IsString()
  @IsNotEmpty()
  documentType: DocumentTypeEnum;

  @ApiProperty({
    description: "File URL after successful upload",
    example:
      "https://s3.amazonaws.com/bucket/vendor-documents/business_license.pdf",
  })
  @IsString()
  @IsNotEmpty()
  fileUrl: string;

  @ApiProperty({
    description: "Original filename",
    example: "business_license_2024.pdf",
  })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({
    description: "File size in bytes",
    example: 1024000,
  })
  @IsNumber()
  @IsNotEmpty()
  fileSize: number;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
  })
  @IsString()
  @IsNotEmpty()
  mimeType: string;

  @ApiProperty({
    description: "Optional description of the document",
    example: "Business license for 2024",
    required: false,
  })
  @IsString()
  @IsOptional()
  description?: string;
}

export class BusinessProfileResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Business profile updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated business profile data",
    type: "object",
    properties: {
      id: { type: "string" },
      business_name: { type: "string" },
      business_license_number: { type: "string" },
      service_categories: { type: "array", items: { type: "string" } },
      service_zip_codes: { type: "array", items: { type: "string" } },
      base_zip_code: { type: "string" },
      address: { type: "string" },
      status: { type: "string" },
      has_business_profile: { type: "boolean" },
      business_documents: { type: "array" },
    },
  })
  business_profile: {
    id: string;
    business_name: string;
    business_license_number: string;
    service_categories: string[];
    service_zip_codes: string[];
    base_zip_code?: string;
    address?: string;
    status: string;
    has_business_profile: boolean;
    business_documents: any[];
  };
}
