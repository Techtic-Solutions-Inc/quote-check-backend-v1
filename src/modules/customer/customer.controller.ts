import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  Res,
  Header,
} from "@nestjs/common";
import { Response } from "express";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { CustomerService } from "./customer.service";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { UpdateCustomerProfileDto } from "./dto/update-customer-profile.dto";
import { CustomerListDto } from "./dto/customer-list.dto";
import {
  CustomerListResponseDto,
  CustomerDetailResponseDto,
} from "./dto/customer-response.dto";
import {
  UpdateCustomerStatusDto,
  UpdateCustomerStatusResponseDto,
} from "./dto/update-customer-status.dto";
import { RestoreUserDto, RestoreUserResponseDto } from "./dto/restore-user.dto";
import { BulkDeleteCustomersDto } from "./dto/bulk-delete-customers.dto";
import { BulkDeleteResponseDto } from "./dto/bulk-delete-response.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { User } from "../../common/decorators/user.decorator";
import { JWTUserPayload } from "../../common/types/jwt.types";
import {
  PaginatedResponse,
  SuccessResponse,
  DeleteResponse,
} from "../../common/dto/api-response.dto";
import { ResponseInterceptor } from "../../common/interceptors/response.interceptor";
import { ErrorResponseInterceptor } from "../../common/interceptors/error-response.interceptor";

