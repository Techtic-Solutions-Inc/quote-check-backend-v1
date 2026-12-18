import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from "@nestjs/swagger";
import { FailedQuotesService } from "../services/failed-quotes.service";
import {
  FailedQuotesCountResponseDto,
  FailedQuotesListResponseDto,
  FailedQuotesQueryDto,
  MarkQuoteAsReadResponseDto,
} from "../dto/failed-quotes.dto";
import { JwtAuthGuard } from "../../../common/guards/jwt.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { RoleEnum } from "../../../common/constants/roles.constant";

@ApiTags("Admin - Failed Quotes Management")
@Controller("admin/failed-quotes")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleEnum.ADMIN)
@ApiBearerAuth()
export class FailedQuotesController {
  constructor(private readonly failedQuotesService: FailedQuotesService) {}

  @Get("unread-count")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get count of unread failed processed quotes",
    description:
      "Fetches the count of failed processed quotes that have not been reviewed by admin yet. This count represents quotes that failed during processing and need admin attention.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Successfully retrieved unread failed quotes count",
    type: FailedQuotesCountResponseDto,
    schema: {
      example: {
        success: true,
        message: "Unread failed quotes count retrieved successfully",
        data: {
          unread_count: 5,
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "Unauthorized - Invalid or missing authentication token",
    schema: {
      example: {
        success: false,
        message: "Unauthorized",
        error: "UNAUTHORIZED",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Forbidden - User does not have admin privileges",
    schema: {
      example: {
        success: false,
        message: "You do not have permission to access this resource",
        error: "FORBIDDEN",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: "Internal server error",
    schema: {
      example: {
        success: false,
        message: "Failed to retrieve unread failed quotes count",
        error: "INTERNAL_SERVER_ERROR",
      },
    },
  })
  async getUnreadFailedQuotesCount() {
    const result = await this.failedQuotesService.getUnreadFailedQuotesCount();
    return {
      success: true,
      message: "Unread failed quotes count retrieved successfully",
      data: result,
    };
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get failed processed quotes with pagination and search",
    description:
      "Fetches failed processed quotes with complete details including error messages, user information, and quote upload details. " +
      "Supports pagination and search by user's first name, last name, or email. " +
      "Note: This endpoint does NOT automatically mark quotes as read. Use the PATCH endpoint to mark individual quotes as read.",
  })
  @ApiQuery({
    name: "page",
    required: false,
    type: Number,
    description: "Page number (default: 1)",
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    required: false,
    type: Number,
    description: "Items per page (default: 10, max: 100)",
    example: 10,
  })
  @ApiQuery({
    name: "search",
    required: false,
    type: String,
    description: "Search term to find users by first name, last name, or email (partial match, case-insensitive)",
    example: "john",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Successfully retrieved failed quotes list with pagination",
    type: FailedQuotesListResponseDto,
    schema: {
      example: {
        success: true,
        message: "Failed quotes retrieved successfully",
        data: {
          total_count: 50,
          current_page: 1,
          per_page: 10,
          total_pages: 5,
          failed_quotes: [
            {
              processed_quote_id: "507f1f77bcf86cd799439013",
              error_message:
                "Failed to extract text from PDF: Invalid file format",
              processing_status: "failed",
              failed_at: "2024-11-06T10:35:00.000Z",
              admin_read: false,
              user_details: {
                user_id: "507f1f77bcf86cd799439011",
                email: "john.doe@example.com",
                first_name: "John",
                last_name: "Doe",
                phone_number: "+1234567890",
                role: "CUSTOMER",
                created_at: "2024-01-15T10:30:00.000Z",
              },
              quote_details: {
                quote_upload_id: "507f1f77bcf86cd799439012",
                file_name: "electrical_quote_2024.pdf",
                file_url: "https://example.com/uploads/quote.pdf",
                file_size: 1048576,
                mime_type: "application/pdf",
                contractor_name: "ABC Electrical Services",
                service_type: "electrical",
                location: "New York, NY",
                zip_code: "10001",
                uploaded_at: "2024-11-06T10:30:00.000Z",
              },
              openai_model_used: "gpt-4o",
              ocr_confidence_score: 85.5,
              processing_duration_ms: 5000,
            },
          ],
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "Unauthorized - Invalid or missing authentication token",
    schema: {
      example: {
        success: false,
        message: "Unauthorized",
        error: "UNAUTHORIZED",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Forbidden - User does not have admin privileges",
    schema: {
      example: {
        success: false,
        message: "You do not have permission to access this resource",
        error: "FORBIDDEN",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: "Internal server error",
    schema: {
      example: {
        success: false,
        message: "Failed to retrieve failed quotes",
        error: "INTERNAL_SERVER_ERROR",
      },
    },
  })
  async getFailedQuotesWithDetails(@Query() query: FailedQuotesQueryDto) {
    const result = await this.failedQuotesService.getFailedQuotesWithDetails(query);
    return {
      success: true,
      message: "Failed quotes retrieved successfully",
      data: result,
    };
  }

  @Patch(":id/mark-as-read")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark a specific failed quote as read by admin",
    description:
      "Marks a specific failed processed quote as read by admin. This will decrease the unread count by 1. " +
      "The quote must exist and have a 'failed' processing status.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Successfully marked the quote as read by admin",
    type: MarkQuoteAsReadResponseDto,
    schema: {
      example: {
        success: true,
        message: "Quote marked as read by admin",
        data: {
          processed_quote_id: "507f1f77bcf86cd799439013",
          message: "Quote marked as read by admin successfully",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Failed quote not found with the provided ID",
    schema: {
      example: {
        success: false,
        message: "Failed processed quote with ID 507f1f77bcf86cd799439013 not found",
        error: "NOT_FOUND",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "Unauthorized - Invalid or missing authentication token",
    schema: {
      example: {
        success: false,
        message: "Unauthorized",
        error: "UNAUTHORIZED",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Forbidden - User does not have admin privileges",
    schema: {
      example: {
        success: false,
        message: "You do not have permission to access this resource",
        error: "FORBIDDEN",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: "Internal server error",
    schema: {
      example: {
        success: false,
        message: "Failed to mark quote as read",
        error: "INTERNAL_SERVER_ERROR",
      },
    },
  })
  async markQuoteAsRead(@Param("id") id: string) {
    const result = await this.failedQuotesService.markQuoteAsReadByAdmin(id);
    return {
      success: true,
      message: "Quote marked as read by admin",
      data: result,
    };
  }
}

