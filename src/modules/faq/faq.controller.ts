import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  HttpStatus,
  HttpCode,
  Patch,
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
import { FaqService } from "./faq.service";
import { CreateFaqDto } from "./dto/create-faq.dto";
import { UpdateFaqDto } from "./dto/update-faq.dto";
import { ReorderFaqDto } from "./dto/reorder-faq.dto";
import { FaqResponseDto } from "./dto/faq-response.dto";
import { FaqListDto } from "./dto/faq-list.dto";
import { FaqQueryDto } from "./dto/faq-query.dto";
import { PublicFaqQueryDto } from "./dto/public-faq-query.dto";
import { CategoryWiseFaqListDto } from "./dto/category-wise-faq-response.dto";
import { JWTUserPayload } from "../../common/types/jwt.types";

@ApiTags("FAQ Management")
@Controller("faq")
export class FaqController {
  constructor(private readonly faqService: FaqService) {}

  // Public endpoints (no authentication required)
  @Get("public")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get public FAQs",
    description:
      "Retrieve all active FAQs with filtering and pagination options. Accessible by all users (customers, vendors, guests).",
  })
  @ApiQuery({
    name: "category",
    description: "Filter by category",
    required: false,
    example: "Getting Started",
  })
  @ApiQuery({
    name: "page",
    description: "Page number for pagination",
    required: false,
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    description: "Number of items per page",
    required: false,
    example: 10,
  })
  @ApiQuery({
    name: "is_category_wise",
    description: "Return FAQs grouped by category",
    required: false,
    example: true,
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved FAQs",
    type: FaqListDto,
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved FAQs grouped by category",
    type: CategoryWiseFaqListDto,
  })
  async getPublicFaqs(
    @Query() query: PublicFaqQueryDto
  ): Promise<FaqListDto | CategoryWiseFaqListDto> {
    if (query.is_category_wise) {
      return this.faqService.getFaqsByCategoryWise();
    }

    return this.faqService.getFaqsByCategory(
      query.category,
      query.page,
      query.limit
    );
  }

  // Admin-only endpoints
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Create new FAQ",
    description: "Create a new FAQ item. Only accessible by admin users.",
  })
  @ApiResponse({
    status: 201,
    description: "FAQ created successfully",
    type: FaqResponseDto,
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
  async createFaq(
    @Body() createFaqDto: CreateFaqDto,
    @Req() req: any
  ): Promise<FaqResponseDto> {
    const user: JWTUserPayload = req.user;
    return this.faqService.createFaq(createFaqDto, user.email);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get all FAQs (Admin)",
    description:
      "Retrieve all FAQs with filtering and pagination options. Only accessible by admin users.",
  })
  @ApiQuery({
    name: "category",
    description: "Filter by category",
    required: false,
    example: "Getting Started",
  })
  @ApiQuery({
    name: "is_active",
    description: "Filter by active status",
    required: false,
    example: true,
  })
  @ApiQuery({
    name: "search",
    description: "Search in question and answer",
    required: false,
    example: "getting started",
  })
  @ApiQuery({
    name: "page",
    description: "Page number for pagination",
    required: false,
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    description: "Number of items per page",
    required: false,
    example: 10,
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved FAQs",
    type: FaqListDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin access required",
  })
  async getAllFaqs(@Query() query: FaqQueryDto): Promise<FaqListDto> {
    return this.faqService.getAllFaqs(query);
  }

  @Get(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get FAQ by ID (Admin)",
    description:
      "Retrieve a specific FAQ by ID. Only accessible by admin users.",
  })
  @ApiParam({
    name: "id",
    description: "FAQ ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "Successfully retrieved FAQ",
    type: FaqResponseDto,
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
    description: "FAQ not found",
  })
  async getFaqById(@Param("id") id: string): Promise<FaqResponseDto> {
    return this.faqService.getFaqById(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Update FAQ",
    description: "Update a specific FAQ by ID. Only accessible by admin users.",
  })
  @ApiParam({
    name: "id",
    description: "FAQ ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "FAQ updated successfully",
    type: FaqResponseDto,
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
    description: "FAQ not found",
  })
  async updateFaq(
    @Param("id") id: string,
    @Body() updateFaqDto: UpdateFaqDto,
    @Req() req: any
  ): Promise<FaqResponseDto> {
    const user: JWTUserPayload = req.user;
    return this.faqService.updateFaq(id, updateFaqDto, user.email);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Delete FAQ",
    description: "Delete a specific FAQ by ID. Only accessible by admin users.",
  })
  @ApiParam({
    name: "id",
    description: "FAQ ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: 200,
    description: "FAQ deleted successfully",
    schema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          example: "FAQ deleted successfully",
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
    description: "FAQ not found",
  })
  async deleteFaq(@Param("id") id: string): Promise<{ message: string }> {
    return this.faqService.deleteFaq(id);
  }

  @Patch("reorder")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Reorder FAQs",
    description:
      "Reorder FAQs by providing FAQ IDs with their desired order numbers. Only accessible by admin users.",
  })
  @ApiResponse({
    status: 200,
    description: "FAQs reordered successfully",
    schema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          example: "FAQs reordered successfully",
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid data provided or FAQ IDs not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Admin access required",
  })
  async reorderFaqs(
    @Body() reorderFaqDto: ReorderFaqDto,
    @Req() req: any
  ): Promise<{ message: string }> {
    const user: JWTUserPayload = req.user;
    return this.faqService.reorderFaqs(reorderFaqDto, user.email);
  }
}
