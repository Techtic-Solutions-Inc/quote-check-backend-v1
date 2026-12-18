import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsEnum,
  IsArray,
} from "class-validator";
import { VendorSourceEnum } from "../../../database/schemas/vendor-suggestion.schema";

// Request DTOs
export class GetVendorSuggestionsDto {
  @ApiProperty({
    description: "ID of the processed quote",
    example: "507f1f77bcf86cd799439011",
  })
  @IsString()
  @IsNotEmpty()
  processedQuoteId: string;
}

export class RefetchVendorSuggestionsDto {
  @ApiProperty({
    description: "ID of the processed quote",
    example: "507f1f77bcf86cd799439011",
  })
  @IsString()
  @IsNotEmpty()
  processedQuoteId: string;
}

// Response DTOs
export class VendorLocationDto {
  @ApiProperty({
    description: "Full address of the vendor",
    example: "123 Main St, Los Angeles, CA 90001",
  })
  address: string;

  @ApiPropertyOptional({
    description: "City",
    example: "Los Angeles",
  })
  city?: string;

  @ApiPropertyOptional({
    description: "State",
    example: "CA",
  })
  state?: string;

  @ApiProperty({
    description: "ZIP code",
    example: "90001",
  })
  zip_code: string;

  @ApiPropertyOptional({
    description: "Latitude coordinate",
    example: 34.0522,
  })
  latitude?: number;

  @ApiPropertyOptional({
    description: "Longitude coordinate",
    example: -118.2437,
  })
  longitude?: number;

  @ApiPropertyOptional({
    description: "Distance from customer in miles",
    example: 5.3,
  })
  distance?: number;
}

export class VendorContactInfoDto {
  @ApiPropertyOptional({
    description: "Phone number",
    example: "+1 (555) 123-4567",
  })
  phone?: string;

  @ApiPropertyOptional({
    description: "Email address",
    example: "contact@vendor.com",
  })
  email?: string;

  @ApiPropertyOptional({
    description: "Website URL",
    example: "https://www.vendor.com",
  })
  website?: string;
}

export class SuggestedVendorDetailsDto {
  @ApiProperty({
    description: "Business name of the vendor",
    example: "ABC Plumbing Services",
  })
  business_name: string;

  @ApiProperty({
    description: "Location information",
    type: VendorLocationDto,
  })
  location: VendorLocationDto;

  @ApiPropertyOptional({
    description: "Contact information",
    type: VendorContactInfoDto,
  })
  contact_info?: VendorContactInfoDto;

  @ApiProperty({
    description: "Service categories offered by the vendor",
    example: ["PLUMBING", "HVAC"],
    type: [String],
  })
  service_categories: string[];

  @ApiPropertyOptional({
    description: "Average rating (0-5)",
    example: 4.5,
  })
  rating?: number;

  @ApiPropertyOptional({
    description: "Total number of reviews",
    example: 128,
  })
  total_reviews?: number;

  @ApiPropertyOptional({
    description: "Google Place ID (for Google Maps vendors)",
    example: "ChIJN1t_tDeuEmsRUsoyG83frY4",
  })
  google_place_id?: string;

  @ApiPropertyOptional({
    description: "Business license number (for database vendors)",
    example: "LIC-123456",
  })
  business_license_number?: string;
}

export class VendorSuggestionDto {
  @ApiProperty({
    description: "Unique ID of the suggestion",
    example: "507f1f77bcf86cd799439012",
  })
  id: string;

  @ApiProperty({
    description: "ID of the original quote upload",
    example: "507f1f77bcf86cd799439009",
  })
  quote_id: string;

  @ApiProperty({
    description: "ID of the processed quote",
    example: "507f1f77bcf86cd799439011",
  })
  processed_quote_id: string;

  @ApiProperty({
    description: "ID of the customer",
    example: "507f1f77bcf86cd799439010",
  })
  customer_id: string;

  @ApiPropertyOptional({
    description: "ID of the vendor in our database (if source is DATABASE)",
    example: "507f1f77bcf86cd799439013",
  })
  vendor_id?: string;

  @ApiProperty({
    description: "Source of the vendor suggestion",
    enum: VendorSourceEnum,
    example: VendorSourceEnum.DATABASE,
  })
  source: VendorSourceEnum;

  @ApiProperty({
    description: "Service category for which suggestion was made",
    example: "PLUMBING",
  })
  service_category: string;

  @ApiProperty({
    description: "Customer's ZIP code used for search",
    example: "90001",
  })
  customer_zip_code: string;

  @ApiProperty({
    description: "Suggested vendor details",
    type: SuggestedVendorDetailsDto,
  })
  vendor_details: SuggestedVendorDetailsDto;

  @ApiPropertyOptional({
    description: "Whether this suggestion was contacted by customer",
    example: false,
  })
  is_contacted?: boolean;

  @ApiPropertyOptional({
    description: "Fairness score of the quote",
    example: 45,
  })
  quote_fairness_score?: number;

  @ApiPropertyOptional({
    description: "Customer's subscription type at time of suggestion",
    example: "customer_trial",
  })
  customer_subscription_type?: string;

  @ApiProperty({
    description: "Creation timestamp",
    example: "2025-01-15T10:30:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Last update timestamp",
    example: "2025-01-15T10:30:00.000Z",
  })
  updated_at: Date;
}

export class VendorSuggestionsResponseDto {
  @ApiProperty({
    description: "List of suggested vendors",
    type: [VendorSuggestionDto],
  })
  suggestions: VendorSuggestionDto[];

  @ApiProperty({
    description: "Total number of suggestions returned",
    example: 3,
  })
  total: number;

  @ApiProperty({
    description: "Service category for which suggestions were made",
    example: "PLUMBING",
  })
  service_category: string;

  @ApiProperty({
    description: "Customer's ZIP code",
    example: "90001",
  })
  customer_zip_code: string;

  @ApiProperty({
    description: "Fairness score of the quote",
    example: 45,
  })
  fairness_score: number;

  @ApiProperty({
    description: "Minimum fairness score threshold",
    example: 50,
  })
  min_fairness_threshold: number;

  @ApiProperty({
    description:
      "Whether suggestions were fetched from existing records or newly generated",
    example: "existing",
    enum: ["existing", "new"],
  })
  source_type: "existing" | "new";

  @ApiPropertyOptional({
    description: "Message providing additional context",
    example: "Vendors found in database",
  })
  message?: string;
}