@ApiTags("Customer Management")
@ApiBearerAuth()
@Controller("customers")
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Get("admin")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary:
      "Get all customers with advanced filtering, search, and pagination",
    description:
      "Retrieve a paginated list of customers with comprehensive search and filtering capabilities. Supports searching by email, name, or phone number.",
  })
  @ApiResponse({
    status: 200,
    description: "Customers retrieved successfully",
    type: PaginatedResponse,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid parameters",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          example: "Page number must be greater than 0",
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  @ApiQuery({
    name: "page",
    required: false,
    type: Number,
    description: "Page number (minimum: 1)",
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    required: false,
    type: Number,
    description: "Items per page (1-100)",
    example: 10,
  })
  @ApiQuery({
    name: "search",
    required: false,
    type: String,
    description:
      "Search term for email, first name, last name, or phone number",
    example: "john",
  })
  @ApiQuery({
    name: "sort_by",
    required: false,
    type: String,
    description:
      "Sort field (created_at, updated_at, first_name, last_name, email, quote_uploads_count, last_login_at)",
    example: "created_at",
  })
  @ApiQuery({
    name: "sort_order",
    required: false,
    type: String,
    description: "Sort order (asc or desc)",
    example: "desc",
  })
  @ApiQuery({
    name: "subscription_plan_type",
    required: false,
    type: String,
    description: "Filter by subscription plan type (free, premium, etc.)",
    example: "free",
  })
  @ApiQuery({
    name: "subscription_status",
    required: false,
    type: String,
    description: "Filter by subscription status (active, inactive, etc.)",
    example: "active",
  })
  async getAllCustomers(
    @Query() queryParams: CustomerListDto
  ): Promise<CustomerListResponseDto> {
    return this.customerService.getAllCustomers(queryParams);
  }

  @Get("admin/:id")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get customer by ID",
    description:
      "Retrieve detailed information about a specific customer using their unique ID",
  })
  @ApiParam({
    name: "id",
    description: "Customer ID (MongoDB ObjectId)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Customer retrieved successfully",
    type: SuccessResponse,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid customer ID format",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: { type: "string", example: "Invalid customer ID format" },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Customer not found",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 404 },
        message: { type: "string", example: "Customer not found" },
        error: { type: "string", example: "Not Found" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async getCustomerById(
    @Param("id") customerId: string
  ): Promise<CustomerDetailResponseDto> {
    return this.customerService.getCustomerById(customerId);
  }

  @Put("admin/:id")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Update customer profile",
    description:
      "Update customer information including personal details, contact information, and account status. When setting status to SUSPENDED, a suspension_reason is required. Validates email uniqueness, phone number format, and name format.",
  })
  @ApiParam({
    name: "id",
    description: "Customer ID (MongoDB ObjectId)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Customer updated successfully",
    type: SuccessResponse,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, customer ID, missing suspension reason, duplicate email, invalid phone number, or invalid name",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          examples: [
            "Suspension reason is required when status is SUSPENDED",
            "Duplicate Email – Already in Use",
            "Phone number must contain only numeric characters",
            "First name can only contain letters, spaces, hyphens, apostrophes, and periods",
            "Please enter a valid email address",
          ],
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Customer not found",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 404 },
        message: { type: "string", example: "Customer not found" },
        error: { type: "string", example: "Not Found" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async updateCustomer(
    @Param("id") customerId: string,
    @Body() updateData: UpdateCustomerDto
  ): Promise<CustomerDetailResponseDto> {
    return this.customerService.updateCustomer(customerId, updateData);
  }

  @Put("profile")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Update customer profile (self-update)",
    description:
      "Allow customers to update their own profile information including personal details and contact information. Email uniqueness is validated.",
  })
  @ApiResponse({
    status: 200,
    description: "Customer profile updated successfully",
    type: SuccessResponse,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, duplicate email, invalid phone number, or invalid name",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          examples: [
            "Email already exists. Please use a different email address.",
            "Phone number must contain only numeric characters",
            "First name can only contain letters, spaces, hyphens, apostrophes, and periods",
            "Please enter a valid email address",
          ],
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async updateCustomerProfile(
    @User() user: JWTUserPayload,
    @Body() updateData: UpdateCustomerProfileDto
  ): Promise<CustomerDetailResponseDto> {
    return this.customerService.updateCustomerProfile(user._id, updateData);
  }

  @Patch("admin/:id/status")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Update customer status",
    description:
      "Update the account status of a customer (active, inactive, suspended, pending). When setting status to SUSPENDED, a suspension_reason is required.",
  })
  @ApiParam({
    name: "id",
    description: "Customer ID (MongoDB ObjectId)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Customer status updated successfully",
    type: UpdateCustomerStatusResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, customer ID, or missing suspension reason",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          example: "Suspension reason is required when status is SUSPENDED",
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Customer not found",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 404 },
        message: { type: "string", example: "Customer not found" },
        error: { type: "string", example: "Not Found" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async updateCustomerStatus(
    @Param("id") customerId: string,
    @Body() statusData: UpdateCustomerStatusDto
  ): Promise<UpdateCustomerStatusResponseDto> {
    return this.customerService.updateCustomerStatus(customerId, statusData);
  }

  @Patch("admin/:id/restore")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Restore deleted customer account",
    description:
      "Restore a previously deleted customer account by changing status from DELETED to ACTIVE and clearing deletion timestamp. Only requires the customer ID.",
  })
  @ApiParam({
    name: "id",
    description: "Customer ID (MongoDB ObjectId)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Customer account restored successfully",
    type: RestoreUserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid customer ID or customer is not deleted",
  })
  @ApiResponse({
    status: 404,
    description: "Customer not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async restoreUser(
    @Param("id") customerId: string
  ): Promise<RestoreUserResponseDto> {
    return this.customerService.restoreUser(customerId);
  }

  @Delete("admin/:id")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Delete customer (soft delete)",
    description:
      "Soft delete a customer by marking them as deleted. The customer data is preserved but marked as deleted.",
  })
  @ApiParam({
    name: "id",
    description: "Customer ID (MongoDB ObjectId)",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Customer deleted successfully",
    type: DeleteResponse,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid customer ID format",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: { type: "string", example: "Invalid customer ID format" },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Customer not found",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 404 },
        message: { type: "string", example: "Customer not found" },
        error: { type: "string", example: "Not Found" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async deleteCustomer(
    @Param("id") customerId: string
  ): Promise<{ message: string }> {
    return this.customerService.deleteCustomer(customerId);
  }

  @Delete("bulk")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Bulk delete customers (soft delete)",
    description:
      "Delete multiple customers at once by providing an array of customer IDs. Maximum 100 customers can be deleted in a single request.",
  })
  @ApiResponse({
    status: 200,
    description: "Bulk delete completed successfully",
    type: BulkDeleteResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid data or customer IDs",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          example: "Customer IDs array is required and cannot be empty",
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async bulkDeleteCustomers(
    @Body() bulkDeleteDto: BulkDeleteCustomersDto
  ): Promise<BulkDeleteResponseDto> {
    return this.customerService.bulkDeleteCustomers(bulkDeleteDto.customer_ids);
  }

  @Get("export/csv")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Header("Content-Type", "text/csv")
  @Header("Content-Disposition", "attachment; filename=customers.csv")
  @ApiOperation({
    summary: "Export customers as CSV",
    description:
      "Export all customers as CSV file with all available filters. Supports search, active status filtering, email verification filtering, and zip code filtering. No pagination - exports all matching records.",
  })
  @ApiResponse({
    status: 200,
    description: "CSV file downloaded successfully",
    content: {
      "text/csv": {
        schema: {
          type: "string",
          format: "binary",
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid parameters",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: { type: "string", example: "Failed to export customers" },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Access denied - Admin role required",
  })
  @ApiQuery({
    name: "search",
    required: false,
    type: String,
    description:
      "Search term for email, first name, last name, or phone number",
    example: "john",
  })
  @ApiQuery({
    name: "sort_by",
    required: false,
    type: String,
    description:
      "Sort field (created_at, updated_at, first_name, last_name, email, quote_uploads_count, last_login_at)",
    example: "created_at",
  })
  @ApiQuery({
    name: "sort_order",
    required: false,
    type: String,
    description: "Sort order (asc or desc)",
    example: "desc",
  })
  @ApiQuery({
    name: "is_active",
    required: false,
    type: Boolean,
    description: "Filter by active status",
    example: true,
  })
  @ApiQuery({
    name: "is_email_verified",
    required: false,
    type: Boolean,
    description: "Filter by email verification status",
    example: true,
  })
  @ApiQuery({
    name: "zip_code",
    required: false,
    type: String,
    description: "Filter by zip code",
    example: "12345",
  })
  async exportCustomersAsCsv(
    @Query() queryParams: CustomerListDto,
    @Res() res: Response
  ): Promise<void> {
    const csvContent =
      await this.customerService.exportCustomersAsCsv(queryParams);

    // Create buffer from CSV content with UTF-8 encoding
    const buffer = Buffer.from(csvContent, "utf8");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=customers.csv");
    res.setHeader("Content-Length", buffer.length.toString());
    res.send(buffer);
  }
}
