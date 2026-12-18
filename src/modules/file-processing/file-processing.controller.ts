import {
  Controller,
  Post,
  Get,
  Param,
  HttpStatus,
  UseGuards,
  Request,
  BadRequestException,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
  ApiBody,
} from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { FileProcessingService } from "@/common/services/file-processing.service";
import { ApiResponseDto } from "../../common/dto/api-response.dto";

// DTOs for request/response
class ProcessFileDto {
  quote_upload_id: string;
}

class ProcessFileResponseDto {
  status?: "processing" | "completed" | "failed" | "hold";
  processed_quote_id: string;
  processing_status?: "processing" | "completed" | "failed" | "hold";
  message?: string;
  error?: string;
  transparency_issues?: any;
  transparency_score?: number;
  expected_variance_percentage?: number;
}

class ProcessedQuoteDataDto {
  id: string;
  quote_upload_id: string;
  processing_status: string;
  processing_error?: string;
  vendor_info?: any;
  line_items?: any[];
  quote_totals?: any;
  transparency_issues?: any;
  fairness_analysis?: any;
  transparency_analysis?: any;
  ocr_confidence_score?: number;
  processing_duration_ms?: number;
  openai_model_used?: string;
  ai_service_used?: "openai" | "gemini";
  created_at?: Date;
  updated_at?: Date;
}

