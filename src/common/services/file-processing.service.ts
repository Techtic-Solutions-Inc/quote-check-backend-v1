import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConfigService } from "@nestjs/config";
import { Model, Types } from "mongoose";
import {
  QuoteUpload,
  QuoteUploadDocument,
} from "@/database/schemas/quote-upload.schema";
import {
  ProcessedQuote,
  ProcessedQuoteDocument,
  TransparencyIssues,
} from "@/database/schemas/processed-quote.schema";
import {
  FairnessScale,
  FairnessScaleDocument,
} from "@/database/schemas/fairness-scale.schema";
import {
  InviteBid,
  InviteBidDocument,
} from "@/database/schemas/invite-bid.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionDocument,
  VendorBidStatus,
} from "@/database/schemas/vendor-bid-submission.schema";
import { QuoteUploadService } from "@/common/services/quote-upload.service";
import { OcrService } from "./ocr.service";
import { OpenaiService } from "./openai.service";
import { GeminiService } from "./gemini.service";
import { UploadService } from "@/modules/upload/upload.service";
import { Inject } from "@nestjs/common";
import {
  normalizeLineItemPricing,
  normalizeLaborItemPricing,
} from "@/common/utils/line-item-pricing.util";

interface ProcessFileResult {
  processed_quote_id: string;
  processing_status: "processing" | "completed" | "failed" | "hold";
  message: string;
  transparency_issues?: any;
  transparency_score?: number;
  expected_variance_percentage?: number;
}

@Injectable()
export class FileProcessingService {
  private readonly logger = new Logger(FileProcessingService.name);
  private readonly processingCache = new Map<string, Promise<any>>();

  constructor(
    @InjectModel(QuoteUpload.name)
    private readonly quoteUploadModel: Model<QuoteUploadDocument>,
    @InjectModel(ProcessedQuote.name)
    private readonly processedQuoteModel: Model<ProcessedQuoteDocument>,
    @InjectModel(FairnessScale.name)
    private readonly fairnessScaleModel: Model<FairnessScaleDocument>,
    @InjectModel(InviteBid.name)
    private readonly inviteBidModel: Model<InviteBidDocument>,
    @InjectModel(VendorBidSubmission.name)
    private readonly vendorBidSubmissionModel: Model<VendorBidSubmissionDocument>,
    private readonly quoteUploadService: QuoteUploadService,
    private readonly ocrService: OcrService,
    // private readonly openaiService: OpenaiService,
    private readonly geminiService: GeminiService,
    private readonly configService: ConfigService,
    private readonly uploadService: UploadService,
  ) {}

  /**
   * Process a quote file using OCR and OpenAI analysis (async with immediate response)
   * @param quoteUploadId - ID of the quote upload to process
   * @returns Promise with processing result
   */
  async processQuoteFile(quoteUploadId: string): Promise<ProcessFileResult> {
    try {
      this.logger.log(`Starting quote processing for ID: ${quoteUploadId}`);

      // Validate ObjectId
      if (!Types.ObjectId.isValid(quoteUploadId)) {
        throw new BadRequestException("Invalid quote upload ID format");
      }

      // Find the quote upload
      const quoteUpload = await this.quoteUploadModel.findById(quoteUploadId);
      if (!quoteUpload) {
        throw new NotFoundException("Quote upload not found");
      }

      // Check if already processed
      const existingProcessed = await this.processedQuoteModel
        .findOne({
          quote_upload_id: new Types.ObjectId(quoteUploadId),
        })
        .lean(); // Use .lean() to get plain JavaScript object

      console.log("=== SERVICE: Checking existing processed quote ===");
      console.log(
        "=== SERVICE: existingProcessed ===",
        existingProcessed ? "exists" : "null",
      );
      if (existingProcessed) {
        console.log(
          "=== SERVICE: existingProcessed.processing_status ===",
          existingProcessed.processing_status,
        );
        console.log(
          "=== SERVICE: existingProcessed._id ===",
          existingProcessed._id,
        );
      }

      if (existingProcessed) {
        if (existingProcessed.processing_status === "completed") {
          return {
            processed_quote_id: existingProcessed._id.toString(),
            processing_status: "completed",
            message: "Quote already processed successfully",
          };
        } else if (existingProcessed.processing_status === "processing") {
          console.log(
            "=== SERVICE: Status is 'processing', returning processing status ===",
          );
          return {
            processed_quote_id: existingProcessed._id.toString(),
            processing_status: "processing",
            message: "Quote is currently being processed",
          };
        }
      }

      // Create processed quote record
      const processedQuote =
        existingProcessed ||
        new this.processedQuoteModel({
          quote_upload_id: new Types.ObjectId(quoteUploadId),
          uploader_id: quoteUpload.uploader_id,
          uploader_role: quoteUpload.uploader_role,
          processing_status: "processing",
        });

      await processedQuote.save();

      // Check if already processing to avoid duplicates
      const cacheKey = `processing_${quoteUploadId}`;
      if (!this.processingCache.has(cacheKey)) {
        const processingPromise = this.processAsync(
          quoteUpload,
          processedQuote._id.toString(),
        )
          .catch(async (error) => {
            const errorMessage = error?.message || String(error);
            this.logger.error(`Async processing error: ${errorMessage}`);

            // COMMENTED OUT: insufficient_data logic
            // Check if this is insufficient_data error - processAsync already handled deletion
            // const isInsufficientData =
            //   error instanceof BadRequestException &&
            //   (errorMessage.includes("missing important pricing information") ||
            //     errorMessage.includes(
            //       "required pricing details weren't detected"
            //     ));

            // Only update status if it's not insufficient_data (record already deleted)
            // if (!isInsufficientData) {
            try {
              await this.updateProcessingStatus(
                processedQuote._id.toString(),
                "failed",
                errorMessage,
              );
            } catch (updateError) {
              // Record might already be deleted, ignore error
              this.logger.warn(
                `Could not update processing status, record may have been deleted: ${updateError.message}`,
              );
            }
            await this.restoreQuoteUsageOnFailure(quoteUpload);
            // COMMENTED OUT: For insufficient_data, processAsync already handled deletion and count restoration
            // For insufficient_data, processAsync already handled deletion and count restoration
          })
          .finally(() => {
            // Remove from cache when done
            this.processingCache.delete(cacheKey);
          });

        this.processingCache.set(cacheKey, processingPromise);
      }

      // Return immediately with processing status
      return {
        processed_quote_id: processedQuote._id.toString(),
        processing_status: "processing",
        message:
          "Quote processing started. Use the status endpoint to check progress.",
      };
    } catch (error) {
      this.logger.error(`Error starting quote processing: ${error.message}`);
      throw error;
    }
  }

