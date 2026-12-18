import {
  Controller,
  Get,
  Body,
  UseGuards,
  Patch,
  Post,
  Put,
  Delete,
  Param,
  Query,
  UseInterceptors,
  Res,
  Header,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from "@nestjs/swagger";
import { VendorService } from "./vendor.service";
import {
  BusinessProfileDto,
  BusinessProfileResponseDto,
} from "./dto/business-profile.dto";
import { UpdateVendorProfileDto } from "./dto/update-vendor-profile.dto";
import { UpdateBusinessDocumentsDto } from "./dto/update-business-documents.dto";
import { RemoveBusinessDocumentsDto } from "./dto/remove-business-documents.dto";
import {
  ApproveRejectVendorDto,
  GetAllVendorsResponseDto,
  VendorListResponseDto,
  ApproveRejectVendorResponseDto,
  UpdateVendorByAdminDto,
  UpdateVendorResponseDto,
  VendorWithBusinessDetailsDto,
  UpdateUserStatusDto,
  UpdateUserStatusResponseDto,
} from "./dto/admin-vendor-management.dto";
import {
  RestoreVendorDto,
  RestoreVendorResponseDto,
} from "./dto/restore-vendor.dto";
import { VendorListDto } from "./dto/vendor-list.dto";
import { VendorDashboardMetricsResponseDto } from "./dto/vendor-dashboard-metrics.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { User } from "../../common/decorators/user.decorator";
import { JWTUserPayload } from "../../common/types/jwt.types";
import { RolesGuard } from "@/common/guards/roles.guard";
import { Roles } from "@/common/decorators/roles.decorator";
import { RoleEnum } from "@/common/constants/roles.constant";
import { ResponseInterceptor } from "../../common/interceptors/response.interceptor";
import { ErrorResponseInterceptor } from "../../common/interceptors/error-response.interceptor";
import { Response } from "express";

@ApiTags("Vendor Business Profile")
@Controller("vendor")
export class VendorController {
  constructor(private readonly vendorService: VendorService) {}

  @Post("business-profile")
  @ApiOperation({
    summary: "Update vendor business profile with documents",
    description:
      "Update business details including name, license, service categories, service areas, and business documents. Frontend handles file uploads separately and sends document data here.",
  })
  @ApiResponse({
    status: 200,
    description: "Business profile updated successfully",
    type: BusinessProfileResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid business profile data",
  })
  @ApiResponse({
    status: 404,
    description: "Vendor profile not found",
  })
  @ApiResponse({
    status: 409,
    description: "Business license number already exists",
  })
  async addBusinessProfile(
    @Body() businessProfileData: BusinessProfileDto,
  ): Promise<BusinessProfileResponseDto> {
    return this.vendorService.addBusinessProfile(businessProfileData);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.VENDOR)
  @Get("business-profile")
  @ApiOperation({
    summary: "Get vendor business profile",
    description:
      "Retrieve complete business profile information including documents",
  })
  @ApiResponse({
    status: 200,
    description: "Business profile retrieved successfully",
  })
  @ApiResponse({
    status: 404,
    description: "Vendor profile not found",
  })
  async getBusinessProfile(@User() user: JWTUserPayload): Promise<any> {
    return this.vendorService.getBusinessProfile(user._id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.VENDOR)
  @Patch("profile")
  @ApiOperation({
    summary: "Update vendor profile (self-update)",
    description:
      "Allow vendors to update their own profile information including personal details, contact information, and business information. Email and business license uniqueness are validated.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor profile updated successfully",
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, duplicate email, duplicate business license, invalid phone number, or invalid name",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          examples: [
            "Email already exists. Please use a different email address.",
            "Business license number already exists. Please use a different license number.",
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
  @ApiResponse({
    status: 404,
    description: "Vendor profile not found",
  })
  async updateVendorProfile(
    @User() user: JWTUserPayload,
    @Body() updateData: UpdateVendorProfileDto,
  ): Promise<any> {
    return this.vendorService.updateVendorProfile(user._id, updateData);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.VENDOR)
  @Patch("business-documents")
  @ApiOperation({
    summary: "Update vendor business documents",
    description:
      "Allow vendors to update their business documents. This replaces all existing documents with the new ones provided. Document types are validated against allowed types.",
  })
  @ApiResponse({
    status: 200,
    description: "Business documents updated successfully",
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, invalid document type, or missing required fields",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          examples: [
            "Business documents are required",
            "Invalid document type: INVALID_TYPE. Valid types are: BUSINESS_LICENSE, INSURANCE_CERTIFICATE, TAX_ID",
            "File name is required",
            "File URL is required",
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
  @ApiResponse({
    status: 404,
    description: "Vendor profile not found",
  })
  async updateBusinessDocuments(
    @User() user: JWTUserPayload,
    @Body() updateData: UpdateBusinessDocumentsDto,
  ): Promise<any> {
    return this.vendorService.updateBusinessDocuments(user._id, updateData);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.VENDOR)
  @Delete("business-documents")
  @ApiOperation({
    summary: "Remove vendor business documents",
    description:
      "Allow vendors to remove specific business documents by document type. Multiple document types can be removed in a single request.",
  })
  @ApiResponse({
    status: 200,
    description: "Business documents removed successfully",
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, invalid document type, or missing required fields",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          examples: [
            "Document types are required",
            "Invalid document type: INVALID_TYPE. Valid types are: business_license, workmans_compensation, insurance_certificate, other",
            "No documents found with the specified types",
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
  @ApiResponse({
    status: 404,
    description: "Vendor profile not found",
  })
  async removeBusinessDocuments(
    @User() user: JWTUserPayload,
    @Body() removeData: RemoveBusinessDocumentsDto,
  ): Promise<any> {
    return this.vendorService.removeBusinessDocuments(user._id, removeData);
  }

  // Admin routes
  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("")
  @ApiOperation({
    summary:
      "Get all vendors for admin with advanced filtering, search, and pagination",
    description:
      "Retrieve a paginated list of vendors with comprehensive search and filtering capabilities. Supports searching by business name, email, first name, last name, or business license number.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendors retrieved successfully",
    type: VendorListResponseDto,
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
    description: "Access denied - Admin role required",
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
      "Search term for business name, email, first name, last name, or business license number",
    example: "john",
  })
  @ApiQuery({
    name: "sort_by",
    required: false,
    type: String,
    description:
      "Sort field (created_at, updated_at, business_name, status, rating)",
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
    name: "business_status",
    required: false,
    type: String,
    description:
      "Filter by business status (vendor approval status: PENDING, VERIFIED, REJECTED, SUSPENDED)",
    example: "PENDING",
  })
  @ApiQuery({
    name: "user_status",
    required: false,
    type: String,
    description:
      "Filter by user status (account status: ACTIVE, INACTIVE, SUSPENDED, DELETED)",
    example: "ACTIVE",
  })
  @ApiQuery({
    name: "service_category",
    required: false,
    type: String,
    description: "Filter by service category",
    example: "plumbing",
  })
  @ApiQuery({
    name: "zip_code",
    required: false,
    type: String,
    description: "Filter by zip code",
    example: "12345",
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
  async getAllVendorsForAdmin(
    @Query() queryParams: VendorListDto,
  ): Promise<VendorListResponseDto> {
    return this.vendorService.getAllVendorsForAdmin(queryParams);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Post("request-status/:vendorId")
  @ApiOperation({
    summary: "Update vendor status",
    description:
      "Admin can update vendor status with proper validation and transition rules. Supports all vendor statuses: PENDING, VERIFIED, REJECTED, SUSPENDED with appropriate notes.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor status updated successfully",
    type: ApproveRejectVendorResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - Invalid status transition or missing required note",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          example:
            "rejected note is required when setting vendor status to REJECTED",
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Vendor not found",
  })
  @ApiResponse({
    status: 403,
    description: "Access denied - Admin role required",
  })
  async approveRejectVendor(
    @Param("vendorId") vendorId: string,
    @Body() statusUpdateData: ApproveRejectVendorDto,
  ): Promise<ApproveRejectVendorResponseDto> {
    return this.vendorService.approveRejectVendor(vendorId, statusUpdateData);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Patch("admin/:vendorId/restore")
  @ApiOperation({
    summary: "Restore deleted vendor account",
    description:
      "Restore a previously deleted vendor account by changing user status from DELETED to ACTIVE and vendor status to PENDING. Only requires the vendor ID.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor account restored successfully",
    type: RestoreVendorResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - invalid vendor ID or vendor is not deleted",
  })
  @ApiResponse({
    status: 404,
    description: "Vendor not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  async restoreVendor(
    @Param("vendorId") vendorId: string,
  ): Promise<RestoreVendorResponseDto> {
    return this.vendorService.restoreVendor(vendorId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("admin/:vendorId")
  @ApiOperation({
    summary: "Get vendor by ID with business details",
    description:
      "Admin can retrieve a specific vendor with complete business details including user information, documents, and status.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor retrieved successfully",
    type: VendorWithBusinessDetailsDto,
  })
  @ApiResponse({
    status: 404,
    description: "Vendor not found",
  })
  @ApiResponse({
    status: 403,
    description: "Access denied - Admin role required",
  })
  async getVendorByIdForAdmin(
    @Param("vendorId") vendorId: string,
  ): Promise<any> {
    return this.vendorService.getVendorByIdForAdmin(vendorId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Put("admin/:vendorId")
  @ApiOperation({
    summary: "Update vendor and user details",
    description:
      "Admin can update both vendor business information (business name, license number, service categories, zip codes, address, documents, rating) and user personal details (first name, last name, phone, address, zip code, profile picture).",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor and user updated successfully",
    type: UpdateVendorResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid data provided",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          example: "Invalid business license number format",
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Vendor not found",
  })
  @ApiResponse({
    status: 403,
    description: "Access denied - Admin role required",
  })
  async updateVendorByAdmin(
    @Param("vendorId") vendorId: string,
    @Body() updateData: UpdateVendorByAdminDto,
  ): Promise<UpdateVendorResponseDto> {
    return this.vendorService.updateVendorByAdmin(vendorId, updateData);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(ResponseInterceptor, ErrorResponseInterceptor)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Patch("admin/:vendorId/user-status")
  @ApiOperation({
    summary: "Update user status",
    description:
      "Admin can update user status with proper validation. Supports suspension with reason and soft delete functionality. Use the existing request-status endpoint for vendor status updates.",
  })
  @ApiResponse({
    status: 200,
    description: "User status updated successfully",
    type: UpdateUserStatusResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid status data or missing required fields",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 400 },
        message: {
          type: "string",
          example:
            "Suspension reason is required when setting user status to SUSPENDED",
        },
        error: { type: "string", example: "Bad Request" },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Vendor not found",
  })
  @ApiResponse({
    status: 403,
    description: "Access denied - Admin role required",
  })
  async updateUserStatus(
    @Param("vendorId") vendorId: string,
    @Body() statusData: UpdateUserStatusDto,
  ): Promise<UpdateUserStatusResponseDto> {
    return this.vendorService.updateUserStatus(vendorId, statusData);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("export/csv")
  @Header("Content-Type", "text/csv")
  @Header("Content-Disposition", "attachment; filename=vendors.csv")
  @ApiOperation({
    summary: "Export vendors as CSV",
    description:
      "Export all vendors as CSV file with all available filters. Supports search, status filtering, service category filtering, and zip code filtering. No pagination - exports all matching records.",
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
        message: { type: "string", example: "Failed to export vendors" },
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
      "Search term for business name, email, first name, last name, or business license number",
    example: "john",
  })
  @ApiQuery({
    name: "sort_by",
    required: false,
    type: String,
    description:
      "Sort field (created_at, updated_at, business_name, status, rating)",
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
    name: "business_status",
    required: false,
    type: String,
    description:
      "Filter by business status (vendor approval status: PENDING, VERIFIED, REJECTED, SUSPENDED)",
    example: "PENDING",
  })
  @ApiQuery({
    name: "user_status",
    required: false,
    type: String,
    description:
      "Filter by user status (account status: ACTIVE, INACTIVE, SUSPENDED, DELETED)",
    example: "ACTIVE",
  })
  @ApiQuery({
    name: "service_category",
    required: false,
    type: String,
    description: "Filter by service category",
    example: "plumbing",
  })
  @ApiQuery({
    name: "status",
    required: false,
    type: String,
    description:
      "Filter by vendor status (alias for business_status: PENDING, VERIFIED, REJECTED, SUSPENDED)",
    example: "PENDING",
  })
  @ApiQuery({
    name: "zip_code",
    required: false,
    type: String,
    description: "Filter by zip code",
    example: "12345",
  })
  async exportVendorsAsCsv(
    @Query() queryParams: VendorListDto,
    @Res() res: Response,
  ): Promise<void> {
    const csvContent = await this.vendorService.exportVendorsAsCsv(queryParams);

    // Create buffer from CSV content with UTF-8 encoding
    const buffer = Buffer.from(csvContent, "utf8");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=vendors.csv");
    res.setHeader("Content-Length", buffer.length.toString());
    res.send(buffer);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @Roles(RoleEnum.VENDOR)
  @Get("dashboard/metrics")
  @ApiOperation({
    summary: "Get vendor dashboard metrics",
    description:
      "Returns key performance metrics for the vendor dashboard including new leads count, bids submitted count, accepted jobs count, and remaining quotes (for Free/Basic plans). Data is always fetched fresh from the database. If vendor status is PENDING, returns a message indicating the account is awaiting admin approval.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor dashboard metrics retrieved successfully",
    type: VendorDashboardMetricsResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - insufficient permissions",
  })
  @ApiResponse({
    status: 404,
    description: "Vendor profile not found",
  })
  async getVendorDashboardMetrics(
    @User() user: JWTUserPayload,
  ): Promise<VendorDashboardMetricsResponseDto> {
    return this.vendorService.getVendorDashboardMetrics(user._id);
  }
}
