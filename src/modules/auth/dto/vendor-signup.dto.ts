import {
  IsEmail,
  IsString,
  MinLength,
  Matches,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ArrayMinSize,
  ValidateNested,
  IsNumber,
  ValidateIf,
  IsEnum,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Match } from "@/common/decorators/match.decorator";
import { Transform, Type } from "class-transformer";
import {
  ServiceCategoryEnum,
  normalizeServiceCategories,
} from "../../../common/constants/service-categories.constant";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";
import { VendorLeadSourceEnum } from "../../../common/constants/vendor-lead-source.constant";
import { RequiresOtherServiceDescription } from "../../../common/decorators/requires-other-service-description.decorator";
// import { ContainsRequiredDocuments } from "../../../common/decorators/contains-required-documents.decorator"; // Commented: documents no longer mandatory

export class VendorSignupDto {
  @ApiProperty({
    description: "Vendor email address",
    example: "vendor@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiProperty({
    description:
      "Vendor password - must contain at least 8 characters, 1 uppercase, 1 lowercase, 1 number, and 1 special character",
    example: "SecurePass123!",
  })
  @IsString({ message: "Password must be a string" })
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  password: string;

  @ApiProperty({
    description: "Confirm password - must match the password field",
    example: "SecurePass123!",
  })
  @IsString({ message: "Confirm password must be a string" })
  @IsNotEmpty({ message: "Confirm password is required" })
  @Match("password", { message: "Confirm password must match password" })
  confirm_password: string;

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

  @ApiProperty({
    description: "Vendor phone number",
    example: "1234567890",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Phone number must be a string" })
  phone_number?: string;

  @ApiProperty({
    description: "Vendor country code",
    example: "+1",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Country code must be a string" })
  country_code?: string;

  @ApiPropertyOptional({
    description: "Vendor business address",
    example: "123 Main St, City, State 12345",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Address must be a string" })
  address?: string;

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
      "Vendor base zip code used as the center point for service radius calculations. If not provided, the first service_zip_codes entry can be used as a fallback in the backend.",
    example: "12345",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Base zip code must be a string" })
  base_zip_code?: string;

  @ApiProperty({
    description: "How the vendor heard about the platform (lead source)",
    example: VendorLeadSourceEnum.GOOGLE,
    enum: VendorLeadSourceEnum,
  })
  @IsEnum(VendorLeadSourceEnum, {
    message: `referred_by must be one of: ${Object.values(VendorLeadSourceEnum).join(", ")}`,
  })
  @IsNotEmpty({ message: "Referred by is required" })
  referred_by: VendorLeadSourceEnum;

  // VENDOR REGISTRATION: Business documents no longer mandatory - commented out to allow registration without documents (can be re-enabled later)
  @ApiPropertyOptional({
    description:
      "Business documents uploaded by frontend. Optional during registration. Vendors can submit documents later from their profile.",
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
  //   // Check if any selected service category requires a license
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
    description: "Document type",
    example: "business_license",
    enum: DocumentTypeEnum,
  })
  @IsString({ message: "Document type must be a string" })
  @IsNotEmpty({ message: "Document type is required" })
  documentType: DocumentTypeEnum;

  @ApiProperty({
    description: "File URL",
    example: "https://example.com/file.pdf",
  })
  @IsString({ message: "File URL must be a string" })
  @IsNotEmpty({ message: "File URL is required" })
  fileUrl: string;

  @ApiProperty({
    description: "File name",
    example: "business_license.pdf",
  })
  @IsString({ message: "File name must be a string" })
  @IsNotEmpty({ message: "File name is required" })
  fileName: string;

  @ApiProperty({
    description: "File size in bytes",
    example: 1024000,
  })
  @IsNumber({}, { message: "File size must be a number" })
  @IsNotEmpty({ message: "File size is required" })
  fileSize: number;

  @ApiProperty({
    description: "MIME type",
    example: "application/pdf",
  })
  @IsString({ message: "MIME type must be a string" })
  @IsNotEmpty({ message: "MIME type is required" })
  mimeType: string;

  @ApiProperty({
    description: "Document description",
    example: "Business license document",
    required: false,
  })
  @IsString()
  @IsOptional()
  description?: string;
}