  /**
   * Process file asynchronously (background processing)
   */
  private async processAsync(
    quoteUpload: QuoteUploadDocument,
    processedQuoteId: string,
  ): Promise<void> {
    const startTime = Date.now();

    try {
      this.logger.log(`Starting async processing for quote ${quoteUpload._id}`);

      // Determine which AI service to use based on quote upload's ai_service field
      const aiService = quoteUpload.ai_service || "gemini";
      const aiServiceInstance =
        aiService === "gemini" ? this.geminiService : null;
      // this.openaiService;

      this.logger.log(
        `Using ${aiService} service for quote processing: ${quoteUpload._id}`,
      );

      const fileUrl = this.uploadService.resolveQuoteDocumentPublicUrl(
        quoteUpload.file_url,
        quoteUpload.file_path,
      );

      // Step 2: Structure and analyze with selected AI service (Now accepts file URL directly)
      let analysisResult;
      try {
        analysisResult = await aiServiceInstance.structureAndAnalyzeQuote(
          fileUrl,
          quoteUpload.mime_type,
          quoteUpload.zip_code,
          quoteUpload.service_type,
          quoteUpload.file_name,
          quoteUpload.file_path,
        );
        this.logger.log(
          `${aiService} analysis completed with direct file URL processing`,
        );
      } catch (error) {
        // Re-throw error - no hold flow, continue with normal error handling
        throw error;
      }

      // Step 4: Prepare result with ALL enhanced fields
      const shouldRestoreQuoteLimit =
        (analysisResult?.analysis as any)?.should_restore_quote_limit || false;
      const marketValueWarning =
        (analysisResult?.analysis as any)?.market_value_warning || false;
      const hasMissingUnitPrices =
        (analysisResult?.analysis as any)?.has_missing_unit_prices || false;

      // Restore quote upload count if market value is too high
      if (shouldRestoreQuoteLimit) {
        await this.restoreQuoteUsageOnFailure(quoteUpload);
        this.logger.log(
          `Restored upload count for ${quoteUpload.uploader_role} ${quoteUpload.uploader_id} due to market value being 3x the vendor total`,
        );
      }

      const result: any = {
        vendor_info: analysisResult?.structured_data?.vendor_info || {},
        customer_info: analysisResult?.structured_data?.customer_info || {},
        line_items: analysisResult?.structured_data?.line_items || [],
        labor_items: analysisResult?.structured_data?.labor_items || [],
        fees_and_taxes_items:
          analysisResult?.structured_data?.fees_and_taxes_items || [],
        quote_totals: analysisResult?.structured_data?.quote_totals || {},
        transparency_issues:
          analysisResult?.structured_data?.transparency_issues || {},
        terms_and_conditions:
          analysisResult?.structured_data?.terms_and_conditions || {},
        notes_and_conditions: analysisResult?.structured_data
          ?.notes_and_conditions || {
          notes: [],
          conditional_conditions: [],
        },
        document_info: analysisResult?.structured_data?.document_info || null,
        analysis_meta: analysisResult?.analysis?.analysis_meta || null,
        ai_raw_responses: analysisResult?.ai_raw_responses || null,
        fairness_analysis: analysisResult?.analysis?.fairness_analysis || {},
        transparency_analysis:
          analysisResult?.analysis?.transparency_analysis || {},
        report_summary: analysisResult?.analysis?.report_summary || {},
        raw_extracted_text: null, // OCR extraction disabled - using direct file URL processing
        ocr_confidence_score: null, // OCR extraction disabled - using direct file URL processing
        openai_model_used:
          aiService === "openai"
            ? this.configService.get<string>("OPENAI_MODEL") || "gpt-4o"
            : this.configService.get<string>("GEMINI_MODEL") ||
              "gemini-3.1-pro-preview",
        ai_service_used: aiService,
        report_location: analysisResult?.analysis?.report_location || {},
        market_value_warning: marketValueWarning,
        has_missing_unit_prices: hasMissingUnitPrices,
        market_pricing_grounding:
          analysisResult?.analysis?.market_pricing_grounding,
      };

      if (marketValueWarning) {
        this.logger.log(
          `Saving market_value_warning=true for quote ${quoteUpload._id}`,
        );
      }

      // Ensure grand total is always calculated (safety check)
      this.ensureGrandTotalCalculated(result);

      // COMMENTED OUT: Validate verdict_label before saving - throw error if insufficient_data
      // const fairnessAnalysis = result.fairness_analysis as any;
      // const verdictLabel = fairnessAnalysis?.verdict_label;
      // if (verdictLabel === "insufficient_data") {
      //   const errorMessage =
      //     "Your quote couldn't be processed because required pricing details weren't detected. Add the missing prices, quantities, or totals and try uploading again.";
      //   this.logger.warn(
      //     `Insufficient data detected for quote ${quoteUpload._id}, preventing save to database`
      //   );
      //   throw new BadRequestException(errorMessage);
      // }

      const processingDuration = Date.now() - startTime;

      // Update the processed quote with results
      await this.updateProcessingStatus(processedQuoteId, "completed", null, {
        ...result,
        processing_duration_ms: processingDuration,
      });

      this.logger.log(
        `Async processing completed in ${processingDuration}ms for quote ${quoteUpload._id}`,
      );
    } catch (error) {
      const errorMessage = error?.message || String(error);
      this.logger.error(`Error in async processing: ${errorMessage}`);

      // COMMENTED OUT: Check if this is an insufficient_data error - if so, delete records completely
      // const isInsufficientData =
      //   error instanceof BadRequestException &&
      //   (errorMessage.includes("missing important pricing information") ||
      //     errorMessage.includes("required pricing details weren't detected"));

      // Restore quote upload count first (before any deletions) - only for actual failures
      await this.restoreQuoteUsageOnFailure(quoteUpload);
      this.logger.log(
        `Restored upload count for ${quoteUpload.uploader_role} ${quoteUpload.uploader_id} after failed processing`,
      );

      // COMMENTED OUT: insufficient_data handling
      // if (isInsufficientData) {
      //   // Mark processed quote as failed with error message (don't save analysis data)
      //   // This ensures status shows "failed" instead of "not_started"
      //   try {
      //     await this.updateProcessingStatus(
      //       processedQuoteId,
      //       "failed",
      //       errorMessage
      //     );
      //     this.logger.log(
      //       `Marked processed quote ${processedQuoteId} as failed due to insufficient data`
      //     );
      //   } catch (updateError) {
      //     this.logger.error(
      //       `Failed to update processing status: ${updateError.message}`
      //     );
      //   }

      //   // Delete quote upload record (hard delete) - removes from history
      //   try {
      //     await this.quoteUploadModel.findByIdAndDelete(quoteUpload._id);
      //     this.logger.log(
      //       `Deleted quote upload record ${quoteUpload._id} due to insufficient data - removed from upload history`
      //     );
      //   } catch (deleteError) {
      //     this.logger.error(
      //       `Failed to delete quote upload ${quoteUpload._id}: ${deleteError.message}`
      //     );
      //   }
      // } else {
      {
        // For other errors, mark as failed but keep records
        await this.updateProcessingStatus(
          processedQuoteId,
          "failed",
          errorMessage,
        );
      }
    }
  }

