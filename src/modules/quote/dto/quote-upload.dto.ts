import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsMongoId,
  Min,
  Max,
} from "class-validator";
import { Type, Transform } from "class-transformer";

export class QuoteUploadDto {
  @ApiProperty({
    description: "Name of the uploaded file",
    example: "electrical_quote_2024.pdf",
  })
  @IsString()
  @IsNotEmpty()
  file_name: string;

  @ApiProperty({
    description: "URL of the uploaded file",
    example: "https://s3.amazonaws.com/bucket/quote-documents/...",
  })
  @IsString()
  @IsNotEmpty()
  file_url: string;

  @ApiProperty({
    description: "Size of the file in bytes",
    example: 1048576,
  })
  @IsNumber()
  file_size: number;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
  })
  @IsString()
  @IsNotEmpty()
  mime_type: string;

  @ApiPropertyOptional({
    description:
      "Storage path/key. Optional if file_url is set — derived automatically. Development: uploads/quote-documents/... Production: quote-documents/...",
    example: "uploads/quote-documents/1234567890-uuid-file.png",
  })
  @IsString()
  @IsOptional()
  file_path?: string;

  @ApiPropertyOptional({
    description: "Name of the contractor",
    example: "ABC Electrical Services",
    required: false,
  })
  @IsString()
  @IsOptional()
  contractor_name?: string;

  @ApiPropertyOptional({
    description: "Type of project/service",
    example: "electrical",
    required: false,
  })
  @IsString()
  @IsOptional()
  project_type?: string;

  @ApiPropertyOptional({
    description: "Location of the project",
    example: "New York, NY",
    required: false,
  })
  @IsString()
  @IsOptional()
  location?: string;

  @ApiPropertyOptional({
    description: "ZIP code of the project location",
    example: "10001",
    required: false,
  })
  @IsString()
  @IsOptional()
  zip_code?: string;

  @ApiPropertyOptional({
    description:
      "AI service to use for processing (openai or gemini). Defaults to gemini if not specified.",
    example: "gemini",
    enum: ["openai", "gemini"],
    required: false,
  })
  @IsString()
  @IsOptional()
  ai_service?: "openai" | "gemini";
}

export class QuoteUploadResponseDto {
  @ApiProperty({
    description: "Indicates if the operation was successful",
    example: true,
  })
  success: boolean;

  @ApiProperty({
    description: "ID of the uploaded quote",
    example: "507f1f77bcf86cd799439011",
  })
  upload_id: string;

  @ApiProperty({
    description: "URL of the uploaded file",
    example: "https://s3.amazonaws.com/bucket/quote-documents/...",
  })
  file_url: string;

  @ApiProperty({
    description: "Current analysis status",
    example: "pending",
    enum: ["pending", "processing", "completed", "failed"],
  })
  analysis_status: string;

  @ApiProperty({
    description: "Success or error message",
    example: "Quote upload details saved successfully",
  })
  message: string;

  @ApiProperty({
    description: "Estimated processing time in seconds",
    example: 300,
  })
  estimated_processing_time: number;

  @ApiProperty({
    description: "Current total upload count for the user",
    example: 2,
  })
  current_upload_count: number;

  @ApiProperty({
    description: "Remaining uploads available for the user",
    example: 48,
  })
  remaining_uploads: number;

  @ApiProperty({
    description: "Name of the user's current subscription plan",
    example: "Premium Plan",
    required: false,
  })
  plan_name?: string;

  @ApiProperty({
    description: "Total quote upload limit for the user's plan",
    example: 50,
    required: false,
  })
  plan_limit?: number;

  @ApiProperty({
    description: "Admin-set quote upload limit override (if set by admin)",
    example: 100,
    required: false,
  })
  admin_quote_upload_limit?: number | null;
}

export class QuoteUploadListResponseDto {
  @ApiProperty({
    description: "Array of quote uploads",
    type: "array",
    items: {
      type: "object",
      properties: {
        _id: { type: "string", example: "507f1f77bcf86cd799439011" },
        uploader_id: { type: "string", example: "507f1f77bcf86cd799439012" },
        uploader_role: { type: "string", example: "customer" },
        file_name: { type: "string", example: "electrical_quote_2024.pdf" },
        file_url: {
          type: "string",
          example: "https://s3.amazonaws.com/bucket/...",
        },
        file_size: { type: "number", example: 1048576 },
        mime_type: { type: "string", example: "application/pdf" },
        file_path: { type: "string", example: "quote-documents/..." },
        contractor_name: { type: "string", example: "ABC Electrical Services" },
        service_type: { type: "string", example: "electrical" },
        location: { type: "string", example: "New York, NY" },
        zip_code: { type: "string", example: "10001" },
        created_at: { type: "string", example: "2024-01-15T10:30:00.000Z" },
        updated_at: { type: "string", example: "2024-01-15T10:30:00.000Z" },
        processed_quote: { type: "object", nullable: true },
        bids_received_count: {
          type: "number",
          example: 3,
          description:
            "Number of bids received from vendors for this quote upload",
        },
        has_bids_received: {
          type: "boolean",
          example: true,
          description: "Whether any vendor has submitted a bid for this quote",
        },
      },
    },
  })
  uploads: any[];

