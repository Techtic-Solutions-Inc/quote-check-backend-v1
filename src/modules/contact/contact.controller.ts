import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  Get,
  Query,
  Param,
  Put,
  UseGuards,
  Patch,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { ContactFormService } from "./contact.service";
import {
  ContactFormDto,
  ContactFormResponseDto,
  AdminReplyDto,
  AdminReplyResponseDto,
  ContactFormAdminResponseDto,
} from "./dto/contact-form.dto";
import { ResponseInterceptor } from "../../common/interceptors/response.interceptor";
import { ErrorResponseInterceptor } from "../../common/interceptors/error-response.interceptor";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { User } from "../../common/decorators/user.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";

@ApiTags("Contact Form")
@Controller("contact")
export class ContactFormController {
  constructor(private readonly contactFormService: ContactFormService) {}

  @Post("submit")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Submit contact form",
    description: "Submit a new contact form inquiry from public-facing pages",
  })
  @ApiResponse({
    status: 201,
    description: "Contact form submitted successfully",
    type: ContactFormResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Validation error - invalid form data",
  })
  @ApiResponse({
    status: 500,
    description: "Internal server error",
  })
  async submitContactForm(
    @Body() contactFormDto: ContactFormDto
  ): Promise<ContactFormResponseDto> {
    return this.contactFormService.submitContactForm(contactFormDto);
  }

  @Get("admin/submissions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get all contact form submissions (Admin only)",
    description:
      "Retrieve all contact form submissions with pagination for admin review",
  })
  @ApiQuery({
    name: "page",
    required: false,
    type: Number,
    description: "Page number for pagination (default: 1)",
  })
  @ApiQuery({
    name: "limit",
    required: false,
    type: Number,
    description: "Number of items per page (default: 10)",
  })
  @ApiQuery({
    name: "search",
    required: false,
    type: String,
    description:
      "Search term to filter contact forms by name, email, subject, or message",
  })
  @ApiResponse({
    status: 200,
    description: "Contact form submissions retrieved successfully",
    type: [ContactFormAdminResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Admin access required",
  })
  async getContactForms(
    @Query("page") page?: number,
    @Query("limit") limit?: number,
    @Query("search") search?: string
  ) {
    return this.contactFormService.getContactForms(page, limit, search);
  }

  @Get("admin/submissions/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get contact form by ID (Admin only)",
    description: "Retrieve a specific contact form submission by ID",
  })
  @ApiResponse({
    status: 200,
    description: "Contact form retrieved successfully",
    type: ContactFormAdminResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Contact form not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Admin access required",
  })
  async getContactFormById(@Param("id") id: string) {
    return this.contactFormService.getContactFormById(id);
  }

  @Patch("admin/submissions/:id/process")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Mark contact form as processed (Admin only)",
    description:
      "Mark a contact form submission as processed with optional admin notes",
  })
  @ApiResponse({
    status: 200,
    description: "Contact form marked as processed successfully",
  })
  @ApiResponse({
    status: 404,
    description: "Contact form not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Admin access required",
  })
  async markAsProcessed(@Param("id") id: string) {
    await this.contactFormService.markAsProcessed(id);
    return {
      message: "Contact form marked as processed successfully",
      processed_at: new Date(),
    };
  }

  @Patch("admin/submissions/:id/unprocess")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Mark contact form as unprocessed (Admin only)",
    description:
      "Mark a contact form submission as unprocessed and clear admin reply",
  })
  @ApiResponse({
    status: 200,
    description: "Contact form marked as unprocessed successfully",
  })
  @ApiResponse({
    status: 404,
    description: "Contact form not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Admin access required",
  })
  async markAsUnprocessed(@Param("id") id: string) {
    await this.contactFormService.markAsUnprocessed(id);
    return {
      message: "Contact form marked as unprocessed successfully",
    };
  }

  @Post("admin/submissions/:id/reply")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Reply to contact form submission (Admin only)",
    description:
      "Send a reply to a customer's contact form submission and mark as processed",
  })
  @ApiResponse({
    status: 200,
    description: "Reply sent successfully to customer",
    type: AdminReplyResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "Contact form not found",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Admin access required",
  })
  @ApiResponse({
    status: 400,
    description: "Validation error - invalid reply data",
  })
  async replyToContactForm(
    @Param("id") id: string,
    @Body() adminReplyDto: AdminReplyDto,
    @User("name") adminName: string
  ): Promise<AdminReplyResponseDto> {
    return this.contactFormService.replyToContactForm(
      id,
      adminReplyDto,
      adminName
    );
  }
}