  /**
   * Update processing status in database
   */
  private async updateProcessingStatus(
    processedQuoteId: string,
    status: "processing" | "completed" | "failed" | "hold",
    error?: string,
    data?: any,
  ): Promise<void> {
    try {
      const updateData: any = {
        processing_status: status,
        updated_at: new Date(),
      };

      if (error) {
        updateData.processing_error = error;
      }

      if (data) {
        Object.assign(updateData, data);
      }

      await this.processedQuoteModel.findByIdAndUpdate(
        processedQuoteId,
        updateData,
      );
    } catch (updateError) {
      this.logger.error(
        `Failed to update processing status: ${updateError.message}`,
      );
    }
  }

  /**
   * Get processed quote data by quote upload ID
   * @param quoteUploadId - ID of the quote upload
   * @returns Promise with processed quote data
   */
  async getProcessedQuoteData(quoteUploadId: string): Promise<any> {
    try {
      this.logger.log(`Fetching processed quote data for ID: ${quoteUploadId}`);

      // Validate ObjectId
      if (!Types.ObjectId.isValid(quoteUploadId)) {
        throw new BadRequestException("Invalid quote upload ID format");
      }

      // Find the processed quote
      const processedQuote = await this.processedQuoteModel
        .findOne({ quote_upload_id: new Types.ObjectId(quoteUploadId) })
        .populate("quote_upload_id")
        .lean();

      if (!processedQuote) {
        throw new NotFoundException("Processed quote not found");
      }

      // Apply same qty/unit/total rules as extraction (qty=1 + unit=total when only one price).
      const line_items = (processedQuote.line_items || []).map((item: any) =>
        normalizeLineItemPricing({ ...item }),
      );

      const labor_items = (processedQuote.labor_items || []).map((item: any) =>
        normalizeLaborItemPricing({ ...item }),
      );

      // Return the processed data with ALL fields
      const response: any = {
        id: processedQuote._id,
        quote_upload_id: processedQuote.quote_upload_id,
        processing_status: processedQuote.processing_status,
        processing_error: processedQuote.processing_error,
        vendor_info: processedQuote.vendor_info,
        customer_info: processedQuote.customer_info,
        line_items,
        labor_items,
        fees_and_taxes_items: processedQuote.fees_and_taxes_items,
        quote_totals: processedQuote.quote_totals,
        transparency_issues: processedQuote.transparency_issues
          ? {
              ...(processedQuote.transparency_issues as any),
              tax_issue:
                (processedQuote.transparency_issues as any)?.tax_issue || [],
            }
          : {
              vague_descriptions: [],
              missing_breakdowns: [],
              unclear_pricing: [],
              tax_issue: [],
              missing_warranty_info: [],
              warranty_duration_insufficient: [],
              missing_model_numbers: [],
              red_flags: [],
              date_issue: [],
            },
        terms_and_conditions: processedQuote.terms_and_conditions,
        notes_and_conditions: processedQuote.notes_and_conditions,
        document_info: (processedQuote as any).document_info || null,
        fairness_analysis: processedQuote.fairness_analysis,
        transparency_analysis: processedQuote.transparency_analysis,
        report_summary: processedQuote.report_summary,
        // ocr_confidence_score: processedQuote.ocr_confidence_score,
        processing_duration_ms: processedQuote.processing_duration_ms,
        // openai_model_used: processedQuote.openai_model_used,
        // ai_service_used: processedQuote.ai_service_used,
        report_location: processedQuote.report_location,
        created_at: processedQuote.created_at,
        updated_at: processedQuote.updated_at,
      };

      // Include market_value_warning from the database
      response.market_value_warning =
        (processedQuote as any).market_value_warning || false;
      // Include has_missing_unit_prices from the database
      response.has_missing_unit_prices =
        (processedQuote as any).has_missing_unit_prices || false;
      // Whether the customer has already accepted a vendor bid for this quote
      // (used by the report page to hide the "Invite Vendors" actions)
      response.has_accepted_bid = await this.hasAcceptedBidForProcessedQuote(
        processedQuote._id as Types.ObjectId,
      );

      return response;
    } catch (error) {
      this.logger.error(`Error fetching processed quote: ${error.message}`);
      throw error;
    }
  }

