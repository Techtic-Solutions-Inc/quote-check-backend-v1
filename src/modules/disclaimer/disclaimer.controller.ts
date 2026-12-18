import {
  Controller,
  Get,
  Param,
  Body,
  UseGuards,
  Req,
  HttpStatus,
  HttpCode,
  Patch,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { DisclaimerService } from "./disclaimer.service";
import { UpdateDisclaimerDto } from "./dto/update-disclaimer.dto";
import { DisclaimerResponseDto } from "./dto/disclaimer-response.dto";
import { DisclaimersListDto } from "./dto/disclaimers-list.dto";
import { JWTUserPayload } from "../../common/types/jwt.types";

@ApiTags("Disclaimer Management")
@Controller("disclaimer")
export class DisclaimerController {
  constructor(private readonly disclaimerService: DisclaimerService) {}

  // Public endpoints - No authentication required

  @Get("customer")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get customer disclaimer",
    description:
      "Retrieve the active customer disclaimer. This endpoint is publicly accessible.",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved customer disclaimer",
    type: DisclaimerResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Customer disclaimer not found",
  })
  async getCustomerDisclaimer(): Promise<DisclaimerResponseDto> {
    return this.disclaimerService.getDisclaimerByType("customer");
  }

  @Get("vendor")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get vendor disclaimer",
    description:
      "Retrieve the active vendor disclaimer. This endpoint is publicly accessible.",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved vendor disclaimer",
    type: DisclaimerResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Vendor disclaimer not found",
  })
  async getVendorDisclaimer(): Promise<DisclaimerResponseDto> {
    return this.disclaimerService.getDisclaimerByType("vendor");
  }

  // Admin endpoints - Authentication required

  @Get("admin/all")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get all disclaimers (Admin)",
    description:
      "Retrieve all disclaimers. Can be filtered by type (customer or vendor). Only accessible by admin users.",
  })
  @ApiQuery({
    name: "type",
    required: false,
    enum: ["customer", "vendor"],
    description: "Filter disclaimers by type (customer or vendor)",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved all disclaimers",
    type: DisclaimersListDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin access required",
  })
  async getAllDisclaimers(
    @Query("type") type?: string
  ): Promise<DisclaimersListDto> {
    return this.disclaimerService.getAllDisclaimersAdmin(type);
  }

  @Get("admin/:disclaimerKey")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get disclaimer by key (Admin)",
    description:
      "Retrieve a specific disclaimer by its key. Only accessible by admin users.",
  })
  @ApiParam({
    name: "disclaimerKey",
    description: "Unique key of the disclaimer",
    example: "customer-disclaimer",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved disclaimer",
    type: DisclaimerResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin access required",
  })
  @ApiResponse({
    status: 404,
    description: "Disclaimer not found",
  })
  async getDisclaimerByKey(
    @Param("disclaimerKey") disclaimerKey: string
  ): Promise<DisclaimerResponseDto> {
    return this.disclaimerService.getDisclaimerByKey(disclaimerKey);
  }

  @Patch("admin/:disclaimerKey")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Update disclaimer (Admin)",
    description:
      "Update a specific disclaimer by its key. Only accessible by admin users.",
  })
  @ApiParam({
    name: "disclaimerKey",
    description: "Unique key of the disclaimer",
    example: "customer-disclaimer",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully updated disclaimer",
    type: DisclaimerResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid data provided",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin access required",
  })
  @ApiResponse({
    status: 404,
    description: "Disclaimer not found",
  })
  async updateDisclaimer(
    @Param("disclaimerKey") disclaimerKey: string,
    @Body() updateDto: UpdateDisclaimerDto,
    @Req() req: any
  ): Promise<DisclaimerResponseDto> {
    const user: JWTUserPayload = req.user;
    return this.disclaimerService.updateDisclaimer(
      disclaimerKey,
      updateDto,
      user.email
    );
  }
}
