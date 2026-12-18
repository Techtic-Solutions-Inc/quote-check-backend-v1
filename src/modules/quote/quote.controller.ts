import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  HttpStatus,
  UsePipes,
  ValidationPipe,
  Res,
} from "@nestjs/common";
import { Response } from "express";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
} from "@nestjs/swagger";
import { QuoteService } from "./quote.service";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { User } from "../../common/decorators/user.decorator";
import { JWTUserPayload } from "../../common/types/jwt.types";
import {
  QuoteUploadDto,
  QuoteUploadResponseDto,
  QuoteUploadListResponseDto,
  QuoteUploadDetailResponseDto,
  QuoteUploadDeleteResponseDto,
  QuoteUploadCancelResponseDto,
  QuoteUploadLimitExceededResponseDto,
  AdminQuoteQueryDto,
  QuoteUploadsQueryDto,
  AdminQuoteListResponseDto,
} from "./dto/quote-upload.dto";
import { RoleEnum } from "@/common/constants/roles.constant";
import { Roles } from "@/common/decorators/roles.decorator";

@Controller("quote")
@ApiTags("Quote")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class QuoteController {
  constructor(private readonly quoteService: QuoteService) {}

  @Roles(RoleEnum.GUEST, RoleEnum.USER)
  @Post("upload")
  @ApiOperation({
    summary: "Save quote upload details",
    description: "Save details of an uploaded quote document for analysis",
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Quote upload details saved successfully",
    type: QuoteUploadResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid input data or failed to save quote upload",
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Quote upload limit exceeded",
    type: QuoteUploadLimitExceededResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async saveQuoteUpload(
    @Body() quoteUploadData: QuoteUploadDto,
    @User() user: JWTUserPayload,
  ): Promise<QuoteUploadResponseDto> {
    return await this.quoteService.saveQuoteUpload(quoteUploadData, user);
  }

  @Roles(RoleEnum.GUEST, RoleEnum.USER, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("uploads")
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: "Get user's quote uploads",
    description:
      "Retrieve quote uploads with pagination, search, sorting, and filters. Admin and SubAdmin can access all quotes or filter by user_id. Returns lifetime and current cycle upload counts.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote uploads retrieved successfully",
    type: QuoteUploadListResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve quote uploads",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async getUserQuoteUploads(
    @Query() query: QuoteUploadsQueryDto,
    @User() user: JWTUserPayload,
  ): Promise<QuoteUploadListResponseDto> {
    return await this.quoteService.getUserQuoteUploads(user, query);
  }

  @Roles(RoleEnum.GUEST, RoleEnum.USER)
  @Get("uploads/:uploadId")
  @ApiOperation({
    summary: "Get quote upload by ID",
    description: "Retrieve specific quote upload details by ID",
  })
  @ApiParam({
    name: "uploadId",
    description: "ID of the quote upload",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote upload details retrieved successfully",
    type: QuoteUploadDetailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote upload not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve quote upload details",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async getQuoteUploadById(
    @Param("uploadId") uploadId: string,
    @User() user: JWTUserPayload,
  ): Promise<QuoteUploadDetailResponseDto> {
    return await this.quoteService.getQuoteUploadById(uploadId, user);
  }

  @Roles(RoleEnum.GUEST, RoleEnum.USER)
  @Post("uploads/:uploadId/cancel")
  @ApiOperation({
    summary: "Cancel quote upload",
    description:
      "Cancel an in-progress quote upload. This will restore your upload count. Cannot cancel completed quotes.",
  })
  @ApiParam({
    name: "uploadId",
    description: "ID of the quote upload to cancel",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote upload cancelled successfully and count restored",
    type: QuoteUploadCancelResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote upload not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Cannot cancel completed quote or invalid request",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async cancelQuoteUpload(
    @Param("uploadId") uploadId: string,
    @User() user: JWTUserPayload,
  ): Promise<any> {
    return await this.quoteService.cancelQuoteUpload(uploadId, user);
  }

  @Roles(RoleEnum.GUEST, RoleEnum.USER)
  @Delete("uploads")
  @ApiOperation({
    summary: "Delete quote upload",
    description:
      "Soft delete quote uploads. Provide upload_ids: string[] in the JSON body; one ID deletes one, multiple IDs delete many.",
  })
  @ApiBody({
    required: true,
    schema: {
      type: "object",
      properties: {
        upload_ids: {
          type: "array",
          description: "Array of upload IDs to delete (one or many)",
          items: { type: "string" },
          example: ["507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"],
        },
      },
      required: ["upload_ids"],
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote upload deleted successfully",
    type: QuoteUploadDeleteResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote upload not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to delete quote upload",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async deleteQuoteUpload(
    @Body("upload_ids") uploadIds: string[],
    @User() user: JWTUserPayload,
  ): Promise<QuoteUploadDeleteResponseDto> {
    return await this.quoteService.deleteQuoteUpload(user, uploadIds);
  }

  @Roles(RoleEnum.ADMIN)
  @Patch("admin/uploads/archive")
  @ApiOperation({
    summary: "Archive customer quotes (Admin only)",
    description:
      "Archive customer quote uploads. Provide upload_ids: string[] in the JSON body. Archived quotes are hidden from the main admin quotes list and shown with processing_status=archived. Nothing is deleted: the customer still sees the quote and its report.",
  })
  @ApiBody({
    required: true,
    schema: {
      type: "object",
      properties: {
        upload_ids: {
          type: "array",
          description: "Array of upload IDs to archive (one or many)",
          items: { type: "string" },
          example: ["507f1f77bcf86cd799439011"],
        },
      },
      required: ["upload_ids"],
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote archived successfully",
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote not found or already archived",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ids or failed to archive",
  })
  async adminArchiveQuoteUploads(
    @Body("upload_ids") uploadIds: string[],
    @User() user: JWTUserPayload,
  ): Promise<{ message: string }> {
    return await this.quoteService.adminArchiveQuoteUploads(user, uploadIds);
  }

  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("admin/all")
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: "Get all quotes with customer data (Admin/SubAdmin only)",
    description:
      "Retrieve all quotes with populated customer information. Includes comprehensive filtering by quote and customer fields, sorting, and pagination. Returns summary statistics.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "All quotes with customer data retrieved successfully",
    type: AdminQuoteListResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve quotes with customer data",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async getAllQuotesWithCustomerData(
    @Query() query: AdminQuoteQueryDto,
    @User() user: JWTUserPayload,
  ): Promise<AdminQuoteListResponseDto> {
    return await this.quoteService.getAllQuotesWithCustomerData(user, query);
  }

  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @Get("admin/all/export")
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: "Export all quotes to CSV (Admin/SubAdmin only)",
    description:
      "Export all quotes with customer data to CSV format. Supports all filters: Customer (email, name, phone), Service Category, ZIP Code, Upload Date, Processing Status, and includes Fairness Score. Returns CSV file download.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quotes exported to CSV successfully",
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
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to export quotes to CSV",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  async exportQuotesAsCsv(
    @Query() query: AdminQuoteQueryDto,
    @User() user: JWTUserPayload,
    @Res() res: Response,
  ): Promise<void> {
    const csvContent = await this.quoteService.exportQuotesAsCsv(user, query);

    // Create buffer from CSV content with UTF-8 encoding
    const buffer = Buffer.from(csvContent, "utf8");

    // Generate filename with timestamp
    const timestamp = new Date().toISOString().split("T")[0];
    const filename = `quotes_export_${timestamp}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", buffer.length.toString());
    res.send(buffer);
  }
}