  /**
   * Check whether any vendor bid for invites created from this processed quote
   * has been approved (accepted) by the customer. Approval is final, so once
   * true it stays true. Never throws: on lookup failure it returns false so the
   * report still loads.
   */
  private async hasAcceptedBidForProcessedQuote(
    processedQuoteId: Types.ObjectId,
  ): Promise<boolean> {
    try {
      const inviteBidIds = await this.inviteBidModel
        .find({ processed_quote_id: processedQuoteId })
        .distinct("_id")
        .exec();

      if (inviteBidIds.length === 0) {
        return false;
      }

      const approvedBid = await this.vendorBidSubmissionModel
        .exists({
          invite_bid_id: { $in: inviteBidIds },
          status: VendorBidStatus.APPROVED,
        })
        .exec();

      return !!approvedBid;
    } catch (error) {
      this.logger.warn(
        `Failed to check accepted bids for processed quote ${processedQuoteId}: ${error.message}`,
      );
      return false;
    }
  }

  /**
   * Get processing status for a quote upload
   * @param quoteUploadId - ID of the quote upload
   * @returns Promise with processing status
   */
  async getProcessingStatus(quoteUploadId: string): Promise<{
    status: string;
    processed_quote_id?: string;
    error?: string;
    transparency_issues?: {
      vague_descriptions?: string[];
      missing_breakdowns?: string[];
      unclear_pricing?: string[];
      tax_issue?: string[];
      missing_warranty_info?: string[];
      missing_model_numbers?: string[];
      red_flags?: string[];
    };
    transparency_score?: number;
    expected_variance_percentage?: number;
  }> {
    try {
      const processedQuote = await this.processedQuoteModel.findOne({
        quote_upload_id: new Types.ObjectId(quoteUploadId),
      });

      if (!processedQuote) {
        return { status: "not_started" };
      }

      // Return transparency_issues object as-is from database (include all fields)
      const transparencyIssues = processedQuote.transparency_issues
        ? {
            vague_descriptions:
              (processedQuote.transparency_issues as any)?.vague_descriptions ||
              [],
            missing_breakdowns:
              (processedQuote.transparency_issues as any)?.missing_breakdowns ||
              [],
            unclear_pricing:
              (processedQuote.transparency_issues as any)?.unclear_pricing ||
              [],
            tax_issue:
              (processedQuote.transparency_issues as any)?.tax_issue || [],
            missing_warranty_info:
              (processedQuote.transparency_issues as any)
                ?.missing_warranty_info || [],
            warranty_duration_insufficient:
              (processedQuote.transparency_issues as any)
                ?.warranty_duration_insufficient || [],
            missing_model_numbers:
              (processedQuote.transparency_issues as any)
                ?.missing_model_numbers || [],
            date_issue:
              (processedQuote.transparency_issues as any)?.date_issue || [],
            red_flags:
              (processedQuote.transparency_issues as any)?.red_flags || [],
          }
        : undefined;

      // If status is "hold", include transparency_score and expected_variance_percentage
      if (processedQuote.processing_status === "hold") {
        const transparencyAnalysis =
          processedQuote.transparency_analysis as any;

        // Calculate transparency_score from transparency_issues
        const transparencyScore = this.calculateTransparencyScore(
          transparencyIssues as TransparencyIssues,
        );

        // Get expected_variance_percentage from saved transparency_analysis, or calculate if not saved
        const expectedVariancePercentage =
          transparencyAnalysis?.expected_variance_percentage !== undefined &&
          transparencyAnalysis?.expected_variance_percentage !== null
            ? transparencyAnalysis.expected_variance_percentage
            : this.calculateExpectedVariancePercentage(
                transparencyIssues as TransparencyIssues,
              );

        // Ensure values are always numbers
        const finalTransparencyScore =
          typeof transparencyScore === "number" && !isNaN(transparencyScore)
            ? transparencyScore
            : 100;
        const finalExpectedVariancePercentage =
          typeof expectedVariancePercentage === "number" &&
          !isNaN(expectedVariancePercentage)
            ? expectedVariancePercentage
            : 0;

        return {
          status: processedQuote.processing_status,
          processed_quote_id: processedQuote._id.toString(),
          error: processedQuote.processing_error,
          transparency_issues: transparencyIssues,
          transparency_score: finalTransparencyScore,
          expected_variance_percentage: finalExpectedVariancePercentage,
        };
      }

      return {
        status: processedQuote.processing_status,
        processed_quote_id: processedQuote._id.toString(),
        error: processedQuote.processing_error,
        transparency_issues: transparencyIssues,
      };
    } catch (error) {
      this.logger.error(`Error getting processing status: ${error.message}`);
      throw error;
    }
  }

