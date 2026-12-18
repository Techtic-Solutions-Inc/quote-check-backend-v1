import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

/**
 * Common pagination metadata
 */
export class PaginationDto {
  @ApiProperty({ description: "Current page number", example: 1 })
  page: number;

  @ApiProperty({ description: "Number of items per page", example: 10 })
  limit: number;

  @ApiProperty({ description: "Total number of items", example: 100 })
  total: number;

  @ApiProperty({ description: "Total number of pages", example: 10 })
  total_pages: number;

  @ApiProperty({ description: "Whether there is a next page", example: true })
  has_next: boolean;

  @ApiProperty({ description: "Whether there is a previous page", example: false })
  has_prev: boolean;
}

/**
 * Common API response structure for successful responses
 */
export class ApiResponseDto<T = any> {
  @ApiProperty({ description: "Indicates if the request was successful", example: true })
  success: boolean;

  @ApiProperty({ description: "HTTP status code", example: 200 })
  status_code: number;

  @ApiProperty({ description: "Response message", example: "Operation completed successfully" })
  message: string;

  @ApiProperty({ description: "Response data", required: false })
  data?: T;

  @ApiProperty({ description: "Pagination information", type: PaginationDto, required: false })
  pagination?: PaginationDto;

  @ApiProperty({ description: "Response timestamp", example: "2024-01-15T10:30:00.000Z" })
  timestamp: string;

  @ApiPropertyOptional({ description: "Additional metadata", required: false })
  meta?: Record<string, any>;
}

/**
 * Common API response structure for error responses
 */
export class ApiErrorResponseDto {
  @ApiProperty({ description: "Indicates if the request was successful", example: false })
  success: boolean;

  @ApiProperty({ description: "HTTP status code", example: 400 })
  status_code: number;

  @ApiProperty({ description: "Error message", example: "Bad Request" })
  message: string;

  @ApiProperty({ description: "Error details", required: false })
  errors?: any;

  @ApiProperty({ description: "Response timestamp", example: "2024-01-15T10:30:00.000Z" })
  timestamp: string;

  @ApiPropertyOptional({ description: "Error code", required: false })
  error_code?: string;
}

/**
 * Generic success response for single item
 */
export class SuccessResponse<T = any> {
  @ApiProperty({ description: "Indicates if the request was successful", example: true })
  success: boolean;

  @ApiProperty({ description: "HTTP status code", example: 200 })
  status_code: number;

  @ApiProperty({ description: "Response message", example: "Operation completed successfully" })
  message: string;

  @ApiProperty({ description: "Response data" })
  data: T;

  @ApiProperty({ description: "Response timestamp", example: "2024-01-15T10:30:00.000Z" })
  timestamp: string;
}

/**
 * Generic success response for list with pagination
 */
export class PaginatedResponse<T = any> {
  @ApiProperty({ description: "Indicates if the request was successful", example: true })
  success: boolean;

  @ApiProperty({ description: "HTTP status code", example: 200 })
  status_code: number;

  @ApiProperty({ description: "Response message", example: "Data retrieved successfully" })
  message: string;

  @ApiProperty({ description: "Array of data items", type: [Object] })
  data: T[];

  @ApiProperty({ description: "Pagination information", type: PaginationDto })
  pagination: PaginationDto;

  @ApiProperty({ description: "Response timestamp", example: "2024-01-15T10:30:00.000Z" })
  timestamp: string;
}

/**
 * Generic success response for list without pagination
 */
export class ListResponse<T = any> {
  @ApiProperty({ description: "Indicates if the request was successful", example: true })
  success: boolean;

  @ApiProperty({ description: "HTTP status code", example: 200 })
  status_code: number;

  @ApiProperty({ description: "Response message", example: "Data retrieved successfully" })
  message: string;

  @ApiProperty({ description: "Array of data items", type: [Object] })
  data: T[];

  @ApiProperty({ description: "Total count of items", example: 25 })
  total: number;

  @ApiProperty({ description: "Response timestamp", example: "2024-01-15T10:30:00.000Z" })
  timestamp: string;
}

/**
 * Response for delete operations
 */
export class DeleteResponse {
  @ApiProperty({ description: "Indicates if the request was successful", example: true })
  success: boolean;

  @ApiProperty({ description: "HTTP status code", example: 200 })
  status_code: number;

  @ApiProperty({ description: "Success message", example: "Item deleted successfully" })
  message: string;

  @ApiProperty({ description: "Response timestamp", example: "2024-01-15T10:30:00.000Z" })
  timestamp: string;
}
