import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Response } from "express";
import {
  ADMIN_EMAIL_LIMITS,
  AdminEmailAudienceEnum,
} from "../../common/constants/admin-email.constant";
import { RoleEnum } from "../../common/constants/roles.constant";
import { Roles } from "../../common/decorators/roles.decorator";
import { User } from "../../common/decorators/user.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JWTUserPayload } from "../../common/types/jwt.types";
import {
  AdminEmailAudienceDto,
  AdminEmailAudienceListDto,
  CreateAdminEmailCampaignDto,
  ListAdminEmailCampaignsQueryDto,
  ListAdminEmailRecipientsQueryDto,
} from "./dto/admin-email.dto";
import { AdminEmailService } from "./services/admin-email.service";
import { UploadedEmailFile } from "./utils/email-attachment.util";

@ApiTags("Admin Emails")
@ApiBearerAuth()
@Controller("admin/emails")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
export class AdminEmailController {
  constructor(private readonly adminEmailService: AdminEmailService) {}

  @Get("config")
  @ApiOperation({ summary: "Composer settings (limits, enabled audiences)" })
  async getConfig() {
    return this.adminEmailService.getComposerConfig();
  }

  @Post("recipients/preview")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Count the recipients an audience resolves to, before sending",
  })
  async previewRecipients(@Body() dto: AdminEmailAudienceDto) {
    return this.adminEmailService.previewAudience(dto);
  }

  @Post("recipients/preview/list")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "List the recipients an audience resolves to (paged, searchable), before sending",
  })
  async previewRecipientList(@Body() dto: AdminEmailAudienceListDto) {
    return this.adminEmailService.previewAudienceList(dto);
  }

  @Post("campaigns")
  @ApiOperation({
    summary: "Send an email to vendors (queued; sent in the background)",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["subject", "html_body", "audience"],
      properties: {
        subject: { type: "string" },
        html_body: { type: "string" },
        audience: { type: "string", enum: Object.values(AdminEmailAudienceEnum) },
        vendor_ids: {
          type: "string",
          description: 'JSON array of vendor IDs, e.g. ["id1","id2"] (SELECTED_VENDORS only)',
        },
        custom_emails: {
          type: "string",
          description: 'JSON array of email addresses (CUSTOM_EMAILS only)',
        },
        attachments: {
          type: "array",
          items: { type: "string", format: "binary" },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: "Email queued" })
  @UseInterceptors(
    FilesInterceptor("attachments", ADMIN_EMAIL_LIMITS.MAX_ATTACHMENTS, {
      limits: {
        fileSize: ADMIN_EMAIL_LIMITS.MAX_ATTACHMENT_BYTES,
        files: ADMIN_EMAIL_LIMITS.MAX_ATTACHMENTS,
        fields: 10,
        fieldSize: 2 * 1024 * 1024,
      },
    }),
  )
  async createCampaign(
    @Body() dto: CreateAdminEmailCampaignDto,
    @UploadedFiles() files: UploadedEmailFile[],
    @User() user: JWTUserPayload,
  ) {
    return this.adminEmailService.createCampaign(dto, files, user);
  }

  @Post("images")
  @ApiOperation({
    summary: "Upload an image to show inside an email's message (png, jpg, gif)",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["image"],
      properties: { image: { type: "string", format: "binary" } },
    },
  })
  @ApiResponse({ status: 201, description: "{ url } of the uploaded image" })
  @UseInterceptors(
    FileInterceptor("image", {
      limits: {
        fileSize: ADMIN_EMAIL_LIMITS.MAX_INLINE_IMAGE_BYTES,
        files: 1,
        fields: 5,
      },
    }),
  )
  async uploadImage(
    @UploadedFile() file: UploadedEmailFile,
    @User() user: JWTUserPayload,
  ) {
    return this.adminEmailService.uploadInlineImage(file, user);
  }

  @Get("campaigns")
  @ApiOperation({ summary: "List sent emails with their statistics" })
  async listCampaigns(@Query() query: ListAdminEmailCampaignsQueryDto) {
    return this.adminEmailService.listCampaigns(query);
  }

  @Get("stats")
  @ApiOperation({ summary: "Totals across all admin emails" })
  async getStats() {
    return this.adminEmailService.getOverallStats();
  }

  @Get("campaigns/:id")
  @ApiOperation({ summary: "One sent email with its statistics" })
  async getCampaign(@Param("id") id: string) {
    return this.adminEmailService.getCampaign(id);
  }

  @Get("campaigns/:id/recipients")
  @ApiOperation({ summary: "Recipients of one email with their status" })
  async listRecipients(
    @Param("id") id: string,
    @Query() query: ListAdminEmailRecipientsQueryDto,
  ) {
    return this.adminEmailService.listRecipients(id, query);
  }

  @Get("campaigns/:id/attachments/:attachmentId")
  @ApiOperation({ summary: "Download an attachment of a sent email" })
  async downloadAttachment(
    @Param("id") id: string,
    @Param("attachmentId") attachmentId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.adminEmailService.getAttachment(id, attachmentId);
    const asciiName = file.file_name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
    res.set({
      "Content-Type": file.mime_type,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    return new StreamableFile(file.buffer);
  }
}