  /**
   * Retry failed processing
   * @param quoteUploadId - ID of the quote upload to retry
   * @returns Promise with processing result
   */
  async retryProcessing(quoteUploadId: string): Promise<ProcessFileResult> {
    try {
      // Remove existing failed processing record
      await this.processedQuoteModel.deleteOne({
        quote_upload_id: new Types.ObjectId(quoteUploadId),
        processing_status: "failed",
      });

      // Start new processing
      return await this.processQuoteFile(quoteUploadId);
    } catch (error) {
      this.logger.error(`Error retrying processing: ${error.message}`);
      throw error;
    }
  }

  /**
   * Check file accessibility for a quote upload
   * @param quoteUploadId - ID of the quote upload
   * @returns Promise with accessibility check result
   */
  async checkFileAccessibility(quoteUploadId: string): Promise<{
    accessible: boolean;
    contentLength?: number;
    contentType?: string;
    fileSizeKB?: number;
    error?: string;
  }> {
    try {
      this.logger.log(
        `Checking file accessibility for quote: ${quoteUploadId}`,
      );

      // Validate ObjectId
      if (!Types.ObjectId.isValid(quoteUploadId)) {
        throw new BadRequestException("Invalid quote upload ID format");
      }

      // Find the quote upload
      const quoteUpload = await this.quoteUploadModel.findById(
        new Types.ObjectId(quoteUploadId),
      );
      if (!quoteUpload) {
        throw new NotFoundException("Quote upload not found");
      }

      // Check file accessibility
      const accessibilityResult = await this.ocrService.checkFileAccessibility(
        quoteUpload.file_url,
      );

      const result = {
        accessible: accessibilityResult.accessible,
        contentLength: accessibilityResult.contentLength,
        contentType: accessibilityResult.contentType,
        fileSizeKB: accessibilityResult.contentLength
          ? Math.round(accessibilityResult.contentLength / 1024)
          : undefined,
        error: accessibilityResult.error,
      };

      this.logger.log(
        `File accessibility check completed: ${result.accessible ? "accessible" : "not accessible"}`,
      );
      return result;
    } catch (error) {
      this.logger.error(`Error checking file accessibility: ${error.message}`);
      throw error;
    }
  }

  /**
   * Cancel hold processing - removes the hold data from database
   */
  async cancelHoldProcessing(processedQuoteId: string): Promise<void> {
    try {
      this.logger.log(
        `Cancelling hold processing for quote: ${processedQuoteId}`,
      );

      // Validate ObjectId
      if (!Types.ObjectId.isValid(processedQuoteId)) {
        throw new BadRequestException("Invalid processed quote ID format");
      }

      // Find the processed quote
      const processedQuote =
        await this.processedQuoteModel.findById(processedQuoteId);

      if (!processedQuote) {
        throw new NotFoundException("Processed quote not found");
      }

      if (processedQuote.processing_status !== "hold") {
        throw new BadRequestException(
          "Quote is not on hold. Only quotes with 'hold' status can be cancelled.",
        );
      }

      // Get quote upload to restore usage count
      const quoteUpload = await this.quoteUploadModel.findById(
        processedQuote.quote_upload_id,
      );

      // Restore quote upload usage count
      if (quoteUpload) {
        await this.restoreQuoteUsageOnFailure(quoteUpload);
      }

      // Delete the processed quote record
      await this.processedQuoteModel.findByIdAndDelete(processedQuoteId);

      this.logger.log(
        `Successfully cancelled and removed hold data for quote: ${processedQuoteId}`,
      );
    } catch (error) {
      this.logger.error(`Error cancelling hold processing: ${error.message}`);
      throw error;
    }
  }

