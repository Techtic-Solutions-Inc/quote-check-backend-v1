import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  ProcessedQuote,
  ProcessedQuoteDocument,
} from "../../../database/schemas/processed-quote.schema";
import {
  QuoteUpload,
  QuoteUploadDocument,
} from "../../../database/schemas/quote-upload.schema";
import { User, UserDocument } from "../../../database/schemas/user.schema";
import {
  FailedQuotesCountResponseDto,
  FailedQuotesListResponseDto,
  FailedQuoteDetailsDto,
  FailedQuoteUserDetailsDto,
  FailedQuoteUploadDetailsDto,
  FailedQuotesQueryDto,
  MarkQuoteAsReadResponseDto,
} from "../dto/failed-quotes.dto";

@Injectable()
export class FailedQuotesService {
  private readonly logger = new Logger(FailedQuotesService.name);

  constructor(
    @InjectModel(ProcessedQuote.name)
    private processedQuoteModel: Model<ProcessedQuoteDocument>,
    @InjectModel(QuoteUpload.name)
    private quoteUploadModel: Model<QuoteUploadDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>
  ) {}

  /**
   * Get count of unread failed processed quotes
   * @returns Promise<FailedQuotesCountResponseDto>
   */
  async getUnreadFailedQuotesCount(): Promise<FailedQuotesCountResponseDto> {
    try {
      const unreadCount = await this.processedQuoteModel.countDocuments({
        processing_status: "failed",
        admin_read: { $ne: true }, // Not read by admin (false or doesn't exist)
      });

      this.logger.log(`Unread failed quotes count: ${unreadCount}`);

      return {
        unread_count: unreadCount,
      };
    } catch (error) {
      this.logger.error(
        `Error getting unread failed quotes count: ${error.message}`
      );
      throw error;
    }
  }