  @ApiProperty({
    description: "Total number of uploads matching the filters",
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
    description: "Total lifetime uploads for the user",
    example: 50,
  })
  lifetime_uploads: number;

  @ApiProperty({
    description: "Current cycle uploads for the user",
    example: 5,
  })
  current_cycle_uploads: number;

  @ApiProperty({
    description:
      "Average fairness score across user's processed quotes (0-100)",
    example: 66.4,
    required: false,
  })
  average_fairness_score?: number | null;

  @ApiProperty({
    description: "Success message",
    example: "Quote uploads retrieved successfully",
  })
  message: string;
}

export class QuoteUploadDetailResponseDto {
  @ApiProperty({
    description: "Quote upload details",
    type: "object",
    properties: {
      _id: { type: "string", example: "507f1f77bcf86cd799439011" },
      uploader_id: { type: "string", example: "507f1f77bcf86cd799439012" },
      uploader_role: { type: "string", example: "customer" },
      file_name: { type: "string", example: "electrical_quote_2024.pdf" },
      file_url: {
        type: "string",
        example: "https://s3.amazonaws.com/bucket/...",
      },
      file_size: { type: "number", example: 1048576 },
      mime_type: { type: "string", example: "application/pdf" },
      file_path: { type: "string", example: "quote-documents/..." },
      contractor_name: { type: "string", example: "ABC Electrical Services" },
      service_type: { type: "string", example: "electrical" },
      location: { type: "string", example: "New York, NY" },
      zip_code: { type: "string", example: "10001" },
      created_at: { type: "string", example: "2024-01-15T10:30:00.000Z" },
      updated_at: { type: "string", example: "2024-01-15T10:30:00.000Z" },
    },
  })
  upload: any;

  @ApiProperty({
    description: "Success message",
    example: "Quote upload details retrieved successfully",
  })
  message: string;
}

export class QuoteUploadDeleteResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Quote upload deleted successfully",
  })
  message: string;
}

export class QuoteUploadCancelResponseDto {
  @ApiProperty({
    description: "Success indicator",
    example: true,
  })
  success: boolean;

  @ApiProperty({
    description: "Success message",
    example: "Quote upload cancelled successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated quote upload count after cancellation",
    example: 2,
  })
  current_upload_count: number;

  @ApiProperty({
    description: "Remaining uploads allowed",
    example: 3,
  })
  remaining_uploads: number;

  @ApiProperty({
    description: "Plan name",
    example: "Premium Plan",
  })
  plan_name: string;

  @ApiProperty({
    description: "Plan limit for uploads",
    example: 5,
  })
  plan_limit: number;

  @ApiProperty({
    description: "Admin-set quote upload limit override (if set by admin)",
    example: 100,
    required: false,
  })
  admin_quote_upload_limit?: number | null;
}

export class QuoteUploadLimitExceededResponseDto {
  @ApiProperty({
    description: "Indicates if the operation was successful",
    example: false,
  })
  success: boolean;

  @ApiProperty({
    description: "Error message indicating limit exceeded",
    example:
      "Quote upload limit reached. Please upgrade your plan to upload more quotes.",
  })
  message: string;

  @ApiProperty({
    description: "Current upload count for the user",
    example: 3,
  })
  current_count: number;

  @ApiProperty({
    description: "Maximum allowed uploads for current plan",
    example: 3,
  })
  limit: number;

  @ApiProperty({
    description: "Message suggesting plan upgrade",
    example: "Upgrade to a higher plan to increase your quote upload limit.",
  })
  upgrade_message: string;
}

// Legacy query DTO for user_id parameter (kept for backward compatibility)
export class LegacyAdminQuoteQueryDto {
  @ApiPropertyOptional({
    description:
      "User ID to filter quotes (required for admin/subadmin access)",
    example: "507f1f77bcf86cd799439011",
  })
  @IsOptional()
  @IsMongoId()
  user_id?: string;
}

