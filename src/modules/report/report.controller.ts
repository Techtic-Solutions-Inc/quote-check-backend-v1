import {
  Controller,
  Post,
  Body,
  UseGuards,
  HttpStatus,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { User } from "../../common/decorators/user.decorator";
import { UserDocument } from "../../database/schemas/user.schema";
import { ApiResponseDto } from "../../common/dto/api-response.dto";
import { GeneratePdfReportDto, PdfReportResponseDto } from "./dto/report.dto";
import { PdfGenerationService } from "../../common/services/pdf-generation.service";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { ProcessedQuote } from "../../database/schemas/processed-quote.schema";
import { User as UserSchema } from "../../database/schemas/user.schema";
@ApiTags("PDF Reports")
@Controller("pdf-reports")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class PdfReportController {
  constructor(
    private readonly pdfGenerationService: PdfGenerationService,
    @InjectModel(ProcessedQuote.name)
    private processedQuoteModel: Model<ProcessedQuote>,
    @InjectModel(UserSchema.name)
    private userModel: Model<UserDocument>
  ) {}

  @Post("generate")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN)
  @ApiOperation({
    summary: "Generate PDF report for a processed quote",
    description: `
      Generates a professional PDF report for a processed quote and sends it via email.
      
      **Features:**
      - Generates PDF with company theme (red #D82F44 and black)
      - Includes comprehensive quote analysis
      - Stores PDF in S3 (production) or locally (development)
      - Sends email with download link
      - Returns full PDF URL to frontend
      
      **Requirements:**
      - Quote must be in 'completed' processing status
      - User must be the uploader or have appropriate permissions
      
      **PDF Report Contents:**
      - Vendor information
      - Line-by-line item analysis with verdicts
      - Fairness score and overall verdict
      - Transparency issues identified
      - Quote totals breakdown
      - Professional recommendations
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      "PDF report generated successfully. If email was provided, it will also be sent via email.",
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "PDF report generated successfully",
        data: {
          report_id: "507f1f77bcf86cd799439012",
          report_url:
            "https://s3.amazonaws.com/bucket/reports/quote-report-123456.pdf",
          file_name: "quote-report-507f1f77bcf86cd799439011-1699999999.pdf",
          file_size: 245760,
          sent_to_email: "customer@example.com",
          email_sent: true,
          generated_at: "2025-01-15T10:30:00.000Z",
          vendor_name: "ABC Plumbing Services",
          service_category: "PLUMBING",
          fairness_score: 75,
          quote_total: 1500.0,
        },
        timestamp: "2025-01-15T10:30:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid request or quote not completed",
    schema: {
      example: {
        success: false,
        status_code: 400,
        message: "Quote processing is not completed yet",
        timestamp: "2025-01-15T10:30:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Processed quote not found",
    schema: {
      example: {
        success: false,
        status_code: 404,
        message: "Processed quote with ID 507f1f77bcf86cd799439011 not found",
        timestamp: "2025-01-15T10:30:00.000Z",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async generatePdfReport(
    @Body() generatePdfDto: GeneratePdfReportDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<PdfReportResponseDto>> {
    // Find processed quote
    const processedQuote = await this.processedQuoteModel
      .findById(generatePdfDto.processed_quote_id)
      .exec();

    if (!processedQuote) {
      throw new NotFoundException(
        `Processed quote with ID ${generatePdfDto.processed_quote_id} not found`
      );
    }

    // Validate processing status
    if (processedQuote.processing_status !== "completed") {
      throw new BadRequestException(
        "Quote processing is not completed yet. Please wait for processing to complete."
      );
    }

    // Check if user has permission to generate report
    // (User must be the uploader or an admin)
    if (
      processedQuote.uploader_id &&
      processedQuote.uploader_id.toString() !== user._id.toString() &&
      user.role !== RoleEnum.ADMIN
    ) {
      throw new BadRequestException(
        "You do not have permission to generate a report for this quote"
      );
    }

    const userData = await this.userModel.findById(user._id).exec();

    // Generate PDF
    const { fileUrl, fileName, reportId } =
      await this.pdfGenerationService.generatePdfFromQuote(
        processedQuote,
        userData
      );

    // Send email only if email is provided
    let emailSent = false;
    let sentToEmail = null;

    if (generatePdfDto.email) {
      await this.pdfGenerationService.sendPdfReportEmail(
        userData,
        processedQuote,
        fileUrl,
        reportId,
        generatePdfDto.email
      );
      emailSent = true;
      sentToEmail = generatePdfDto.email;
    }

    let fairnessScore = processedQuote.fairness_analysis?.fairness_score || 0;

    // Prepare response
    const response: PdfReportResponseDto = {
      report_id: reportId,
      report_url: fileUrl, // Return direct file URL (will work with proper Content-Type headers via middleware)
      file_name: fileName,
      file_size: 0, // Will be updated when we get the actual file size
      sent_to_email: sentToEmail,
      email_sent: emailSent,
      generated_at: new Date(),
      vendor_name: processedQuote.vendor_info?.name || "Vendor",
      service_category: processedQuote.vendor_info?.service_category || "",
      fairness_score: fairnessScore,
      quote_total: processedQuote.quote_totals?.grand_total || 0,
    };

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: emailSent
        ? "PDF report generated and sent successfully"
        : "PDF report generated successfully",
      data: response,
      timestamp: new Date().toISOString(),
    };
  }
}
