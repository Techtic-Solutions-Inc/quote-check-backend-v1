import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsString,
  IsOptional,
  IsNumber,
  IsMongoId,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

// Admin query DTO for vendor submitted quotes by customer quote upload ID
export class AdminVendorSubmittedQuotesQueryDto {
  @ApiProperty({
    description: "Customer quote upload ID",
    example: "507f1f77bcf86cd799439011",
  })
  @IsMongoId()
  quote_upload_id: string;

  @ApiPropertyOptional({
    description: "Page number for pagination",
    example: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: "Number of items per page",
    example: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: "Search term for vendor business name or customer name",
    example: "ABC",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by vendor bid status",
    example: "pending",
    enum: ["pending", "approved", "rejected", "closed"],
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({
    description: "Filter by service category",
    example: "electrical",
  })
  @IsOptional()
  @IsString()
  service_category?: string;

  @ApiPropertyOptional({
    description: "Filter by ZIP code",
    example: "10001",
  })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    example: "created_at",
    enum: ["created_at", "status", "service_category"],
  })
  @IsOptional()
  @IsString()
  sort_by?: string = "created_at";

  @ApiPropertyOptional({
    description: "Sort order",
    example: "desc",
    enum: ["asc", "desc"],
  })
  @IsOptional()
  @IsString()
  sort_order?: "asc" | "desc" = "desc";

  @ApiPropertyOptional({
    description: "Filter by date range - start date (ISO string)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @IsOptional()
  @IsString()
  date_from?: string;

  @ApiPropertyOptional({
    description: "Filter by date range - end date (ISO string)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @IsOptional()
  @IsString()
  date_to?: string;
}

// Admin query DTO for vendor submitted quote details (no pagination needed for single item)
export class AdminVendorSubmittedQuoteDetailsQueryDto {
  // No query parameters needed for single item detail endpoint
}

// Vendor submitted quote response DTO
export class AdminVendorSubmittedQuoteDto {
  @ApiProperty({
    description: "Vendor bid submission ID",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "Vendor bid submission ID (alias for _id)",
    example: "507f1f77bcf86cd799439011",
  })
  vendor_bid_submission_id: string;

  @ApiProperty({
    description: "Invite bid ID",
    example: "507f1f77bcf86cd799439012",
  })
  invite_bid_id: string;

  @ApiProperty({
    description: "Vendor ID",
    example: "507f1f77bcf86cd799439013",
  })
  vendor_id: string;

  @ApiProperty({
    description: "Vendor user ID",
    example: "507f1f77bcf86cd799439014",
  })
  vendor_user_id: string;

  @ApiProperty({
    description: "Customer ID",
    example: "507f1f77bcf86cd799439015",
  })
  customer_id: string;

  @ApiProperty({
    description: "Vendor quote upload ID",
    example: "507f1f77bcf86cd799439016",
  })
  quote_upload_id: string;

  @ApiProperty({
    description: "Processed quote ID",
    example: "507f1f77bcf86cd799439017",
    required: false,
  })
  processed_quote_id?: string;

  @ApiProperty({
    description: "Message from vendor to customer",
    example: "We can complete this project within 2 weeks.",
    required: false,
  })
  message_to_customer?: string;

  @ApiProperty({
    description: "Status of the bid submission",
    example: "pending",
    enum: ["pending", "approved", "rejected", "closed"],
  })
  status: string;

  @ApiProperty({
    description: "Whether customer has viewed this bid",
    example: false,
  })
  customer_viewed: boolean;

  @ApiProperty({
    description: "When customer viewed this bid",
    example: "2024-01-15T10:30:00.000Z",
    required: false,
  })
  customer_viewed_at?: Date;

  @ApiProperty({
    description: "Service category",
    example: "electrical",
  })
  service_category: string;

  @ApiProperty({
    description: "ZIP code",
    example: "10001",
  })
  zip_code: string;

  @ApiProperty({
    description: "Vendor information",
    type: Object,
    additionalProperties: true,
  })
  vendor: any;

  @ApiProperty({
    description: "Customer information",
    type: Object,
    additionalProperties: true,
  })
  customer: any;

  @ApiProperty({
    description: "Vendor quote upload information",
    type: Object,
    additionalProperties: true,
  })
  vendor_quote_upload: any;

  @ApiProperty({
    description: "Processed quote information",
    type: Object,
    additionalProperties: true,
    required: false,
  })
  processed_quote?: any;

  @ApiProperty({
    description: "Merged quote and vendor prices comparison",
    type: Array,
    required: false,
  })
  mergedQuoteAndVendor?: any[];

  @ApiProperty({
    description: "Creation date",
    example: "2024-01-15T10:30:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Update date",
    example: "2024-01-15T10:30:00.000Z",
  })
  updated_at: Date;
}

// Vendor submitted quotes list response DTO
export class AdminVendorSubmittedQuotesListResponseDto {
  @ApiProperty({
    description: "Array of vendor submitted quotes",
    type: [AdminVendorSubmittedQuoteDto],
  })
  vendor_submitted_quotes: AdminVendorSubmittedQuoteDto[];

  @ApiProperty({
    description: "Total number of vendor submitted quotes matching the filters",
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

  @ApiProperty({
    description: "Success message",
    example: "Vendor submitted quotes retrieved successfully",
  })
  message: string;
}

// Vendor submitted quote details response DTO
export class AdminVendorSubmittedQuoteDetailsResponseDto {
  @ApiProperty({
    description: "Vendor submitted quote details",
    type: AdminVendorSubmittedQuoteDto,
  })
  vendor_submitted_quote: AdminVendorSubmittedQuoteDto;

  @ApiProperty({
    description: "Success message",
    example: "Vendor submitted quote details retrieved successfully",
  })
  message: string;
}

// Admin query DTO for approved vendor bids by customer quote upload ID
export class AdminApprovedVendorBidsQueryDto {
  @ApiProperty({
    description: "Customer quote upload ID",
    example: "695cd1ff86fa1617463e6e58",
  })
  @IsMongoId()
  quote_upload_id: string;
}

// Approved vendor bid response DTO
export class AdminApprovedVendorBidsResponseDto {
  @ApiProperty({
    description: "Customer quote upload information",
    type: Object,
  })
  quote_upload: any;

  @ApiProperty({
    description: "Customer processed quote information",
    type: Object,
    required: false,
  })
  processed_quote?: any;

  @ApiProperty({
    description: "Array of approved vendor bid submissions",
    type: [AdminVendorSubmittedQuoteDto],
  })
  approved_vendor_bids: AdminVendorSubmittedQuoteDto[];

  @ApiProperty({
    description: "Total number of approved vendor bids",
    example: 1,
  })
  total_approved: number;

  @ApiProperty({
    description: "Success message",
    example: "Approved vendor bid details retrieved successfully",
  })
  message: string;
}
