import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Get,
  Patch,
  Param,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { SubAdminService } from "./sub-admin.service";
import { CreateSubAdminDto } from "./dto/create-sub-admin.dto";
import { UpdateSubAdminDto } from "./dto/update-sub-admin.dto";
import { ChangeSubAdminPasswordDto } from "./dto/change-sub-admin-password.dto";
import { SubAdminResponseDto } from "./dto/sub-admin-response.dto";
import { SubAdminListResponseDto } from "./dto/sub-admin-list-response.dto";
import {
  UpdateSubAdminStatusDto,
  UpdateSubAdminStatusResponseDto,
} from "./dto/update-sub-admin-status.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";

@ApiTags("Sub Admin Management")
@Controller("admin/sub-admins")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleEnum.ADMIN)
@ApiBearerAuth()
export class SubAdminController {
  constructor(private readonly subAdminService: SubAdminService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Create a new sub admin",
    description:
      "Creates a new sub admin account with auto-generated password and sends login credentials via email. Only accessible by super admin.",
  })
  @ApiResponse({
    status: 201,
    description: "Sub admin created successfully",
    type: SubAdminResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  @ApiResponse({
    status: 409,
    description: "Conflict - Sub admin with this email already exists",
  })
  async createSubAdmin(
    @Body() createSubAdminDto: CreateSubAdminDto
  ): Promise<SubAdminResponseDto> {
    return this.subAdminService.createSubAdmin(createSubAdminDto);
  }

  @Get()
  @ApiOperation({
    summary: "Get all sub admins",
    description:
      "Retrieves a paginated list of all sub admins. Only accessible by super admin.",
  })
  @ApiResponse({
    status: 200,
    description: "Sub admins retrieved successfully",
    type: SubAdminListResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  async getAllSubAdmins(
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string,
    @Query("status") status?: string
  ): Promise<SubAdminListResponseDto> {
    return this.subAdminService.getAllSubAdmins(page, limit, search, status);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get sub admin by ID",
    description:
      "Retrieves a specific sub admin by ID. Only accessible by super admin.",
  })
  @ApiResponse({
    status: 200,
    description: "Sub admin retrieved successfully",
    type: SubAdminResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  @ApiResponse({
    status: 404,
    description: "Sub admin not found",
  })
  async getSubAdminById(@Param("id") id: string): Promise<SubAdminResponseDto> {
    return this.subAdminService.getSubAdminById(id);
  }

  @Get("status/:status")
  @ApiOperation({
    summary: "Get sub admins by status",
    description:
      "Retrieves a paginated list of sub admins filtered by status. Only accessible by super admin.",
  })
  @ApiResponse({
    status: 200,
    description: "Sub admins retrieved successfully",
    type: SubAdminListResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid status value",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  async getSubAdminsByStatus(
    @Param("status") status: string,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string
  ): Promise<SubAdminListResponseDto> {
    return this.subAdminService.getSubAdminsByStatus(
      status,
      page,
      limit,
      search
    );
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Update sub admin",
    description:
      "Updates a specific sub admin. Only accessible by super admin.",
  })
  @ApiResponse({
    status: 200,
    description: "Sub admin updated successfully",
    type: SubAdminResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  @ApiResponse({
    status: 404,
    description: "Sub admin not found",
  })
  @ApiResponse({
    status: 409,
    description: "Conflict - Sub admin with this email already exists",
  })
  async updateSubAdmin(
    @Param("id") id: string,
    @Body() updateSubAdminDto: UpdateSubAdminDto
  ): Promise<SubAdminResponseDto> {
    return this.subAdminService.updateSubAdmin(id, updateSubAdminDto);
  }

  @Patch(":id/status")
  @ApiOperation({
    summary: "Update sub admin status",
    description:
      "Update the account status of a sub admin (active, inactive, suspended, deleted). When setting status to SUSPENDED, a suspension_reason is required. To delete a sub admin, set status to DELETED.",
  })
  @ApiResponse({
    status: 200,
    description: "Sub admin status updated successfully",
    type: UpdateSubAdminStatusResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - invalid data, sub admin ID, or missing suspension reason",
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
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions (only super admin)",
  })
  @ApiResponse({
    status: 404,
    description: "Sub admin not found",
    schema: {
      type: "object",
      properties: {
        statusCode: { type: "number", example: 404 },
        message: { type: "string", example: "Sub admin not found" },
        error: { type: "string", example: "Not Found" },
      },
    },
  })
  async updateSubAdminStatus(
    @Param("id") subAdminId: string,
    @Body() statusData: UpdateSubAdminStatusDto
  ): Promise<UpdateSubAdminStatusResponseDto> {
    return this.subAdminService.updateSubAdminStatus(subAdminId, statusData);
  }
}