  /**
   * Continue processing from hold - skips transparency check and completes processing
   */
  async continueProcessingFromHold(processedQuoteId: string): Promise<void> {
    try {
      this.logger.log(
        `Continuing processing from hold for quote: ${processedQuoteId}`,
      );

      // Validate ObjectId
      if (!Types.ObjectId.isValid(processedQuoteId)) {
        throw new BadRequestException("Invalid processed quote ID format");
      }

      // Check if already processing to avoid duplicates
      const cacheKey = `continue_processing_${processedQuoteId}`;
      if (this.processingCache.has(cacheKey)) {
        this.logger.warn(
          `Processing already in progress for quote: ${processedQuoteId}`,
        );
        return; // Already processing, return silently
      }

      // Find the processed quote with hold status
      const processedQuote =
        await this.processedQuoteModel.findById(processedQuoteId);

      if (!processedQuote) {
        throw new NotFoundException("Processed quote not found");
      }

      if (processedQuote.processing_status !== "hold") {
        throw new BadRequestException(
          `Quote is not on hold. Current status: ${processedQuote.processing_status}. Only quotes with 'hold' status can be continued.`,
        );
      }

      // Update status to "processing" BEFORE starting async work
      await this.updateProcessingStatus(processedQuoteId, "processing", null);

      // Start async processing and cache the promise
      const processingPromise = this.continueProcessingAsync(processedQuoteId)
        .catch(async (error) => {
          const errorMessage = error?.message || String(error);
          this.logger.error(
            `Error in async continue processing: ${errorMessage}`,
          );

          // Revert status back to "hold" on error
          try {
            await this.updateProcessingStatus(
              processedQuoteId,
              "hold",
              `Processing failed: ${errorMessage}`,
            );
          } catch (updateError) {
            this.logger.error(
              `Failed to revert status to hold: ${updateError.message}`,
            );
          }

          throw error;
        })
        .finally(() => {
          // Remove from cache when done
          this.processingCache.delete(cacheKey);
        });

      this.processingCache.set(cacheKey, processingPromise);

      // Return immediately - processing continues in background
      this.logger.log(
        `Started async processing continuation for quote: ${processedQuoteId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error starting continue processing from hold: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Continue processing from hold asynchronously (background processing)
   */
  private async continueProcessingAsync(
    processedQuoteId: string,
  ): Promise<void> {
    const startTime = Date.now();

    try {
      this.logger.log(
        `Starting async continue processing for quote ${processedQuoteId}`,
      );

      // Find the processed quote again (status should be "processing" now)
      const processedQuote =
        await this.processedQuoteModel.findById(processedQuoteId);

      if (!processedQuote) {
        throw new NotFoundException("Processed quote not found");
      }

      // Get the quote upload
      const quoteUpload = await this.quoteUploadModel.findById(
        processedQuote.quote_upload_id,
      );

      if (!quoteUpload) {
        throw new NotFoundException("Quote upload not found");
      }

      // Determine which AI service to use
      const aiService = quoteUpload.ai_service || "gemini";
      const aiServiceInstance =
        aiService === "gemini" ? this.geminiService : null;

      if (!aiServiceInstance) {
        throw new BadRequestException("AI service not available");
      }

      // Reconstruct structured_data from saved data
      const structuredData: any = {
        vendor_info: processedQuote.vendor_info || {},
        customer_info: processedQuote.customer_info || {},
        line_items: processedQuote.line_items || [],
        labor_items: processedQuote.labor_items || [],
        fees_and_taxes_items: processedQuote.fees_and_taxes_items || [],
        quote_totals: processedQuote.quote_totals || {
          subtotal: 0,
          taxes_fees: 0,
          grand_total: 0,
        },
        transparency_issues: processedQuote.transparency_issues || {},
        terms_and_conditions: processedQuote.terms_and_conditions || {},
        notes_and_conditions: processedQuote.notes_and_conditions || {
          notes: [],
          conditional_conditions: [],
        },
        document_info: (processedQuote as any).document_info || null,
      };

      this.logger.log(
        `Continuing processing from hold - running analyzeQuote for quote ${processedQuoteId}`,
      );

      // Continue from after structureQuoteData - run analyzeQuote
      const analysis = await aiServiceInstance.analyzeQuote(
        structuredData,
        quoteUpload.zip_code,
        quoteUpload.service_type,
        quoteUpload.file_name,
      );

      this.logger.log(
        `Analysis completed for quote ${processedQuoteId}, saving with completed status`,
      );

      // Preserve expected_variance_percentage from hold status if it exists
      const existingTransparencyAnalysis =
        processedQuote.transparency_analysis as any;
      const newTransparencyAnalysis = (analysis.transparency_analysis ||
        {}) as any;
      const preservedTransparencyAnalysis = {
        ...newTransparencyAnalysis,
        // Preserve expected_variance_percentage from hold status
        expected_variance_percentage:
          existingTransparencyAnalysis?.expected_variance_percentage !==
            undefined &&
          existingTransparencyAnalysis?.expected_variance_percentage !== null
            ? existingTransparencyAnalysis.expected_variance_percentage
            : (newTransparencyAnalysis.expected_variance_percentage ?? 0),
      };

      // Prepare result with analysis data
      const result: any = {
        vendor_info: structuredData.vendor_info,
        customer_info: structuredData.customer_info,
        line_items: structuredData.line_items,
        labor_items: structuredData.labor_items,
        fees_and_taxes_items: structuredData.fees_and_taxes_items,
        quote_totals: structuredData.quote_totals,
        transparency_issues: structuredData.transparency_issues,
        terms_and_conditions: structuredData.terms_and_conditions,
        notes_and_conditions: structuredData.notes_and_conditions || {},
        document_info: structuredData.document_info || null,
        analysis_meta: analysis.analysis_meta || null,
        fairness_analysis: analysis.fairness_analysis || {},
        transparency_analysis: preservedTransparencyAnalysis,
        report_summary: analysis.report_summary || {},
        raw_extracted_text: processedQuote.raw_extracted_text || null,
        ocr_confidence_score: processedQuote.ocr_confidence_score || null,
        openai_model_used:
          aiService === "openai"
            ? this.configService.get<string>("OPENAI_MODEL") || "gpt-4o"
            : this.configService.get<string>("GEMINI_MODEL") ||
              "gemini-3.1-pro-preview",
        ai_service_used: aiService,
        report_location: analysis.report_location || null,
      };

      // Ensure grand total is always calculated (safety check)
      this.ensureGrandTotalCalculated(result);

      const processingDuration = Date.now() - startTime;

      // Update processing status to completed
      await this.updateProcessingStatus(processedQuoteId, "completed", null, {
        ...result,
        processing_duration_ms: processingDuration,
      });

      this.logger.log(
        `Successfully continued processing from hold and completed for quote: ${processedQuoteId}`,
      );
    } catch (error) {
      this.logger.error(`Error in async continue processing: ${error.message}`);
      throw error;
    }
  }

  /**
   * Restore quote upload usage when processing fails so limits aren't consumed
   */
  private async restoreQuoteUsageOnFailure(
    quoteUpload: QuoteUploadDocument,
  ): Promise<void> {
    try {
      if (!quoteUpload?.uploader_id || !quoteUpload?.uploader_role) {
        return;
      }

      await this.quoteUploadService.decrementQuoteUploadCount(
        quoteUpload.uploader_id.toString(),
        quoteUpload.uploader_role,
      );

      this.logger.log(
        `Restored upload usage for ${quoteUpload.uploader_role} ${quoteUpload.uploader_id.toString()} after failed processing of quote ${quoteUpload._id.toString()}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to restore upload usage for quote ${quoteUpload?._id?.toString()}: ${error.message}`,
      );
    }
  }

  /**
   * Calculate only expected_variance_percentage for hold state.
   * This is 20% of the transparencyIssuesScore.
   */
  private calculateExpectedVariancePercentage(
    transparencyIssues?: TransparencyIssues,
  ): number {
    if (!transparencyIssues) {
      return 0;
    }

    const transparencyIssuesScore =
      4 * (transparencyIssues.vague_descriptions?.length || 0) +
      5 * (transparencyIssues.missing_breakdowns?.length || 0) +
      4 * (transparencyIssues.unclear_pricing?.length || 0) +
      4 * (transparencyIssues.tax_issue?.length || 0) +
      3 * (transparencyIssues.missing_warranty_info?.length || 0) +
      3 * (transparencyIssues.warranty_duration_insufficient?.length || 0);

    // Calculate 20% of transparencyIssuesScore (variance adjustment)
    // This is the expected variance percentage for hold state
    const expectedVariancePercentage = Math.min(
      100,
      transparencyIssuesScore * 0.2,
    );

    return Math.round(expectedVariancePercentage * 10) / 10;
  }

  /**
   * Calculate transparency score using the original method (same as GeminiService.buildTransparencyScore)
   */
  private calculateTransparencyScore(
    transparencyIssues?: TransparencyIssues,
  ): number {
    if (!transparencyIssues) return 100;

    const transparencyIssuesScore =
      4 * (transparencyIssues.vague_descriptions?.length || 0) +
      5 * (transparencyIssues.missing_breakdowns?.length || 0) +
      4 * (transparencyIssues.unclear_pricing?.length || 0) +
      4 * (transparencyIssues.tax_issue?.length || 0) +
      3 * (transparencyIssues.missing_warranty_info?.length || 0) +
      3 * (transparencyIssues.warranty_duration_insufficient?.length || 0);

    return Math.max(40, 100 - transparencyIssuesScore);
  }

  /**
   * Ensure grand total is always calculated from base values (quantity * unit_price)
   * This acts as a safety net to guarantee grand_total is never missing or incorrect
   */
  private ensureGrandTotalCalculated(result: any): void {
    // Ensure quote_totals object exists
    if (!result.quote_totals) {
      result.quote_totals = {
        subtotal: 0,
        taxes_fees: 0,
        grand_total: 0,
        discount: 0,
      };
    }

    const quoteTotals = result.quote_totals;
    // Normalize discount to always be positive (AI may return -30 for $30 discount)
    if (
      quoteTotals.discount !== undefined &&
      quoteTotals.discount !== null &&
      Number(quoteTotals.discount) < 0
    ) {
      quoteTotals.discount = Math.abs(Number(quoteTotals.discount));
    }
    const currentGrandTotal = Number(quoteTotals.grand_total ?? 0);
    const currentSubtotal = Number(quoteTotals.subtotal ?? 0);

    // Store original extracted values before recalculation
    const extractedGrandTotal =
      Number.isFinite(currentGrandTotal) && currentGrandTotal > 0
        ? currentGrandTotal
        : 0;
    const extractedSubtotal =
      Number.isFinite(currentSubtotal) && currentSubtotal > 0
        ? currentSubtotal
        : 0;

    // If grand_total is missing, 0, or invalid, recalculate it
    if (!Number.isFinite(currentGrandTotal) || currentGrandTotal <= 0) {
      this.logger.log(
        `Grand total is missing or invalid (${currentGrandTotal}), recalculating from base values`,
      );

      // Prefer formula-based calculation: grand_total = subtotal + taxes_fees - discount
      // This is more reliable than recalculating from items
      const currentSubtotal = Number(quoteTotals.subtotal ?? 0);
      const taxesFees = Number(quoteTotals.taxes_fees ?? 0);
      const discount = Math.abs(Number(quoteTotals.discount ?? 0));

      let calculatedGrandTotal = 0;

      // If subtotal is available, use the formula (most reliable)
      if (currentSubtotal > 0) {
        calculatedGrandTotal = parseFloat(
          (currentSubtotal + taxesFees - discount).toFixed(2),
        );
        this.logger.log(
          `Using formula-based calculation: subtotal (${currentSubtotal}) + taxes_fees (${taxesFees}) - discount (${discount}) = ${calculatedGrandTotal}`,
        );
      } else {
        // Fallback: Recalculate from line_items if subtotal is not available
        // Recalculate from line_items
        // If unit_price exists → calculate quantity * unit_price
        // Otherwise → use total_price
        const lineItems = result.line_items || [];
        for (const item of lineItems) {
          const unitPrice = Number(item?.unit_price ?? 0);
          const quantity = Number(item?.quantity ?? 1);

          let calculatedTotalPrice = 0;
          if (!isNaN(unitPrice) && unitPrice > 0) {
            // Calculate from quantity * unit_price
            calculatedTotalPrice = unitPrice * quantity;
          } else {
            // Use total_price as fallback
            calculatedTotalPrice = Number(item?.total_price ?? 0);
          }

          if (
            Number.isFinite(calculatedTotalPrice) &&
            calculatedTotalPrice > 0
          ) {
            calculatedGrandTotal += calculatedTotalPrice;
          }
        }

        // Recalculate from labor_items
        // If hourly_rate exists → calculate hours * hourly_rate
        // Otherwise → use labor_total or total_price
        const laborItems = result.labor_items || [];
        for (const item of laborItems) {
          const hourlyRate = Number(item?.hourly_rate ?? 0);
          const laborHours = Number(item?.labor_hours ?? 1);

          let calculatedLaborTotal = 0;
          if (!isNaN(hourlyRate) && hourlyRate > 0) {
            // Calculate from hours * hourly_rate
            calculatedLaborTotal = hourlyRate * laborHours;
          } else {
            // Use labor_total or total_price as fallback
            calculatedLaborTotal = Number(
              item?.labor_total ?? item?.total_price ?? 0,
            );
          }

          if (
            Number.isFinite(calculatedLaborTotal) &&
            calculatedLaborTotal > 0
          ) {
            calculatedGrandTotal += calculatedLaborTotal;
          }
        }

        // Add fees_and_taxes_items
        const feesAndTaxesItems = result.fees_and_taxes_items || [];
        for (const item of feesAndTaxesItems) {
          const amount = Number(item?.amount ?? 0);
          if (Number.isFinite(amount) && amount > 0) {
            calculatedGrandTotal += amount;
          }
        }

        // Subtract discount if present
        if (discount > 0) {
          calculatedGrandTotal -= discount;
        }

        calculatedGrandTotal = parseFloat(
          Math.max(0, calculatedGrandTotal).toFixed(2),
        );
      }

      // If calculated grand total is 0, use extracted grand total if available
      if (calculatedGrandTotal === 0 && extractedGrandTotal > 0) {
        calculatedGrandTotal = extractedGrandTotal;
        this.logger.log(
          `Calculated grand total is 0, using extracted grand total: ${extractedGrandTotal}`,
        );
      }

      // Set the recalculated grand total
      quoteTotals.grand_total = parseFloat(
        Math.max(0, calculatedGrandTotal).toFixed(2),
      );

      // Also check subtotal - if calculated subtotal is 0, use extracted subtotal if available
      const calculatedSubtotal = Number(quoteTotals.subtotal ?? 0);
      if (calculatedSubtotal === 0 && extractedSubtotal > 0) {
        quoteTotals.subtotal = parseFloat(extractedSubtotal.toFixed(2));
        this.logger.log(
          `Calculated subtotal is 0, using extracted subtotal: ${extractedSubtotal}`,
        );
      }

      this.logger.log(
        `Grand total recalculated to: ${quoteTotals.grand_total}`,
      );
    } else {
      // Even if grand_total exists, verify it's reasonable by comparing with formula-based calculation
      // This helps catch cases where extracted grand_total might be wrong
      // Use formula: grand_total = subtotal + taxes_fees - discount
      const currentSubtotal = Number(quoteTotals.subtotal ?? 0);
      const taxesFees = Number(quoteTotals.taxes_fees ?? 0);
      const discount = Math.abs(Number(quoteTotals.discount ?? 0));

      let quickCheckGrandTotal = 0;

      // Prefer formula-based calculation if subtotal is available
      if (currentSubtotal > 0) {
        quickCheckGrandTotal = parseFloat(
          (currentSubtotal + taxesFees - discount).toFixed(2),
        );
      } else {
        // Fallback to item-by-item calculation if subtotal is not available
        let quickCheckTotal = 0;

        const lineItems = result.line_items || [];
        for (const item of lineItems) {
          const unitPrice = Number(item?.unit_price ?? 0);
          const quantity = Number(item?.quantity ?? 1);
          const calculatedTotalPrice = unitPrice * quantity;
          if (
            Number.isFinite(calculatedTotalPrice) &&
            calculatedTotalPrice > 0
          ) {
            quickCheckTotal += calculatedTotalPrice;
          }
        }

        const laborItems = result.labor_items || [];
        for (const item of laborItems) {
          const hourlyRate = Number(item?.hourly_rate ?? 0);
          const laborHours = Number(item?.labor_hours ?? 1);
          const calculatedLaborTotal = hourlyRate * laborHours;
          if (
            Number.isFinite(calculatedLaborTotal) &&
            calculatedLaborTotal > 0
          ) {
            quickCheckTotal += calculatedLaborTotal;
          }
        }

        const feesAndTaxesItems = result.fees_and_taxes_items || [];
        for (const item of feesAndTaxesItems) {
          const amount = Number(item?.amount ?? 0);
          if (Number.isFinite(amount) && amount > 0) {
            quickCheckTotal += amount;
          }
        }

        if (discount > 0) {
          quickCheckTotal -= discount;
        }

        quickCheckGrandTotal = parseFloat(
          Math.max(0, quickCheckTotal).toFixed(2),
        );
      }

      // If there's a significant difference (>1%), use the calculated value
      const difference = Math.abs(currentGrandTotal - quickCheckGrandTotal);
      const differencePercent =
        quickCheckGrandTotal > 0
          ? (difference / quickCheckGrandTotal) * 100
          : 0;

      if (differencePercent > 1 && quickCheckGrandTotal > 0) {
        this.logger.warn(
          `Grand total mismatch detected: extracted=${currentGrandTotal}, calculated=${quickCheckGrandTotal}, difference=${differencePercent.toFixed(2)}%. Using calculated value.`,
        );
        quoteTotals.grand_total = quickCheckGrandTotal;
        quoteTotals.calculated_grand_total = quickCheckGrandTotal;
        quoteTotals.vendor_grand_total = currentGrandTotal;
        quoteTotals.grand_total_mismatch_amount = parseFloat(
          difference.toFixed(2),
        );
        quoteTotals.has_grand_total_mismatch = true;
      }
    }
  }
}