@ApiTags("File Processing")
@Controller("file-processing")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class FileProcessingController {
  constructor(private readonly fileProcessingService: FileProcessingService) {}

  @Post("process/:quoteUploadId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Process quote file with OCR and AI analysis (Async)",
    description: `
      Starts processing a quote file using OCR to extract text and OpenAI to structure and analyze the data.

      **Process Flow:**
      1. Validates the quote upload ID
      2. Returns immediately with processing status
      3. Processes file in background (OCR + AI analysis)
      4. Updates database when complete

      **Response:**
      - Returns immediately with "processing" status
      - Use the status endpoint to check progress
      - Use the processed-data endpoint to get results when complete

      **Supported File Types:**
      - PDF files
      - Image files (JPEG, PNG, GIF)

      **AI Analysis Includes:**
      - Vendor information extraction
      - Line item breakdown with pricing
      - Quote totals calculation
      - Transparency issues identification
      - Fairness scoring (0-100)
      - Market comparison analysis
    `,
  })
  @ApiParam({
    name: "quoteUploadId",
    description: "MongoDB ObjectId of the quote upload to process",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote processing started successfully (returns immediately)",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: true },
        message: {
          type: "string",
          example: "Quote processing started successfully",
        },
        data: {
          type: "object",
          properties: {
            processed_quote_id: {
              type: "string",
              example: "507f1f77bcf86cd799439012",
            },
            processing_status: {
              type: "string",
              enum: ["processing", "completed", "failed"],
              example: "processing",
            },
            message: {
              type: "string",
              example:
                "Quote processing started. Use the status endpoint to check progress.",
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote upload not found",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: false },
        message: { type: "string", example: "Quote upload not found" },
        data: { type: "null" },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid quote upload ID or processing error",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: false },
        message: { type: "string", example: "Invalid quote upload ID format" },
        data: { type: "null" },
      },
    },
  })
  async processQuoteFile(
    @Param("quoteUploadId") quoteUploadId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<ProcessFileResponseDto>> {
    try {
      const result =
        await this.fileProcessingService.processQuoteFile(quoteUploadId);
      // If status is "hold", return with transparency_issues, transparency_score, and expected_variance_percentage in the response
      if (result.processing_status === "hold") {
        // Get values from result, with fallbacks
        const transparencyScore =
          typeof result.transparency_score === "number"
            ? result.transparency_score
            : result.transparency_score !== undefined &&
                result.transparency_score !== null
              ? Number(result.transparency_score)
              : 100;

        const expectedVariancePercentage =
          typeof result.expected_variance_percentage === "number"
            ? result.expected_variance_percentage
            : result.expected_variance_percentage !== undefined &&
                result.expected_variance_percentage !== null
              ? Number(result.expected_variance_percentage)
              : 0;

        // Build response object - explicitly set each field to ensure they're included
        const responseData: any = {
          status: result.processing_status,
          processed_quote_id: result.processed_quote_id,
          error: result.message || "",
          transparency_issues: result.transparency_issues || {},
          transparency_score: transparencyScore,
          expected_variance_percentage: expectedVariancePercentage,
        };

        return {
          success: true,
          status_code: HttpStatus.OK,
          message: "Processing status retrieved successfully",
          data: responseData,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        success: true,
        status_code: HttpStatus.OK,
        message: "Quote processing completed successfully",
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }

  @Get("processed-data/:quoteUploadId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get processed quote data",
    description: `
      Retrieves the processed quote data including AI analysis results.

      **Returns:**
      - Structured vendor information
      - Line items with pricing and analysis
      - Quote totals breakdown
      - Transparency issues identified
      - Fairness analysis with scoring
      - Transparency analysis with red flags
      - Processing metadata (confidence scores, duration, etc.)

      **Use Cases:**
      - Display processed quote to frontend users
      - Show AI analysis results
      - Provide detailed quote breakdown
    `,
  })
  @ApiParam({
    name: "quoteUploadId",
    description: "MongoDB ObjectId of the quote upload",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Processed quote data retrieved successfully",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: true },
        message: {
          type: "string",
          example: "Processed quote data retrieved successfully",
        },
        data: {
          type: "object",
          properties: {
            id: { type: "string", example: "507f1f77bcf86cd799439012" },
            quote_upload_id: {
              type: "string",
              example: "507f1f77bcf86cd799439011",
            },
            processing_status: { type: "string", example: "completed" },
            vendor_info: {
              type: "object",
              properties: {
                name: { type: "string", example: "ABC Plumbing Services" },
                date: { type: "string", example: "2024-01-15" },
                location: {
                  type: "string",
                  example: "123 Main St, City, State",
                },
                zip_code: { type: "string", example: "12345" },
                service_category: { type: "string", example: "Plumbing" },
              },
            },
            line_items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  item_name: {
                    type: "string",
                    example: "Kitchen faucet replacement",
                  },
                  quantity: { type: "number", example: 1 },
                  unit_price: { type: "number", example: 150.0 },
                  total_price: { type: "number", example: 150.0 },
                  classification_tag: { type: "string", example: "Labor" },
                  verdict: { type: "string", example: "Fair" },
                  benchmark_price_range: {
                    type: "object",
                    properties: {
                      min: { type: "number", example: 120 },
                      max: { type: "number", example: 180 },
                    },
                  },
                },
              },
            },
            quote_totals: {
              type: "object",
              properties: {
                subtotal: { type: "number", example: 150.0 },
                taxes_fees: { type: "number", example: 12.0 },
                grand_total: { type: "number", example: 162.0 },
                discount: { type: "number", example: 0 },
              },
            },
            fairness_analysis: {
              type: "object",
              properties: {
                fairness_score: { type: "number", example: 75 },
                verdict_label: { type: "string", example: "Fair Price" },
                color_code: { type: "string", example: "yellow" },
              },
            },
            transparency_analysis: {
              type: "object",
              properties: {
                transparency_score: { type: "number", example: 60 },
                red_flags: {
                  type: "array",
                  items: { type: "string" },
                  example: [
                    "Missing model numbers",
                    "Vague labor descriptions",
                  ],
                },
              },
            },
            ocr_confidence_score: { type: "number", example: 85.5 },
            processing_duration_ms: { type: "number", example: 15000 },
            openai_model_used: { type: "string", example: "gpt-4o" },
            created_at: { type: "string", format: "date-time" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Processed quote not found",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: false },
        message: { type: "string", example: "Processed quote not found" },
        data: { type: "null" },
      },
    },
  })
  async getProcessedQuoteData(
    @Param("quoteUploadId") quoteUploadId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<ProcessedQuoteDataDto>> {
    try {
      const result =
        await this.fileProcessingService.getProcessedQuoteData(quoteUploadId);

      return {
        success: true,
        status_code: HttpStatus.OK,
        message: "Processed quote data retrieved successfully",
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }

  @Get("processing-status/:quoteUploadId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Get quote processing status",
    description: `
      Checks the current processing status of a quote upload.

      **Status Values:**
      - not_started: Processing hasn't been initiated
      - processing: Currently being processed
      - completed: Successfully processed
      - failed: Processing failed with error
      - hold: Processing on hold due to transparency issues

      **When status is "hold":**
      - Returns transparency_issues, transparency_score, and expected_variance_percentage
      - expected_variance_percentage is retrieved from transparency_analysis
    `,
  })
  @ApiParam({
    name: "quoteUploadId",
    description: "MongoDB ObjectId of the quote upload",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Processing status retrieved successfully",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: true },
        message: {
          type: "string",
          example: "Processing status retrieved successfully",
        },
        data: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: [
                "not_started",
                "processing",
                "completed",
                "failed",
                "hold",
              ],
              example: "processing",
            },
            processed_quote_id: {
              type: "string",
              example: "507f1f77bcf86cd799439012",
            },
            error: {
              type: "string",
              example: "Processing error message if failed",
            },
            transparency_issues: {
              type: "object",
              description: "Included when status is 'hold'",
              properties: {
                vague_descriptions: {
                  type: "array",
                  items: { type: "string" },
                },
                missing_breakdowns: {
                  type: "array",
                  items: { type: "string" },
                },
                unclear_pricing: { type: "array", items: { type: "string" } },
                missing_warranty_info: {
                  type: "array",
                  items: { type: "string" },
                },
                missing_model_numbers: {
                  type: "array",
                  items: { type: "string" },
                },
                red_flags: { type: "array", items: { type: "string" } },
              },
            },
            transparency_score: {
              type: "number",
              description: "Included when status is 'hold'",
              example: 60,
            },
            expected_variance_percentage: {
              type: "number",
              description:
                "Included when status is 'hold', retrieved from transparency_analysis",
              example: 12.5,
            },
          },
        },
      },
    },
  })
  async getProcessingStatus(
    @Param("quoteUploadId") quoteUploadId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<any>> {
    try {
      const result =
        await this.fileProcessingService.getProcessingStatus(quoteUploadId);

      return {
        success: true,
        status_code: HttpStatus.OK,
        message: "Processing status retrieved successfully",
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }

  @Post("retry/:quoteUploadId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Retry failed quote processing",
    description: `
      Retries processing for a quote that previously failed.
      Removes the failed processing record and starts fresh processing.
    `,
  })
  @ApiParam({
    name: "quoteUploadId",
    description: "MongoDB ObjectId of the quote upload to retry",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Quote processing retry started successfully",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: true },
        message: {
          type: "string",
          example: "Quote processing retry started successfully",
        },
        data: {
          type: "object",
          properties: {
            processed_quote_id: {
              type: "string",
              example: "507f1f77bcf86cd799439012",
            },
            processing_status: {
              type: "string",
              enum: ["processing", "completed", "failed"],
              example: "processing",
            },
            message: { type: "string", example: "Quote is being processed" },
          },
        },
      },
    },
  })
  async retryProcessing(
    @Param("quoteUploadId") quoteUploadId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<ProcessFileResponseDto>> {
    try {
      const result =
        await this.fileProcessingService.retryProcessing(quoteUploadId);

      return {
        success: true,
        status_code: HttpStatus.OK,
        message: "Quote processing retry started successfully",
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }

  @Get("check-file/:quoteUploadId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Check file accessibility before processing",
    description: `
      Checks if the file URL is accessible and valid before starting processing.
      This can help identify issues early and provide better error messages.
    `,
  })
  @ApiParam({
    name: "quoteUploadId",
    description: "MongoDB ObjectId of the quote upload to check",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "File accessibility check completed",
    schema: {
      type: "object",
      properties: {
        success: { type: "boolean", example: true },
        message: {
          type: "string",
          example: "File accessibility check completed",
        },
        data: {
          type: "object",
          properties: {
            accessible: { type: "boolean", example: true },
            contentLength: { type: "number", example: 1024000 },
            contentType: { type: "string", example: "application/pdf" },
            fileSizeKB: { type: "number", example: 1000 },
            error: { type: "string", example: null },
          },
        },
      },
    },
  })
  async checkFileAccessibility(
    @Param("quoteUploadId") quoteUploadId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<any>> {
    try {
      const result =
        await this.fileProcessingService.checkFileAccessibility(quoteUploadId);

      return {
        success: true,
        status_code: HttpStatus.OK,
        message: "File accessibility check completed",
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }

  @Post("cancel/:processedQuoteId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Cancel hold processing and remove data",
    description: `
      Cancels a quote that is on hold status and removes it from the database.
      This will also restore the quote upload usage count.
    `,
  })
  @ApiParam({
    name: "processedQuoteId",
    description: "MongoDB ObjectId of the processed quote to cancel",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Hold processing cancelled successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid request or quote is not on hold",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Processed quote not found",
  })
  async cancelHoldProcessing(
    @Param("processedQuoteId") processedQuoteId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<any>> {
    try {
      await this.fileProcessingService.cancelHoldProcessing(processedQuoteId);

      return {
        success: true,
        status_code: HttpStatus.OK,
        message: "Hold processing cancelled and data removed successfully",
        data: null,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }

  @Post("run-anyway/:processedQuoteId")
  @Roles(RoleEnum.USER, RoleEnum.VENDOR, RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Continue processing from hold status",
    description: `
      Continues processing a quote that is on hold status.
      This will skip the transparency validation and complete the processing.
      The quote will be marked as completed.
    `,
  })
  @ApiParam({
    name: "processedQuoteId",
    description: "MongoDB ObjectId of the processed quote to continue",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Processing continued and completed successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid request or quote is not on hold",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Processed quote not found",
  })
  async continueProcessingFromHold(
    @Param("processedQuoteId") processedQuoteId: string,
    @Request() req: any
  ): Promise<ApiResponseDto<any>> {
    try {
      await this.fileProcessingService.continueProcessingFromHold(
        processedQuoteId
      );

      return {
        success: true,
        status_code: HttpStatus.OK,
        message:
          "Processing continued successfully. Use the status endpoint to check progress.",
        data: {
          processed_quote_id: processedQuoteId,
          processing_status: "processing",
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        status_code: HttpStatus.BAD_REQUEST,
        message: error.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  }
}