// Enhanced query DTO for quote uploads with pagination, search, sorting, and filters
export class QuoteUploadsQueryDto {
  @ApiPropertyOptional({
    description: "User ID to filter quotes (admin/subadmin only)",
    example: "507f1f77bcf86cd799439011",
  })
  @IsOptional()
  @IsMongoId()
  user_id?: string;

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
    description: "Search term for file name, contractor name, or location",
    example: "electrical",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by service type",
    example: "electrical",
  })
  @IsOptional()
  @IsString()
  service_type?: string;

  @ApiPropertyOptional({
    description: "Filter by contractor name",
    example: "ABC Electrical Services",
  })
  @IsOptional()
  @IsString()
  contractor_name?: string;

  @ApiPropertyOptional({
    description: "Filter by location",
    example: "New York",
  })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({
    description: "Filter by ZIP code",
    example: "10001",
  })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({
    description: "Filter by file type (MIME type)",
    example: "application/pdf",
  })
  @IsOptional()
  @IsString()
  mime_type?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    example: "created_at",
    enum: [
      "created_at",
      "file_name",
      "file_size",
      "contractor_name",
      "service_type",
    ],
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

  @ApiPropertyOptional({
    description: "Filter by upload period",
    example: "lifetime",
    enum: ["lifetime", "current_cycle", "this_month", "this_year"],
  })
  @IsOptional()
  @IsString()
  period?: "lifetime" | "current_cycle" | "this_month" | "this_year";

  @ApiPropertyOptional({
    description: "Filter by processing status",
    example: "completed",
    enum: ["processing", "completed", "failed"],
  })
  @IsOptional()
  @IsString()
  processing_status?: "processing" | "completed" | "failed";

  @ApiPropertyOptional({
    description:
      "Filter by vendor name (from processed_quote.vendor_info.name)",
    example: "Pacific Tree Care & Services, Inc.",
  })
  @IsOptional()
  @IsString()
  vendor_name?: string;

  @ApiPropertyOptional({
    description: "Minimum overall fairness score (0-100) from processed quote",
    example: 40,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  min_fairness_score?: number;

  @ApiPropertyOptional({
    description: "Maximum overall fairness score (0-100) from processed quote",
    example: 85,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  max_fairness_score?: number;
}

// Admin quote query DTO with customer data filtering
export class AdminQuoteQueryDto {
  @ApiPropertyOptional({
    description: "User ID to filter quotes",
    example: "507f1f77bcf86cd799439011",
  })
  @IsOptional()
  @IsMongoId()
  user_id?: string;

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
    description:
      "Search term for file name, contractor name, location, or customer name",
    example: "electrical",
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filter by service type",
    example: "electrical",
  })
  @IsOptional()
  @IsString()
  service_type?: string;

  @ApiPropertyOptional({
    description: "Filter by contractor name",
    example: "ABC Electrical Services",
  })
  @IsOptional()
  @IsString()
  contractor_name?: string;

  @ApiPropertyOptional({
    description: "Filter by location",
    example: "New York",
  })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({
    description: "Filter by ZIP code",
    example: "10001",
  })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({
    description: "Filter by file type (MIME type)",
    example: "application/pdf",
  })
  @IsOptional()
  @IsString()
  mime_type?: string;

  @ApiPropertyOptional({
    description: "Filter by customer email",
    example: "customer@example.com",
  })
  @IsOptional()
  @IsString()
  customer_email?: string;

  @ApiPropertyOptional({
    description: "Filter by customer first name",
    example: "John",
  })
  @IsOptional()
  @IsString()
  customer_first_name?: string;

  @ApiPropertyOptional({
    description: "Filter by customer last name",
    example: "Doe",
  })
  @IsOptional()
  @IsString()
  customer_last_name?: string;

  @ApiPropertyOptional({
    description: "Filter by customer phone number",
    example: "+1234567890",
  })
  @IsOptional()
  @IsString()
  customer_phone?: string;

  @ApiPropertyOptional({
    description: "Filter by customer city",
    example: "New York",
  })
  @IsOptional()
  @IsString()
  customer_city?: string;

  @ApiPropertyOptional({
    description: "Filter by customer state",
    example: "NY",
  })
  @IsOptional()
  @IsString()
  customer_state?: string;

  @ApiPropertyOptional({
    description: "Filter by customer country",
    example: "USA",
  })
  @IsOptional()
  @IsString()
  customer_country?: string;

  @ApiPropertyOptional({
    description: "Filter by customer status",
    example: "ACTIVE",
    enum: ["ACTIVE", "INACTIVE", "SUSPENDED", "DELETED"],
  })
  @IsOptional()
  @IsString()
  customer_status?: string;

  @ApiPropertyOptional({
    description: "Filter by email verification status",
    example: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  })
  @IsOptional()
  is_email_verified?: boolean;

  @ApiPropertyOptional({
    description: "Sort field",
    example: "created_at",
    enum: [
      "created_at",
      "file_name",
      "file_size",
      "contractor_name",
      "service_type",
      "customer_email",
      "customer_first_name",
      "customer_last_name",
    ],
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

  @ApiPropertyOptional({
    description: "Filter by upload period",
    example: "lifetime",
    enum: ["lifetime", "current_cycle", "this_month", "this_year"],
  })
  @IsOptional()
  @IsString()
  period?: "lifetime" | "current_cycle" | "this_month" | "this_year";

  @ApiPropertyOptional({
    description:
      'Filter by processing status. "archived" lists archived quotes: archived by an admin or deleted by the customer (all other values list non-archived quotes only).',
    example: "completed",
    enum: ["processing", "completed", "failed", "archived"],
  })
  @IsOptional()
  @IsString()
  processing_status?: "processing" | "completed" | "failed" | "archived";
}

// Admin quote response DTO with customer data
export class AdminQuoteWithCustomerDto {
  @ApiProperty({
    description: "Quote upload ID",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "Uploader ID",
    example: "507f1f77bcf86cd799439012",
  })
  uploader_id: string;

  @ApiProperty({
    description: "Uploader role",
    example: "customer",
  })
  uploader_role: string;

  @ApiProperty({
    description: "File name",
    example: "electrical_quote_2024.pdf",
  })
  file_name: string;

  @ApiProperty({
    description: "File URL",
    example: "https://s3.amazonaws.com/bucket/...",
  })
  file_url: string;

  @ApiProperty({
    description: "File size in bytes",
    example: 1048576,
  })
  file_size: number;

  @ApiProperty({
    description: "MIME type",
    example: "application/pdf",
  })
  mime_type: string;

  @ApiProperty({
    description: "File path",
    example: "quote-documents/...",
  })
  file_path: string;

  @ApiProperty({
    description: "Contractor name",
    example: "ABC Electrical Services",
  })
  contractor_name: string;

  @ApiProperty({
    description: "Service type",
    example: "electrical",
  })
  service_type: string;

  @ApiProperty({
    description: "Location",
    example: "New York, NY",
  })
  location: string;

  @ApiProperty({
    description: "ZIP code",
    example: "10001",
  })
  zip_code: string;

  @ApiProperty({
    description: "Upload creation date",
    example: "2024-01-15T10:30:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Upload update date",
    example: "2024-01-15T10:30:00.000Z",
  })
  updated_at: Date;

  @ApiPropertyOptional({
    description:
      "Admin archive date (only set on archived quotes; hidden from the main admin list)",
    example: "2024-01-20T10:30:00.000Z",
  })
  archived_at?: Date;

  @ApiPropertyOptional({
    description:
      "Date the customer deleted the quote (soft delete). Such quotes are listed only under the admin archive.",
    example: "2024-01-20T10:30:00.000Z",
  })
  deleted_at?: Date;

  @ApiProperty({
    description: "Customer information",
    type: "object",
    properties: {
      _id: { type: "string", example: "507f1f77bcf86cd799439012" },
      email: { type: "string", example: "customer@example.com" },
      first_name: { type: "string", example: "John" },
      last_name: { type: "string", example: "Doe" },
      phone_number: { type: "string", example: "+1234567890" },
      country_code: { type: "string", example: "+1" },
      address: { type: "string", example: "123 Main St" },
      city: { type: "string", example: "New York" },
      state: { type: "string", example: "NY" },
      country: { type: "string", example: "USA" },
      zip_code: { type: "string", example: "10001" },
      profile_pic: { type: "string", example: "https://..." },
      status: { type: "string", example: "active" },
      is_email_verified: { type: "boolean", example: true },
      created_at: { type: "string", example: "2024-01-01T00:00:00.000Z" },
      updated_at: { type: "string", example: "2024-01-15T10:30:00.000Z" },
      last_login_at: { type: "string", example: "2024-01-15T09:00:00.000Z" },
    },
  })
  customer: any;

  @ApiProperty({
    description: "Processed quote data",
    type: "object",
    additionalProperties: true,
    nullable: true,
  })
  processed_quote: any;
}

export class AdminQuoteListResponseDto {
  @ApiProperty({
    description: "Array of quotes with customer data",
    type: "array",
    items: { $ref: "#/components/schemas/AdminQuoteWithCustomerDto" },
  })
  quotes: AdminQuoteWithCustomerDto[];

  @ApiProperty({
    description: "Total number of quotes matching the filters",
    example: 150,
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
    example: 15,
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
    description: "Summary statistics",
    type: "object",
    properties: {
      total_quotes: { type: "number", example: 150 },
      total_customers: { type: "number", example: 45 },
      quotes_this_month: { type: "number", example: 25 },
      quotes_this_year: { type: "number", example: 120 },
    },
  })
  summary: {
    total_quotes: number;
    total_customers: number;
    quotes_this_month: number;
    quotes_this_year: number;
  };

  @ApiProperty({
    description: "Success message",
    example: "All quotes with customer data retrieved successfully",
  })
  message: string;
}
