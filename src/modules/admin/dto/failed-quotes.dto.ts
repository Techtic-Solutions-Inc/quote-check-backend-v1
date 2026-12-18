import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsNumber, IsString, IsOptional, IsDate, IsObject, Min, Max } from "class-validator";
import { Type } from "class-transformer";

// ==================== Query DTOs ====================

/**
 * Query parameters for failed quotes list with pagination and search
 */
export class FailedQuotesQueryDto {
  @ApiPropertyOptional({
    description: "Page number (starts from 1)",
    example: 1,
    minimum: 1,
    default: 1,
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
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: "Search term to find users by first name, last name, or email (partial match, case-insensitive)",
    example: "john",
  })
  @IsOptional()
  @IsString()
  search?: string;
}

// ==================== Response DTOs ====================

/**
 * Response DTO for unread failed quotes count
 */
export class FailedQuotesCountResponseDto {
  @ApiProperty({
    description: "Count of unread failed processed quotes",
    example: 5,
  })
  unread_count: number;
}

/**
 * User details in failed quote response
 */
export class FailedQuoteUserDetailsDto {
  @ApiProperty({
    description: "User ID",
    example: "507f1f77bcf86cd799439011",
  })
  user_id: string;

  @ApiProperty({
    description: "User email",
    example: "user@example.com",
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

  @ApiPropertyOptional({
    description: "User phone number",
    example: "+1234567890",
  })
  phone_number?: string;

  @ApiProperty({
    description: "User role",
    example: "CUSTOMER",
  })
  role: string;

  @ApiProperty({
    description: "Account creation date",
    example: "2024-01-15T10:30:00.000Z",
  })
  created_at: Date;
}

/**
 * Quote upload details in failed quote response
 */
export class FailedQuoteUploadDetailsDto {
  @ApiProperty({
    description: "Quote upload ID",
    example: "507f1f77bcf86cd799439012",
  })
  quote_upload_id: string;

  @ApiProperty({
    description: "File name",
    example: "electrical_quote_2024.pdf",
  })
  file_name: string;

  @ApiProperty({
    description: "File URL",
    example: "https://example.com/uploads/quote.pdf",
  })
  file_url: string;

  @ApiProperty({
    description: "File size in bytes",
    example: 1048576,
  })
  file_size: number;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
  })
  mime_type: string;

  @ApiPropertyOptional({
    description: "Contractor name",
    example: "ABC Electrical Services",
  })
  contractor_name?: string;

  @ApiPropertyOptional({
    description: "Service type",
    example: "electrical",
  })
  service_type?: string;

  @ApiPropertyOptional({
    description: "Location",
    example: "New York, NY",
  })
  location?: string;

  @ApiPropertyOptional({
    description: "ZIP code",
    example: "10001",
  })
  zip_code?: string;

  @ApiProperty({
    description: "Upload date",
    example: "2024-11-06T10:30:00.000Z",
  })
  uploaded_at: Date;
}

/**
 * Single failed quote details
 */
export class FailedQuoteDetailsDto {
  @ApiProperty({
    description: "Processed quote ID",
    example: "507f1f77bcf86cd799439013",
  })
  processed_quote_id: string;

  @ApiProperty({
    description: "Processing error message",
    example: "Failed to extract text from PDF: Invalid file format",
  })
  error_message: string;

  @ApiProperty({
    description: "Processing status",
    example: "failed",
  })
  processing_status: string;

  @ApiProperty({
    description: "Date when processing failed",
    example: "2024-11-06T10:35:00.000Z",
  })
  failed_at: Date;

  @ApiProperty({
    description: "Whether admin has read/reviewed this failed quote",
    example: false,
  })
  admin_read: boolean;

  @ApiProperty({
    description: "User details",
    type: FailedQuoteUserDetailsDto,
  })
  user_details: FailedQuoteUserDetailsDto;

  @ApiProperty({
    description: "Quote upload details",
    type: FailedQuoteUploadDetailsDto,
  })
  quote_details: FailedQuoteUploadDetailsDto;

  @ApiPropertyOptional({
    description: "OpenAI model used for processing",
    example: "gpt-4o",
  })
  openai_model_used?: string;

  @ApiPropertyOptional({
    description: "OCR confidence score",
    example: 85.5,
  })
  ocr_confidence_score?: number;

  @ApiPropertyOptional({
    description: "Processing duration in milliseconds",
    example: 5000,
  })
  processing_duration_ms?: number;
}

/**
 * Response DTO for failed quotes list with pagination
 */
export class FailedQuotesListResponseDto {
  @ApiProperty({
    description: "Total count of failed quotes matching the search criteria",
    example: 50,
  })
  total_count: number;

  @ApiProperty({
    description: "Current page number",
    example: 1,
  })
  current_page: number;

  @ApiProperty({
    description: "Number of items per page",
    example: 10,
  })
  per_page: number;

  @ApiProperty({
    description: "Total number of pages",
    example: 5,
  })
  total_pages: number;

  @ApiProperty({
    description: "List of failed quotes with details",
    type: [FailedQuoteDetailsDto],
  })
  failed_quotes: FailedQuoteDetailsDto[];
}

/**
 * Response DTO for marking quote as read
 */
export class MarkQuoteAsReadResponseDto {
  @ApiProperty({
    description: "Processed quote ID that was marked as read",
    example: "507f1f77bcf86cd799439013",
  })
  processed_quote_id: string;

  @ApiProperty({
    description: "Confirmation message",
    example: "Quote marked as read by admin successfully",
  })
  message: string;
}