  /**
   * Get all failed processed quotes with user and quote details
   * Supports pagination and search by user fields
   * @param query - Query parameters for pagination and search
   * @returns Promise<FailedQuotesListResponseDto>
   */
  async getFailedQuotesWithDetails(
    query: FailedQuotesQueryDto
  ): Promise<FailedQuotesListResponseDto> {
    try {
      const page = query.page || 1;
      const limit = query.limit || 10;
      const skip = (page - 1) * limit;

      // Build user search filter if search param provided
      let userIdsFilter: Types.ObjectId[] | null = null;
      
      if (query.search) {
        // Search across first_name, last_name, and email with OR condition
        const searchRegex = { $regex: query.search, $options: "i" };
        const userSearchQuery = {
          $or: [
            { first_name: searchRegex },
            { last_name: searchRegex },
            { email: searchRegex },
          ],
        };

        // Find matching users
        const matchingUsers = await this.userModel
          .find(userSearchQuery)
          .select("_id")
          .lean();

        userIdsFilter = matchingUsers.map((u: any) => u._id as Types.ObjectId);

        this.logger.log(
          `Found ${userIdsFilter.length} users matching search term: "${query.search}"`
        );
      }

      // Build processed quotes filter
      const processedQuotesFilter: any = {
        processing_status: "failed",
      };

      // Add user filter if search was performed
      if (userIdsFilter !== null) {
        if (userIdsFilter.length === 0) {
          // No users matched, return empty result
          return {
            total_count: 0,
            current_page: page,
            per_page: limit,
            total_pages: 0,
            failed_quotes: [],
          };
        }
        processedQuotesFilter.uploader_id = { $in: userIdsFilter };
      }

      // Get total count for pagination
      const totalCount = await this.processedQuoteModel.countDocuments(
        processedQuotesFilter
      );

      // Get paginated failed quotes
      const failedQuotes = await this.processedQuoteModel
        .find(processedQuotesFilter)
        .sort({ created_at: -1 }) // Most recent first
        .skip(skip)
        .limit(limit)
        .lean();

      this.logger.log(
        `Found ${failedQuotes.length} failed quotes on page ${page}`
      );

      // Build detailed response
      const detailedQuotes: FailedQuoteDetailsDto[] = await Promise.all(
        failedQuotes.map(async (failedQuote) => {
          // Fetch quote upload details
          const quoteUpload = await this.quoteUploadModel
            .findById(failedQuote.quote_upload_id)
            .lean();

          // Fetch user details if uploader_id exists
          let userDetails: FailedQuoteUserDetailsDto | null = null;
          if (failedQuote.uploader_id) {
            const user = await this.userModel
              .findById(failedQuote.uploader_id)
              .select(
                "email first_name last_name phone_number role created_at"
              )
              .lean();

            if (user) {
              userDetails = {
                user_id: user._id.toString(),
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                phone_number: user.phone_number,
                role: user.role,
                created_at: user.created_at,
              };
            }
          }

          // If user not found or guest upload, create placeholder
          if (!userDetails) {
            userDetails = {
              user_id: failedQuote.uploader_id
                ? failedQuote.uploader_id.toString()
                : "N/A",
              email: "Guest User",
              first_name: "Guest",
              last_name: "User",
              role: failedQuote.uploader_role,
              created_at: failedQuote.created_at,
            };
          }

          // Build quote details
          const quoteDetails: FailedQuoteUploadDetailsDto = quoteUpload
            ? {
                quote_upload_id: quoteUpload._id.toString(),
                file_name: quoteUpload.file_name,
                file_url: quoteUpload.file_url,
                file_size: quoteUpload.file_size,
                mime_type: quoteUpload.mime_type,
                contractor_name: quoteUpload.contractor_name,
                service_type: quoteUpload.service_type,
                location: quoteUpload.location,
                zip_code: quoteUpload.zip_code,
                uploaded_at: quoteUpload.created_at,
              }
            : {
                quote_upload_id: failedQuote.quote_upload_id.toString(),
                file_name: "Unknown",
                file_url: "N/A",
                file_size: 0,
                mime_type: "N/A",
                uploaded_at: failedQuote.created_at,
              };

          return {
            processed_quote_id: failedQuote._id.toString(),
            error_message: failedQuote.processing_error || "Unknown error",
            processing_status: failedQuote.processing_status,
            failed_at: failedQuote.created_at,
            admin_read: failedQuote.admin_read || false,
            user_details: userDetails,
            quote_details: quoteDetails,
            openai_model_used: failedQuote.openai_model_used,
            ocr_confidence_score: failedQuote.ocr_confidence_score,
            processing_duration_ms: failedQuote.processing_duration_ms,
          };
        })
      );

      const totalPages = Math.ceil(totalCount / limit);

      return {
        total_count: totalCount,
        current_page: page,
        per_page: limit,
        total_pages: totalPages,
        failed_quotes: detailedQuotes,
      };
    } catch (error) {
      this.logger.error(
        `Error getting failed quotes with details: ${error.message}`
      );
      throw error;
    }
  }

  /**
   * Mark a specific processed quote as read by admin
   * @param processedQuoteId - ID of the processed quote to mark as read
   * @returns Promise<MarkQuoteAsReadResponseDto>
   */
  async markQuoteAsReadByAdmin(
    processedQuoteId: string
  ): Promise<MarkQuoteAsReadResponseDto> {
    try {
      // Validate ObjectId
      if (!Types.ObjectId.isValid(processedQuoteId)) {
        throw new NotFoundException(
          `Invalid processed quote ID: ${processedQuoteId}`
        );
      }

      // Find and update the processed quote
      const updatedQuote = await this.processedQuoteModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(processedQuoteId),
          processing_status: "failed",
        },
        {
          $set: { admin_read: true },
        },
        { new: true }
      );

      if (!updatedQuote) {
        throw new NotFoundException(
          `Failed processed quote with ID ${processedQuoteId} not found`
        );
      }

      this.logger.log(
        `Marked processed quote ${processedQuoteId} as read by admin`
      );

      return {
        processed_quote_id: processedQuoteId,
        message: "Quote marked as read by admin successfully",
      };
    } catch (error) {
      this.logger.error(
        `Error marking quote as read: ${error.message}`
      );
      throw error;
    }
  }
}

