import {
  Controller,
  Get,
  Put,
  Delete,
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
import { CmsService } from "./cms.service";
import { UpdateCmsPageDto } from "./dto/update-cms-page.dto";
import { CmsPageResponseDto } from "./dto/cms-page-response.dto";
import { CmsPagesListDto } from "./dto/cms-pages-list.dto";
import { JWTUserPayload } from "../../common/types/jwt.types";

@ApiTags("CMS Pages Management")
@Controller("cms")
@ApiBearerAuth()
export class CmsController {
  constructor(private readonly cmsService: CmsService) {}

  @Get("pages")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get all CMS pages",
    description:
      "Retrieve all CMS pages. Can be filtered by type (customer or vendor). Only accessible by admin users.",
  })
  @ApiQuery({
    name: "type",
    required: false,
    enum: ["customer", "vendor"],
    description: "Filter pages by type (customer or vendor)",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved all CMS pages",
    type: CmsPagesListDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin access required",
  })
  async getAllPages(@Query("type") type?: string): Promise<CmsPagesListDto> {
    return this.cmsService.getAllPages(type);
  }

  @Get("pages/:pageKey")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get CMS page by key",
    description:
      "Retrieve a specific CMS page by its key. This endpoint is publicly accessible.",
  })
  @ApiParam({
    name: "pageKey",
    description: "Unique key of the CMS page",
    example: "about-us",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved CMS page",
    type: CmsPageResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "CMS page not found",
  })
  async getPageByKey(
    @Param("pageKey") pageKey: string
  ): Promise<CmsPageResponseDto> {
    return this.cmsService.getPageByKey(pageKey);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("pages/:pageKey")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Update CMS page",
    description:
      "Update a specific CMS page by its key. Only accessible by admin users.",
  })
  @ApiParam({
    name: "pageKey",
    description: "Unique key of the CMS page",
    example: "about-us",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully updated CMS page",
    type: CmsPageResponseDto,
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
    description: "CMS page not found",
  })
  async updatePage(
    @Param("pageKey") pageKey: string,
    @Body() updateDto: UpdateCmsPageDto,
    @Req() req: any
  ): Promise<CmsPageResponseDto> {
    const user: JWTUserPayload = req.user;
    return this.cmsService.updatePage(pageKey, updateDto, user.email);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("pages/:pageKey")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Delete CMS page",
    description:
      "Delete a specific CMS page by its key. Only accessible by admin users.",
  })
  @ApiParam({
    name: "pageKey",
    description: "Unique key of the CMS page",
    example: "about-us",
  })
  @ApiResponse({
    status: 200,
    description: "CMS page deleted successfully",
    schema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          example: "CMS page deleted successfully",
        },
      },
    },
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
    description: "CMS page not found",
  })
  async deletePage(
    @Param("pageKey") pageKey: string
  ): Promise<{ message: string }> {
    return this.cmsService.deletePage(pageKey);
  }
}
