import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  QuoteUpload,
  QuoteUploadDocument,
} from "../../database/schemas/quote-upload.schema";
import {
  ProcessedQuote,
  ProcessedQuoteDocument,
} from "../../database/schemas/processed-quote.schema";
import {
  InviteBid,
  InviteBidDocument,
  InviteBidStatus,
} from "../../database/schemas/invite-bid.schema";
import {
  VendorInviteTracking,
  VendorInviteTrackingDocument,
} from "../../database/schemas/vendor-invite-tracking.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionDocument,
} from "../../database/schemas/vendor-bid-submission.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { JWTUserPayload } from "../../common/types/jwt.types";
import { RoleEnum } from "../../common/constants/roles.constant";
import { QuoteUploadService } from "../../common/services/quote-upload.service";
import { PlanLimitService } from "../../common/services/plan-limit.service";
import { UploadService } from "../upload/upload.service";
import {
  QuoteUploadDto,
  QuoteUploadResponseDto,
  QuoteUploadListResponseDto,
  QuoteUploadDetailResponseDto,
  QuoteUploadDeleteResponseDto,
  QuoteUploadsQueryDto,
  AdminQuoteQueryDto,
  AdminQuoteListResponseDto,
} from "./dto/quote-upload.dto";

@Injectable()
export class QuoteService {
  private readonly logger = new Logger(QuoteService.name);

  private toSafeRegex(value?: string): RegExp | undefined {
    const input = value?.trim();
    if (!input) return undefined;
    const escaped = input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(escaped, "i");
  }

  constructor(
    @InjectModel(QuoteUpload.name)
    private quoteUploadModel: Model<QuoteUploadDocument>,
    @InjectModel(ProcessedQuote.name)
    private processedQuoteModel: Model<ProcessedQuoteDocument>,
    @InjectModel(InviteBid.name)
    private inviteBidModel: Model<InviteBidDocument>,
    @InjectModel(VendorInviteTracking.name)
    private vendorInviteTrackingModel: Model<VendorInviteTrackingDocument>,
    @InjectModel(VendorBidSubmission.name)
    private vendorBidSubmissionModel: Model<VendorBidSubmissionDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    private quoteUploadService: QuoteUploadService,
    private planLimitService: PlanLimitService,
    private uploadService: UploadService,
  ) {}

  private async assertNoVendorSubmittedBids(
    quoteUploadId: Types.ObjectId | string,
  ): Promise<void> {
    const quoteUploadObjectId =
      quoteUploadId instanceof Types.ObjectId
        ? quoteUploadId
        : new Types.ObjectId(String(quoteUploadId));
    const inviteBids = await this.inviteBidModel
      .find({ quote_upload_id: quoteUploadObjectId })
      .select("_id")
      .lean();

    if (inviteBids.length === 0) {
      return;
    }

    const inviteBidIds = inviteBids.map((inviteBid) => inviteBid._id);
    const submittedBid = await this.vendorBidSubmissionModel
      .findOne({ invite_bid_id: { $in: inviteBidIds } })
      .select("_id")
      .lean();

    if (submittedBid) {
      throw new BadRequestException(
        "Cannot delete this quote because one or more vendors have submitted bids.",
      );
    }
  }

  /**
   * Read-only summary of the "invite vendors to bid" state for a quote upload.
   * Used by the admin quote detail view. The count is derived from the actual
   * vendor_invite_tracking rows (deduped per vendor, excluding vendors who
   * declined) rather than the invite_bids.total_vendors_invited counter, which
   * re-invites can inflate.
   */
  private async getInviteBidSummaryForQuoteUpload(
    quoteUploadId: Types.ObjectId,
  ): Promise<{ is_invited: boolean; total_vendors_invited: number }> {
    const inviteBids: any[] = await this.inviteBidModel
      .find({ quote_upload_id: quoteUploadId })
      .select("_id status")
      .lean();

    if (inviteBids.length === 0) {
      return { is_invited: false, total_vendors_invited: 0 };
    }

    // Prefer live (non-cancelled) invite bids; fall back to cancelled ones so the
    // admin can still see that the customer invited vendors and later cancelled.
    const liveInviteBids = inviteBids.filter(
      (inviteBid) => inviteBid.status !== InviteBidStatus.CANCELLED,
    );
    const relevantInviteBids =
      liveInviteBids.length > 0 ? liveInviteBids : inviteBids;

    const trackingEntries: any[] = await this.vendorInviteTrackingModel
      .find({
        invite_bid_id: { $in: relevantInviteBids.map((ib) => ib._id) },
        cancelled_by_vendor: { $ne: true },
      })
      .select("vendor_id")
      .lean();

    const invitedVendorIds = new Set<string>();
    for (const entry of trackingEntries) {
      const vendorId = entry.vendor_id?.toString();
      if (vendorId) invitedVendorIds.add(vendorId);
    }

    return {
      is_invited: true,
      total_vendors_invited: invitedVendorIds.size,
    };
  }

  private async cleanupInviteBidsForQuoteUpload(
    quoteUploadId: Types.ObjectId | string,
  ): Promise<void> {
    const quoteUploadObjectId =
      quoteUploadId instanceof Types.ObjectId
        ? quoteUploadId
        : new Types.ObjectId(String(quoteUploadId));
    const inviteBids = await this.inviteBidModel
      .find({ quote_upload_id: quoteUploadObjectId })
      .select("_id")
      .lean();

    if (inviteBids.length === 0) {
      return;
    }

    const inviteBidIds = inviteBids.map((inviteBid) => inviteBid._id);

    await this.vendorInviteTrackingModel.deleteMany({
      invite_bid_id: { $in: inviteBidIds },
    });

    await this.inviteBidModel.deleteMany({
      _id: { $in: inviteBidIds },
    });

    this.logger.log(
      `Cleaned up ${inviteBidIds.length} invite bid(s) for quote upload ${quoteUploadObjectId.toString()}`,
    );
  }

  async saveQuoteUpload(
    quoteUploadData: QuoteUploadDto,
    user: JWTUserPayload,
  ): Promise<QuoteUploadResponseDto> {
    try {
      // Get current quote upload count
      const currentCount = await this.quoteUploadService.getQuoteUploadCount(
        user._id,
        user.role as RoleEnum,
      );

      // Check plan limits using the common service
      await this.planLimitService.enforcePlanLimit(
        user._id,
        user.role as RoleEnum,
        currentCount,
        "quote upload",
      );

      // Get plan details for response
      const planDetails = await this.planLimitService.getUserPlanDetails(
        user._id,
        user.role as RoleEnum,
      );

      const {
        limit: planLimit,
        plan_name,
        admin_quote_upload_limit,
      } = planDetails;

      // Use admin limit if set for validation, otherwise use plan limit
      const effectiveLimit =
        user.role === RoleEnum.USER &&
        admin_quote_upload_limit !== undefined &&
        admin_quote_upload_limit !== null
          ? admin_quote_upload_limit
          : planLimit;

      const filePath = this.uploadService.normalizeQuoteDocumentFilePath(
        quoteUploadData.file_url,
        quoteUploadData.file_path,
      );

      this.uploadService.validateQuoteDocumentStorageRefs(
        quoteUploadData.file_url,
        filePath,
      );

      const resolvedFileUrl = this.uploadService.resolveQuoteDocumentPublicUrl(
        quoteUploadData.file_url,
        filePath,
      );

      // Create quote upload document
      const quoteUpload = new this.quoteUploadModel({
        uploader_id: new Types.ObjectId(user._id),
        uploader_role: user.role as RoleEnum,
        file_name: quoteUploadData.file_name,
        file_url: resolvedFileUrl,
        file_size: quoteUploadData.file_size,
        mime_type: quoteUploadData.mime_type,
        file_path: filePath,
        contractor_name: quoteUploadData.contractor_name,
        service_type: quoteUploadData.project_type, // Map project_type to service_type
        location: quoteUploadData.location,
        zip_code: quoteUploadData.zip_code,
        ai_service: quoteUploadData.ai_service || "gemini", // Default to gemini if not specified
      });

      const savedUpload = await quoteUpload.save();

      // Increment user's quote upload count after successful save
      const newCount = await this.quoteUploadService.incrementQuoteUploadCount(
        user._id,
        user.role as RoleEnum,
      );

      this.logger.log(
        `Quote upload saved successfully for user: ${user._id}, Upload ID: ${savedUpload._id}, Count: ${newCount}/${effectiveLimit}`,
      );

      return {
        success: true,
        upload_id: savedUpload._id.toString(),
        file_url: savedUpload.file_url,
        analysis_status: "pending",
        message: "Quote upload details saved successfully",
        estimated_processing_time: 300, // 5 minutes
        current_upload_count: newCount,
        remaining_uploads: Math.max(0, effectiveLimit - newCount),
        plan_name,
        plan_limit: planLimit, // Always return plan limit
        admin_quote_upload_limit: admin_quote_upload_limit, // Add admin limit as separate field
      };
    } catch (error) {
      // Re-throw known exceptions
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error("Error saving quote upload:", error);
      throw new BadRequestException("Failed to save quote upload details");
    }
  }

  async getUserQuoteUploads(
    user: JWTUserPayload,
    query: QuoteUploadsQueryDto,
  ): Promise<QuoteUploadListResponseDto> {
    try {
      const contractorNameRegex = this.toSafeRegex(query.contractor_name);
      const locationRegex = this.toSafeRegex(query.location);
      const vendorNameRegex = this.toSafeRegex(query.vendor_name);
      const searchRegex = this.toSafeRegex(query.search);
      const serviceTypeRegex = this.toSafeRegex(query.service_type);

      // Build base filter for quotes
      const quoteFilter: any = {
        deleted_at: { $exists: false },
      };

      // Handle user access control
      if (user.role === RoleEnum.ADMIN || user.role === RoleEnum.SUB_ADMIN) {
        if (query.user_id) {
          quoteFilter.uploader_id = new Types.ObjectId(query.user_id);
        }
        // If no user_id provided, admin/subadmin can see all quotes
      } else {
        // Regular users can only see their own quotes
        quoteFilter.uploader_id = new Types.ObjectId(user._id);
        quoteFilter.uploader_role = user.role;
      }

      // Apply basic filters to quote_uploads
      if (contractorNameRegex) {
        quoteFilter.contractor_name = contractorNameRegex;
      }

      if (locationRegex) {
        quoteFilter.location = locationRegex;
      }

      if (query.zip_code) {
        quoteFilter.zip_code = query.zip_code;
      }

      if (query.mime_type) {
        quoteFilter.mime_type = query.mime_type;
      }

      // Apply date range filters
      if (query.date_from || query.date_to) {
        quoteFilter.created_at = {};
        if (query.date_from) {
          quoteFilter.created_at.$gte = new Date(query.date_from);
        }
        if (query.date_to) {
          quoteFilter.created_at.$lte = new Date(query.date_to);
        }
      }

      // Apply period filters
      if (query.period) {
        const currentDate = new Date();

        switch (query.period) {
          case "current_cycle":
          case "this_month":
            const startOfMonth = new Date(
              currentDate.getFullYear(),
              currentDate.getMonth(),
              1,
            );
            quoteFilter.created_at = { $gte: startOfMonth };
            break;

          case "this_year":
            const startOfYear = new Date(currentDate.getFullYear(), 0, 1);
            quoteFilter.created_at = { $gte: startOfYear };
            break;

          case "lifetime":
            break;
        }
      }

      // Set up pagination
      const page = query.page || 1;
      const limit = query.limit || 10;
      const skip = (page - 1) * limit;

      // Set up sorting
      const sortField = query.sort_by || "created_at";
      const sortOrder = query.sort_order === "asc" ? 1 : -1;
      const sort: any = {};
      sort[sortField] = sortOrder;

      // Build aggregation pipeline for counting
      const countPipeline = [
        // Match quotes
        { $match: quoteFilter },

        // Lookup processed quote data
        {
          $lookup: {
            from: "processed_quotes",
            localField: "_id",
            foreignField: "quote_upload_id",
            as: "processed_quote",
          },
        },

        // Convert processed_quote array to single object or null
        {
          $addFields: {
            processed_quote: { $arrayElemAt: ["$processed_quote", 0] },
          },
        },

        // Exclude quotes with "hold" status from listing
        {
          $match: {
            $or: [
              { "processed_quote.processing_status": { $ne: "hold" } },
              { processed_quote: null },
              { "processed_quote.processing_status": { $exists: false } },
            ],
          },
        },

        // For regular users, exclude pending quotes (no processed_quote yet)
        ...(user.role !== RoleEnum.ADMIN && user.role !== RoleEnum.SUB_ADMIN
          ? [{ $match: { processed_quote: { $ne: null } } }]
          : []),

        // Apply vendor_name filter if provided (matches processed_quote.vendor_info.name)
        ...(vendorNameRegex
          ? [
              {
                $match: {
                  "processed_quote.vendor_info.name": vendorNameRegex,
                },
              },
            ]
          : []),

        // Apply fairness score range filter if provided
        ...(query.min_fairness_score !== undefined ||
        query.max_fairness_score !== undefined
          ? [
              {
                $match: {
                  ...(query.min_fairness_score !== undefined ||
                  query.max_fairness_score !== undefined
                    ? {
                        "processed_quote.fairness_analysis.fairness_score": {
                          ...(query.min_fairness_score !== undefined
                            ? { $gte: query.min_fairness_score }
                            : {}),
                          ...(query.max_fairness_score !== undefined
                            ? { $lte: query.max_fairness_score }
                            : {}),
                        },
                      }
                    : {}),
                },
              },
            ]
          : []),

        // Apply search filter if provided
        ...(searchRegex
          ? [
              {
                $match: {
                  $or: [
                    { file_name: searchRegex },
                    { contractor_name: searchRegex },
                    { location: searchRegex },
                    { service_type: searchRegex },
                    {
                      "processed_quote.vendor_info.name": searchRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply service_type filter if provided (filter by either quote.service_type OR processed_quote.vendor_info.service_category)
        ...(serviceTypeRegex
          ? [
              {
                $match: {
                  $or: [
                    { service_type: serviceTypeRegex },
                    {
                      "processed_quote.vendor_info.service_category":
                        serviceTypeRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply processing_status filter if provided
        ...(query.processing_status
          ? [
              {
                $match: {
                  "processed_quote.processing_status": query.processing_status,
                },
              },
            ]
          : []),

        // Count the results
        { $count: "total" },
      ];

      // Get total count for pagination
      const countResult = await this.quoteUploadModel.aggregate(countPipeline);
      const total = countResult.length > 0 ? countResult[0].total : 0;

      // Build aggregation pipeline for data
      const pipeline = [
        // Match quotes
        { $match: quoteFilter },

        // Lookup processed quote data
        {
          $lookup: {
            from: "processed_quotes",
            localField: "_id",
            foreignField: "quote_upload_id",
            as: "processed_quote",
          },
        },

        // Convert processed_quote array to single object or null
        {
          $addFields: {
            processed_quote: { $arrayElemAt: ["$processed_quote", 0] },
          },
        },

        // Exclude quotes with "hold" status from listing
        {
          $match: {
            $or: [
              { "processed_quote.processing_status": { $ne: "hold" } },
              { processed_quote: null },
              { "processed_quote.processing_status": { $exists: false } },
            ],
          },
        },

        // For regular users, exclude pending quotes (no processed_quote yet)
        ...(user.role !== RoleEnum.ADMIN && user.role !== RoleEnum.SUB_ADMIN
          ? [{ $match: { processed_quote: { $ne: null } } }]
          : []),

        // Apply vendor_name filter if provided (matches processed_quote.vendor_info.name)
        ...(vendorNameRegex
          ? [
              {
                $match: {
                  "processed_quote.vendor_info.name": vendorNameRegex,
                },
              },
            ]
          : []),

        // Apply fairness score range filter if provided
        ...(query.min_fairness_score !== undefined ||
        query.max_fairness_score !== undefined
          ? [
              {
                $match: {
                  ...(query.min_fairness_score !== undefined ||
                  query.max_fairness_score !== undefined
                    ? {
                        "processed_quote.fairness_analysis.fairness_score": {
                          ...(query.min_fairness_score !== undefined
                            ? { $gte: query.min_fairness_score }
                            : {}),
                          ...(query.max_fairness_score !== undefined
                            ? { $lte: query.max_fairness_score }
                            : {}),
                        },
                      }
                    : {}),
                },
              },
            ]
          : []),

        // Apply search filter if provided
        ...(searchRegex
          ? [
              {
                $match: {
                  $or: [
                    { file_name: searchRegex },
                    { contractor_name: searchRegex },
                    { location: searchRegex },
                    { service_type: searchRegex },
                    {
                      "processed_quote.vendor_info.name": searchRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply service_type filter if provided (filter by either quote.service_type OR processed_quote.vendor_info.service_category)
        ...(serviceTypeRegex
          ? [
              {
                $match: {
                  $or: [
                    { service_type: serviceTypeRegex },
                    {
                      "processed_quote.vendor_info.service_category":
                        serviceTypeRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply processing_status filter if provided
        ...(query.processing_status
          ? [
              {
                $match: {
                  "processed_quote.processing_status": query.processing_status,
                },
              },
            ]
          : []),

        // Lookup invite bids for this quote upload
        {
          $lookup: {
            from: "invite_bids",
            let: { quote_upload_id: "$_id" },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ["$quote_upload_id", "$$quote_upload_id"] },
                },
              },
              { $project: { _id: 1 } },
            ],
            as: "invite_bids",
          },
        },

        // Lookup vendor bid submissions for those invite bids
        {
          $lookup: {
            from: "vendor_bid_submissions",
            let: { invite_bid_ids: "$invite_bids._id" },
            pipeline: [
              {
                $match: {
                  $expr: { $in: ["$invite_bid_id", "$$invite_bid_ids"] },
                },
              },
              { $project: { _id: 1 } },
            ],
            as: "vendor_bids",
          },
        },

        // Add bid received count fields
        {
          $addFields: {
            bids_received_count: { $size: "$vendor_bids" },
            has_bids_received: { $gt: [{ $size: "$vendor_bids" }, 0] },
          },
        },

        // Project only needed fields
        {
          $project: {
            _id: 1,
            uploader_id: 1,
            uploader_role: 1,
            file_name: 1,
            file_url: 1,
            file_size: 1,
            mime_type: 1,
            file_path: 1,
            contractor_name: 1,
            service_type: 1,
            location: 1,
            zip_code: 1,
            created_at: 1,
            updated_at: 1,
            processed_quote: 1,
            bids_received_count: 1,
            has_bids_received: 1,
          },
        },

        // Sort
        { $sort: sort },

        // Pagination
        { $skip: skip },
        { $limit: limit },
      ];

      // Execute aggregation
      const uploads = await this.quoteUploadModel.aggregate(pipeline);

      // Calculate pagination metadata
      const total_pages = Math.ceil(total / limit);
      const has_next = page < total_pages;
      const has_prev = page > 1;

      // Determine which user's counts to calculate
      const targetUserId = query.user_id
        ? new Types.ObjectId(query.user_id)
        : new Types.ObjectId(user._id);

      // Get upload counts for the target user
      const lifetime_uploads = await this.quoteUploadModel.countDocuments({
        uploader_id: targetUserId,
        deleted_at: { $exists: false },
      });

      // Get current cycle uploads (uploads from the beginning of current month)
      const currentDate = new Date();
      const startOfMonth = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        1,
      );

      const current_cycle_uploads = await this.quoteUploadModel.countDocuments({
        uploader_id: targetUserId,
        deleted_at: { $exists: false },
        created_at: { $gte: startOfMonth },
      });

      // Compute average fairness score across processed quotes for the target user
      const avgFairnessAgg = await this.processedQuoteModel.aggregate([
        {
          $match: {
            uploader_id: targetUserId,
            "fairness_analysis.fairness_score": { $gte: 0 },
          },
        },
        {
          $group: {
            _id: null,
            avg: { $avg: "$fairness_analysis.fairness_score" },
            count: { $sum: 1 },
          },
        },
      ]);

      const average_fairness_score =
        avgFairnessAgg.length > 0 && typeof avgFairnessAgg[0].avg === "number"
          ? Math.round(avgFairnessAgg[0].avg * 10) / 10
          : null;

      return {
        uploads,
        total,
        page,
        limit,
        total_pages,
        has_next,
        has_prev,
        lifetime_uploads,
        current_cycle_uploads,
        average_fairness_score,
        message: "Quote uploads retrieved successfully",
      };
    } catch (error) {
      this.logger.error("Error retrieving user quote uploads:", error);
      throw new BadRequestException("Failed to retrieve quote uploads");
    }
  }

  async getQuoteUploadById(
    uploadId: string,
    user: JWTUserPayload,
  ): Promise<QuoteUploadDetailResponseDto> {
    try {
      // Build query filter based on user role
      const queryFilter: any = {
        _id: new Types.ObjectId(uploadId),
      };

      // For admin and subadmin, don't apply uploader filters. Admins can also
      // open quotes the customer deleted (listed in the admin archive).
      if (user.role !== RoleEnum.ADMIN && user.role !== RoleEnum.SUB_ADMIN) {
        queryFilter.uploader_id = new Types.ObjectId(user._id);
        queryFilter.uploader_role = user.role;
        queryFilter.deleted_at = { $exists: false };
      }

      const upload = await this.quoteUploadModel
        .findOne(queryFilter)
        .select("-__v")
        .lean();

      if (!upload) {
        throw new NotFoundException("Quote upload not found");
      }

      // Get processed quote data
      const processedQuote = await this.processedQuoteModel
        .findOne({
          quote_upload_id: new Types.ObjectId(upload._id.toString()),
        })
        .select("-__v")
        .lean();

      const uploadWithProcessedData: any = {
        ...upload,
        processed_quote: processedQuote || null,
      };

      // Admin-only: attach invite-bid status so the admin can see whether the
      // customer invited vendors. Customer/vendor responses stay unchanged, and a
      // failure here must never break the quote detail response.
      if (user.role === RoleEnum.ADMIN || user.role === RoleEnum.SUB_ADMIN) {
        try {
          uploadWithProcessedData.invite_bid_summary =
            await this.getInviteBidSummaryForQuoteUpload(
              new Types.ObjectId(upload._id.toString()),
            );
        } catch (summaryError) {
          this.logger.error(
            `Failed to build invite bid summary for quote upload ${uploadId}:`,
            summaryError,
          );
          uploadWithProcessedData.invite_bid_summary = null;
        }
      }

      return {
        upload: uploadWithProcessedData,
        message: "Quote upload details retrieved successfully",
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      console.error("Error retrieving quote upload:", error);
      throw new BadRequestException("Failed to retrieve quote upload details");
    }
  }

  async cancelQuoteUpload(
    uploadId: string,
    user: JWTUserPayload,
  ): Promise<any> {
    try {
      // Find the quote upload
      const upload = await this.quoteUploadModel.findOne({
        _id: uploadId,
        uploader_id: new Types.ObjectId(user._id),
        uploader_role: user.role,
        deleted_at: { $exists: false },
      });

      if (!upload) {
        throw new NotFoundException("Quote upload not found");
      }

      // Check if quote has a processed quote entry
      const processedQuote = await this.processedQuoteModel.findOne({
        quote_upload_id: upload._id,
      });

      // Only allow cancellation if quote is not completed
      if (processedQuote && processedQuote.processing_status === "completed") {
        throw new BadRequestException(
          "Cannot cancel a completed quote. Completed quotes count towards your limit.",
        );
      }

      // Soft delete the quote upload
      upload.deleted_at = new Date();
      await upload.save();

      // Decrement the user's quote upload count
      const newCount = await this.quoteUploadService.decrementQuoteUploadCount(
        user._id,
        user.role as RoleEnum,
      );

      // Get plan details for response
      const planDetails = await this.planLimitService.getUserPlanDetails(
        user._id,
        user.role as RoleEnum,
      );

      const {
        limit: planLimit,
        plan_name,
        admin_quote_upload_limit,
      } = planDetails;

      // Use admin limit if set for validation, otherwise use plan limit
      const effectiveLimit =
        user.role === RoleEnum.USER &&
        admin_quote_upload_limit !== undefined &&
        admin_quote_upload_limit !== null
          ? admin_quote_upload_limit
          : planLimit;

      this.logger.log(
        `Quote upload cancelled: ${uploadId} by user: ${user._id}, New count: ${newCount}/${effectiveLimit}`,
      );

      return {
        success: true,
        message:
          "Quote upload cancelled successfully. Your upload count has been restored.",
        current_upload_count: newCount,
        remaining_uploads: Math.max(0, effectiveLimit - newCount),
        plan_name,
        plan_limit: planLimit, // Always return plan limit
        admin_quote_upload_limit: admin_quote_upload_limit, // Add admin limit as separate field
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error("Error cancelling quote upload:", error);
      throw new BadRequestException("Failed to cancel quote upload");
    }
  }

  async deleteQuoteUpload(
    user: JWTUserPayload,
    uploadIds: string[],
  ): Promise<QuoteUploadDeleteResponseDto> {
    try {
      // Expect array of ids in body only
      const ids = Array.isArray(uploadIds)
        ? uploadIds.map((id) => id?.trim()).filter((id) => !!id)
        : [];

      if (ids.length === 0) {
        throw new BadRequestException(
          "upload_ids is required and cannot be empty",
        );
      }

      // Single delete path (preserve existing behavior and message)
      if (ids.length === 1) {
        const singleId = ids[0];

        const upload = await this.quoteUploadModel.findOne({
          _id: singleId,
          uploader_id: new Types.ObjectId(user._id),
          uploader_role: user.role,
          deleted_at: { $exists: false },
        });

        if (!upload) {
          throw new NotFoundException("Quote upload not found");
        }

        const uploadObjectId = new Types.ObjectId(singleId);
        await this.assertNoVendorSubmittedBids(uploadObjectId);
        await this.cleanupInviteBidsForQuoteUpload(uploadObjectId);

        // Soft delete
        upload.deleted_at = new Date();
        await upload.save();

        return {
          message: "Quote upload deleted successfully",
        };
      }

      // Bulk delete path (handles one or many)
      const validObjectIds = ids
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));

      if (validObjectIds.length === 0) {
        throw new BadRequestException("no valid upload ids provided");
      }

      // Find deletable uploads for this user
      const deletable = await this.quoteUploadModel
        .find({
          _id: { $in: validObjectIds },
          uploader_id: new Types.ObjectId(user._id),
          uploader_role: user.role,
          deleted_at: { $exists: false },
        })
        .select("_id")
        .lean();

      const deletableIds = new Set(deletable.map((d) => d._id.toString()));

      if (deletableIds.size === 0) {
        throw new NotFoundException(
          "No matching quote uploads found to delete",
        );
      }

      const blockedByVendorBids: string[] = [];
      const deletableUploadIds: Types.ObjectId[] = [];

      for (const id of deletableIds) {
        const uploadObjectId = new Types.ObjectId(id);
        try {
          await this.assertNoVendorSubmittedBids(uploadObjectId);
          deletableUploadIds.push(uploadObjectId);
        } catch (error) {
          if (error instanceof BadRequestException) {
            blockedByVendorBids.push(id);
            continue;
          }
          throw error;
        }
      }

      if (deletableUploadIds.length === 0) {
        throw new BadRequestException(
          blockedByVendorBids.length === 1
            ? "Cannot delete this quote because one or more vendors have submitted bids."
            : "Cannot delete the selected quotes because one or more vendors have submitted bids.",
        );
      }

      for (const uploadObjectId of deletableUploadIds) {
        await this.cleanupInviteBidsForQuoteUpload(uploadObjectId);
      }

      // Perform soft delete
      const result = await this.quoteUploadModel.updateMany(
        {
          _id: { $in: deletableUploadIds },
          uploader_id: new Types.ObjectId(user._id),
          uploader_role: user.role,
          deleted_at: { $exists: false },
        },
        { $set: { deleted_at: new Date() } },
      );

      const deletedCount = result.modifiedCount || 0;

      const notFoundIds = ids.filter((id) => !deletableIds.has(id));
      const blockedMessage =
        blockedByVendorBids.length > 0
          ? `; skipped due to vendor submitted bids: ${blockedByVendorBids.join(", ")}`
          : "";

      if (ids.length === 1) {
        if (deletedCount === 1) {
          return { message: "Quote upload deleted successfully" };
        }
        // single id but not deletable/found
        throw new NotFoundException("Quote upload not found");
      }

      return {
        message:
          notFoundIds.length === 0
            ? `quote uploads deleted successfully (${deletedCount}/${ids.length})${blockedMessage}`
            : `quote uploads deleted (${deletedCount}/${ids.length}); not found or not permitted: ${notFoundIds.join(", ")}${blockedMessage}`,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      console.error("Error deleting quote upload:", error);
      throw new BadRequestException("Failed to delete quote upload");
    }
  }

  /**
   * Admin archive of customer quote uploads (one or many).
   * Archiving only hides the quote from the main admin quotes list (it stays
   * visible with the "archived" status filter). It does NOT delete anything:
   * the customer still sees the quote and its report, and vendor invites/bids
   * are untouched.
   */
  async adminArchiveQuoteUploads(
    user: JWTUserPayload,
    uploadIds: string[],
  ): Promise<{ message: string }> {
    if (user.role !== RoleEnum.ADMIN) {
      throw new ForbiddenException("Access denied. Admin privileges required.");
    }

    try {
      const ids = Array.isArray(uploadIds)
        ? uploadIds
            .map((id) => (typeof id === "string" ? id.trim() : ""))
            .filter((id) => !!id)
        : [];

      if (ids.length === 0) {
        throw new BadRequestException(
          "upload_ids is required and cannot be empty",
        );
      }

      const validObjectIds = ids
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));

      if (validObjectIds.length === 0) {
        throw new BadRequestException("no valid upload ids provided");
      }

      // Same scope as the admin list: customer uploads not archived yet
      // (quotes the customer deleted are already in the archive).
      const result = await this.quoteUploadModel.updateMany(
        {
          _id: { $in: validObjectIds },
          uploader_role: RoleEnum.USER,
          ...this.adminArchiveScope(false),
        },
        {
          $set: {
            archived_at: new Date(),
            archived_by: new Types.ObjectId(user._id),
          },
        },
      );

      const archivedCount = result.modifiedCount || 0;

      if (archivedCount === 0) {
        throw new NotFoundException(
          ids.length === 1
            ? "Quote not found or already archived"
            : "No matching quotes found to archive",
        );
      }

      this.logger.log(
        `Admin ${user._id} archived ${archivedCount} quote upload(s): ${validObjectIds.map((id) => id.toString()).join(", ")}`,
      );

      return {
        message:
          ids.length === 1
            ? "Quote archived successfully"
            : `Quotes archived successfully (${archivedCount}/${ids.length})`,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error("Error archiving quote uploads (admin):", error);
      throw new BadRequestException("Failed to archive quote");
    }
  }

  /**
   * Admin quote list scope. "Archived" means archived by an admin
   * (archived_at) or deleted by the customer (deleted_at, soft delete).
   * `deleted_at: null` matches both a missing field and an explicit null.
   */
  private adminArchiveScope(archived: boolean): Record<string, any> {
    return archived
      ? {
          $or: [
            { archived_at: { $exists: true } },
            { deleted_at: { $ne: null } },
          ],
        }
      : { archived_at: { $exists: false }, deleted_at: null };
  }

  async getAllQuotesWithCustomerData(
    user: JWTUserPayload,
    query: AdminQuoteQueryDto,
  ): Promise<AdminQuoteListResponseDto> {
    try {
      const contractorNameRegex = this.toSafeRegex(query.contractor_name);
      const locationRegex = this.toSafeRegex(query.location);
      const customerEmailRegex = this.toSafeRegex(query.customer_email);
      const customerFirstNameRegex = this.toSafeRegex(
        query.customer_first_name,
      );
      const customerLastNameRegex = this.toSafeRegex(query.customer_last_name);
      const customerPhoneRegex = this.toSafeRegex(query.customer_phone);
      const customerCityRegex = this.toSafeRegex(query.customer_city);
      const customerStateRegex = this.toSafeRegex(query.customer_state);
      const customerCountryRegex = this.toSafeRegex(query.customer_country);
      const searchRegex = this.toSafeRegex(query.search);
      const serviceTypeRegex = this.toSafeRegex(query.service_type);

      // Verify admin access
      if (user.role !== RoleEnum.ADMIN && user.role !== RoleEnum.SUB_ADMIN) {
        throw new ForbiddenException(
          "Access denied. Admin privileges required.",
        );
      }

      // Admin archive: archived quotes (admin-archived or deleted by the
      // customer) are hidden from the main admin list and shown only with the
      // "archived" status filter. (Customer views are not affected.)
      const isArchivedFilter = query.processing_status === "archived";

      // Build base filter for quotes
      const quoteFilter: any = {
        ...this.adminArchiveScope(isArchivedFilter),
      };

      // Restrict admin view to customer uploads only (exclude vendor quotes)
      quoteFilter.uploader_role = RoleEnum.USER;

      // Build customer filter for aggregation
      // Include customers where deleted_at doesn't exist OR is null
      // (deleted_at: null means not deleted, deleted_at: { $exists: false } means field doesn't exist)
      const customerFilter: any = {
        $or: [{ deleted_at: { $exists: false } }, { deleted_at: null }],
      };

      // Apply user_id filter if provided
      if (query.user_id) {
        quoteFilter.uploader_id = new Types.ObjectId(query.user_id);
      }

      // Note: Quote search is now handled in the aggregation pipeline, not here

      // Note: service_type filtering is now handled in the aggregation pipeline
      // since service_category is stored in processed_quote.vendor_info.service_category

      if (contractorNameRegex) {
        quoteFilter.contractor_name = contractorNameRegex;
      }

      if (locationRegex) {
        quoteFilter.location = locationRegex;
      }

      if (query.zip_code) {
        quoteFilter.zip_code = query.zip_code;
      }

      if (query.mime_type) {
        quoteFilter.mime_type = query.mime_type;
      }

      // Apply date range filters
      if (query.date_from || query.date_to) {
        quoteFilter.created_at = {};
        if (query.date_from) {
          quoteFilter.created_at.$gte = new Date(query.date_from);
        }
        if (query.date_to) {
          quoteFilter.created_at.$lte = new Date(query.date_to);
        }
      }

      // Apply period filters
      if (query.period) {
        const currentDate = new Date();

        switch (query.period) {
          case "current_cycle":
          case "this_month":
            const startOfMonth = new Date(
              currentDate.getFullYear(),
              currentDate.getMonth(),
              1,
            );
            quoteFilter.created_at = { $gte: startOfMonth };
            break;

          case "this_year":
            const startOfYear = new Date(currentDate.getFullYear(), 0, 1);
            quoteFilter.created_at = { $gte: startOfYear };
            break;

          case "lifetime":
            break;
        }
      }

      // Apply customer filters (but not search - we'll handle search differently)
      // Note: Search is handled in the aggregation pipeline, not here

      if (customerEmailRegex) {
        customerFilter.email = customerEmailRegex;
      }

      if (customerFirstNameRegex) {
        customerFilter.first_name = customerFirstNameRegex;
      }

      if (customerLastNameRegex) {
        customerFilter.last_name = customerLastNameRegex;
      }

      if (customerPhoneRegex) {
        customerFilter.phone_number = customerPhoneRegex;
      }

      if (customerCityRegex) {
        customerFilter.city = customerCityRegex;
      }

      if (customerStateRegex) {
        customerFilter.state = customerStateRegex;
      }

      if (customerCountryRegex) {
        customerFilter.country = customerCountryRegex;
      }

      if (query.customer_status) {
        customerFilter.status = query.customer_status;
      }

      if (query.is_email_verified !== undefined) {
        customerFilter.is_email_verified = query.is_email_verified;
      }

      // Set up pagination
      const page = query.page || 1;
      const limit = query.limit || 10;
      const skip = (page - 1) * limit;

      // Set up sorting
      const sortField = query.sort_by || "created_at";
      const sortOrder = query.sort_order === "asc" ? 1 : -1;
      const sort: any = {};

      // Handle sorting by customer fields
      if (sortField.startsWith("customer_")) {
        const customerField = sortField.replace("customer_", "");
        sort[`customer.${customerField}`] = sortOrder;
      } else {
        sort[sortField] = sortOrder;
      }

      // Build aggregation pipeline for counting
      const countPipeline = [
        // Match quotes
        { $match: quoteFilter },

        // Lookup customer data
        // Exclude deleted customers from lookup
        {
          $lookup: {
            from: "users",
            localField: "uploader_id",
            foreignField: "_id",
            as: "customer",
            pipeline: [
              // Apply customer filters at lookup stage - exclude deleted customers
              { $match: customerFilter },
            ],
          },
        },

        // Unwind customer array (should be single customer)
        // For admin view, preserve quotes even if customer lookup fails
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },

        // Apply search filter if provided (matches either quote fields OR customer fields)
        ...(searchRegex
          ? [
              {
                $match: {
                  $or: [
                    // Quote fields
                    { file_name: searchRegex },
                    { contractor_name: searchRegex },
                    { location: searchRegex },
                    { service_type: searchRegex },
                    // Customer fields
                    { "customer.first_name": searchRegex },
                    { "customer.last_name": searchRegex },
                    { "customer.email": searchRegex },
                  ],
                },
              },
            ]
          : []),

        // Lookup processed quote data for service_type filtering
        {
          $lookup: {
            from: "processed_quotes",
            localField: "_id",
            foreignField: "quote_upload_id",
            as: "processed_quote",
          },
        },

        // Convert processed_quote array to single object or null
        {
          $addFields: {
            processed_quote: { $arrayElemAt: ["$processed_quote", 0] },
          },
        },

        // For admin view, include all quotes including "hold" status
        // Admins should be able to see all quotes regardless of processing status
        // (Removed hold status exclusion for admin view)

        // Apply service_type filter if provided (filter by either quote.service_type OR processed_quote.vendor_info.service_category)
        ...(serviceTypeRegex
          ? [
              {
                $match: {
                  $or: [
                    // Match quote's service_type field
                    { service_type: serviceTypeRegex },
                    // Match processed quote's service_category field
                    {
                      "processed_quote.vendor_info.service_category":
                        serviceTypeRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply processing_status filter if provided
        ...(query.processing_status && !isArchivedFilter
          ? [
              {
                $match: {
                  "processed_quote.processing_status": query.processing_status,
                },
              },
            ]
          : []),

        // Count the results
        { $count: "total" },
      ];

      // Get total count for pagination (after applying all filters)
      const countResult = await this.quoteUploadModel.aggregate(countPipeline);
      const total = countResult.length > 0 ? countResult[0].total : 0;

      // Build aggregation pipeline for data
      const pipeline = [
        // Match quotes
        { $match: quoteFilter },

        // Lookup customer data
        // Exclude deleted customers from lookup
        {
          $lookup: {
            from: "users",
            localField: "uploader_id",
            foreignField: "_id",
            as: "customer",
            pipeline: [
              // Apply customer filters at lookup stage - exclude deleted customers
              { $match: customerFilter },
            ],
          },
        },

        // Unwind customer array (should be single customer)
        // For admin view, preserve quotes even if customer lookup fails
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },

        // Apply search filter if provided (matches either quote fields OR customer fields)
        ...(searchRegex
          ? [
              {
                $match: {
                  $or: [
                    // Quote fields
                    { file_name: searchRegex },
                    { contractor_name: searchRegex },
                    { location: searchRegex },
                    { service_type: searchRegex },
                    // Customer fields
                    { "customer.first_name": searchRegex },
                    { "customer.last_name": searchRegex },
                    { "customer.email": searchRegex },
                  ],
                },
              },
            ]
          : []),

        // Lookup processed quote data
        {
          $lookup: {
            from: "processed_quotes",
            localField: "_id",
            foreignField: "quote_upload_id",
            as: "processed_quote",
          },
        },

        // Convert processed_quote array to single object or null
        {
          $addFields: {
            processed_quote: { $arrayElemAt: ["$processed_quote", 0] },
          },
        },

        // For admin view, include all quotes including "hold" status
        // Admins should be able to see all quotes regardless of processing status
        // (Removed hold status exclusion for admin view)

        // Apply service_type filter if provided (filter by either quote.service_type OR processed_quote.vendor_info.service_category)
        ...(serviceTypeRegex
          ? [
              {
                $match: {
                  $or: [
                    // Match quote's service_type field
                    { service_type: serviceTypeRegex },
                    // Match processed quote's service_category field
                    {
                      "processed_quote.vendor_info.service_category":
                        serviceTypeRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply processing_status filter if provided
        ...(query.processing_status && !isArchivedFilter
          ? [
              {
                $match: {
                  "processed_quote.processing_status": query.processing_status,
                },
              },
            ]
          : []),

        // Project only needed fields
        {
          $project: {
            _id: 1,
            uploader_id: 1,
            uploader_role: 1,
            file_name: 1,
            file_url: 1,
            file_size: 1,
            mime_type: 1,
            file_path: 1,
            contractor_name: 1,
            service_type: 1,
            location: 1,
            zip_code: 1,
            created_at: 1,
            updated_at: 1,
            archived_at: 1,
            deleted_at: 1,
            customer: {
              $cond: {
                if: {
                  $and: [
                    { $ne: ["$customer", null] },
                    { $ne: ["$customer", {}] },
                    { $ne: ["$customer._id", null] },
                  ],
                },
                then: {
                  _id: "$customer._id",
                  email: "$customer.email",
                  first_name: "$customer.first_name",
                  last_name: "$customer.last_name",
                  phone_number: "$customer.phone_number",
                  country_code: "$customer.country_code",
                  address: "$customer.address",
                  city: "$customer.city",
                  state: "$customer.state",
                  country: "$customer.country",
                  zip_code: "$customer.zip_code",
                  profile_pic: "$customer.profile_pic",
                  status: "$customer.status",
                  is_email_verified: "$customer.is_email_verified",
                  created_at: "$customer.created_at",
                  updated_at: "$customer.updated_at",
                  last_login_at: "$customer.last_login_at",
                },
                else: null,
              },
            },
            processed_quote: 1,
          },
        },

        // Sort
        { $sort: sort },

        // Pagination
        { $skip: skip },
        { $limit: limit },
      ];

      // Debug: Log the search query and pipeline
      this.logger.debug(`Search query: "${query.search}"`);
      this.logger.debug(`Service type filter: "${query.service_type}"`);
      this.logger.debug(
        `Quote filter: ${JSON.stringify(quoteFilter, null, 2)}`,
      );
      this.logger.debug(
        `Customer filter: ${JSON.stringify(customerFilter, null, 2)}`,
      );
      this.logger.debug(`Pipeline length: ${pipeline.length} stages`);

      // Execute aggregation
      const quotes = await this.quoteUploadModel.aggregate(pipeline);

      // Debug: Log aggregation results
      this.logger.debug(`Aggregation returned ${quotes.length} quotes`);
      if (quotes.length > 0) {
        this.logger.debug(
          `First quote from aggregation: ${JSON.stringify(quotes[0], null, 2)}`,
        );
      } else {
        // Let's test if there are any quotes without search
        const allQuotes = await this.quoteUploadModel.aggregate([
          { $match: quoteFilter },
          {
            $lookup: {
              from: "users",
              localField: "uploader_id",
              foreignField: "_id",
              as: "customer",
            },
          },
          { $unwind: "$customer" },
          { $limit: 1 },
        ]);
        this.logger.debug(`Total quotes without search: ${allQuotes.length}`);
        if (allQuotes.length > 0) {
          this.logger.debug(
            `Sample quote: ${JSON.stringify(allQuotes[0], null, 2)}`,
          );
        } else {
          // Let's check if there are any quotes at all in the database
          const anyQuotes = await this.quoteUploadModel.find().limit(1).lean();
          this.logger.debug(`Any quotes in database: ${anyQuotes.length}`);
          if (anyQuotes.length > 0) {
            this.logger.debug(
              `Raw quote: ${JSON.stringify(anyQuotes[0], null, 2)}`,
            );
          }
        }
      }

      // Manual lookup for processed quotes if aggregation didn't work
      const quotesWithProcessedData = await Promise.all(
        quotes.map(async (quote) => {
          const processedQuote = await this.processedQuoteModel
            .findOne({
              quote_upload_id: new Types.ObjectId(quote._id.toString()),
            })
            .select("-__v")
            .lean();

          // Debug: Log if processed quote is found
          if (processedQuote) {
            this.logger.debug(
              `Found processed quote for ${quote._id}: ${!!processedQuote}`,
            );
          } else {
            this.logger.debug(`No processed quote found for ${quote._id}`);

            // Let's also try to find any processed quote to see if the collection has data
            const anyProcessedQuote = await this.processedQuoteModel
              .findOne()
              .lean();
            this.logger.debug(
              `Any processed quote in DB: ${!!anyProcessedQuote}`,
            );
            if (anyProcessedQuote) {
              this.logger.debug(
                `Sample processed quote: ${JSON.stringify(anyProcessedQuote, null, 2)}`,
              );
            }
          }

          return {
            ...quote,
            processed_quote: processedQuote || null,
          };
        }),
      );

      // Get summary statistics
      const currentDate = new Date();
      const startOfMonth = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        1,
      );
      const startOfYear = new Date(currentDate.getFullYear(), 0, 1);

      const [totalQuotes, totalCustomers, quotesThisMonth, quotesThisYear] =
        await Promise.all([
          this.quoteUploadModel.countDocuments({
            deleted_at: { $exists: false },
          }),
          this.userModel.countDocuments({
            deleted_at: { $exists: false },
            role: { $in: [RoleEnum.USER, RoleEnum.GUEST] },
          }),
          this.quoteUploadModel.countDocuments({
            deleted_at: { $exists: false },
            created_at: { $gte: startOfMonth },
          }),
          this.quoteUploadModel.countDocuments({
            deleted_at: { $exists: false },
            created_at: { $gte: startOfYear },
          }),
        ]);

      // Calculate pagination metadata
      const total_pages = Math.ceil(total / limit);
      const has_next = page < total_pages;
      const has_prev = page > 1;

      this.logger.log(
        `Admin quotes retrieved: ${quotes.length} quotes, page ${page}/${total_pages}, user: ${user._id}`,
      );

      // Debug: Log final response structure
      this.logger.debug(
        `Final response - quotes count: ${quotesWithProcessedData.length}`,
      );
      if (quotesWithProcessedData.length > 0) {
        this.logger.debug(
          `First quote in final response: ${JSON.stringify(quotesWithProcessedData[0], null, 2)}`,
        );
      }

      return {
        quotes: quotesWithProcessedData,
        total,
        page,
        limit,
        total_pages,
        has_next,
        has_prev,
        summary: {
          total_quotes: totalQuotes,
          total_customers: totalCustomers,
          quotes_this_month: quotesThisMonth,
          quotes_this_year: quotesThisYear,
        },
        message: "All quotes with customer data retrieved successfully",
      };
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      this.logger.error("Error retrieving admin quotes:", error);
      throw new BadRequestException(
        "Failed to retrieve quotes with customer data",
      );
    }
  }

  async debugUploadCounts(userId: string) {
    try {
      const targetUserId = new Types.ObjectId(userId);

      // Get all uploads for this user
      const allUploads = await this.quoteUploadModel
        .find({
          uploader_id: targetUserId,
          deleted_at: { $exists: false },
        })
        .select("_id file_name created_at uploader_id")
        .lean();

      // Get lifetime count
      const lifetime_uploads = await this.quoteUploadModel.countDocuments({
        uploader_id: targetUserId,
        deleted_at: { $exists: false },
      });

      // Get current cycle count
      const currentDate = new Date();
      const startOfMonth = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        1,
      );

      const current_cycle_uploads = await this.quoteUploadModel.countDocuments({
        uploader_id: targetUserId,
        deleted_at: { $exists: false },
        created_at: { $gte: startOfMonth },
      });

      return {
        success: true,
        user_id: userId,
        target_user_id: targetUserId.toString(),
        total_uploads_in_db: allUploads.length,
        lifetime_uploads,
        current_cycle_uploads,
        start_of_month: startOfMonth.toISOString(),
        uploads: allUploads.map((upload) => ({
          id: upload._id,
          file_name: upload.file_name,
          created_at: upload.created_at,
          uploader_id: upload.uploader_id,
        })),
        message: "Debug information retrieved successfully",
      };
    } catch (error) {
      this.logger.error("Error in debug upload counts:", error);
      throw new BadRequestException("Failed to retrieve debug information");
    }
  }

  async exportQuotesAsCsv(
    user: JWTUserPayload,
    query: AdminQuoteQueryDto,
  ): Promise<string> {
    try {
      const contractorNameRegex = this.toSafeRegex(query.contractor_name);
      const locationRegex = this.toSafeRegex(query.location);
      const customerEmailRegex = this.toSafeRegex(query.customer_email);
      const customerFirstNameRegex = this.toSafeRegex(
        query.customer_first_name,
      );
      const customerLastNameRegex = this.toSafeRegex(query.customer_last_name);
      const customerPhoneRegex = this.toSafeRegex(query.customer_phone);
      const customerCityRegex = this.toSafeRegex(query.customer_city);
      const customerStateRegex = this.toSafeRegex(query.customer_state);
      const customerCountryRegex = this.toSafeRegex(query.customer_country);
      const searchRegex = this.toSafeRegex(query.search);
      const serviceTypeRegex = this.toSafeRegex(query.service_type);

      // Verify admin access
      if (user.role !== RoleEnum.ADMIN && user.role !== RoleEnum.SUB_ADMIN) {
        throw new ForbiddenException(
          "Access denied. Admin privileges required.",
        );
      }

      // Same archive rule as the admin list: non-archived quotes by default,
      // archived quotes (admin-archived or deleted by the customer) only when
      // the "archived" status filter is selected.
      const isArchivedFilter = query.processing_status === "archived";

      // Build base filter for quotes (same logic as getAllQuotesWithCustomerData)
      const quoteFilter: any = {
        uploader_role: RoleEnum.USER,
        ...this.adminArchiveScope(isArchivedFilter),
      };

      // Build customer filter for aggregation
      const customerFilter: any = {
        deleted_at: { $exists: false },
      };

      // Apply user_id filter if provided
      if (query.user_id) {
        quoteFilter.uploader_id = new Types.ObjectId(query.user_id);
      }

      if (contractorNameRegex) {
        quoteFilter.contractor_name = contractorNameRegex;
      }

      if (locationRegex) {
        quoteFilter.location = locationRegex;
      }

      if (query.zip_code) {
        quoteFilter.zip_code = query.zip_code;
      }

      if (query.mime_type) {
        quoteFilter.mime_type = query.mime_type;
      }

      // Apply date range filters
      if (query.date_from || query.date_to) {
        quoteFilter.created_at = {};
        if (query.date_from) {
          quoteFilter.created_at.$gte = new Date(query.date_from);
        }
        if (query.date_to) {
          quoteFilter.created_at.$lte = new Date(query.date_to);
        }
      }

      // Apply period filters
      if (query.period) {
        const currentDate = new Date();

        switch (query.period) {
          case "current_cycle":
          case "this_month":
            const startOfMonth = new Date(
              currentDate.getFullYear(),
              currentDate.getMonth(),
              1,
            );
            quoteFilter.created_at = { $gte: startOfMonth };
            break;

          case "this_year":
            const startOfYear = new Date(currentDate.getFullYear(), 0, 1);
            quoteFilter.created_at = { $gte: startOfYear };
            break;

          case "lifetime":
            break;
        }
      }

      // Apply customer filters
      if (customerEmailRegex) {
        customerFilter.email = customerEmailRegex;
      }

      if (customerFirstNameRegex) {
        customerFilter.first_name = customerFirstNameRegex;
      }

      if (customerLastNameRegex) {
        customerFilter.last_name = customerLastNameRegex;
      }

      if (customerPhoneRegex) {
        customerFilter.phone_number = customerPhoneRegex;
      }

      if (customerCityRegex) {
        customerFilter.city = customerCityRegex;
      }

      if (customerStateRegex) {
        customerFilter.state = customerStateRegex;
      }

      if (customerCountryRegex) {
        customerFilter.country = customerCountryRegex;
      }

      if (query.customer_status) {
        customerFilter.status = query.customer_status;
      }

      if (query.is_email_verified !== undefined) {
        customerFilter.is_email_verified = query.is_email_verified;
      }

      // Set up sorting
      const sortField = query.sort_by || "created_at";
      const sortOrder = query.sort_order === "asc" ? 1 : -1;
      const sort: any = {};

      // Handle sorting by customer fields
      if (sortField.startsWith("customer_")) {
        const customerField = sortField.replace("customer_", "");
        sort[`customer.${customerField}`] = sortOrder;
      } else {
        sort[sortField] = sortOrder;
      }

      // Build aggregation pipeline for data (without pagination)
      const pipeline = [
        // Match quotes
        { $match: quoteFilter },

        // Lookup customer data
        // Exclude deleted customers from lookup
        {
          $lookup: {
            from: "users",
            localField: "uploader_id",
            foreignField: "_id",
            as: "customer",
            pipeline: [
              // Apply customer filters at lookup stage - exclude deleted customers
              { $match: customerFilter },
            ],
          },
        },

        // Unwind customer array (should be single customer)
        { $unwind: "$customer" },

        // Apply search filter if provided
        ...(searchRegex
          ? [
              {
                $match: {
                  $or: [
                    { file_name: searchRegex },
                    { contractor_name: searchRegex },
                    { location: searchRegex },
                    { service_type: searchRegex },
                    { "customer.first_name": searchRegex },
                    { "customer.last_name": searchRegex },
                    { "customer.email": searchRegex },
                  ],
                },
              },
            ]
          : []),

        // Lookup processed quote data
        {
          $lookup: {
            from: "processed_quotes",
            localField: "_id",
            foreignField: "quote_upload_id",
            as: "processed_quote",
          },
        },

        // Convert processed_quote array to single object or null
        {
          $addFields: {
            processed_quote: { $arrayElemAt: ["$processed_quote", 0] },
          },
        },

        // Apply service_type filter if provided
        ...(serviceTypeRegex
          ? [
              {
                $match: {
                  $or: [
                    { service_type: serviceTypeRegex },
                    {
                      "processed_quote.vendor_info.service_category":
                        serviceTypeRegex,
                    },
                  ],
                },
              },
            ]
          : []),

        // Apply processing_status filter if provided
        ...(query.processing_status && !isArchivedFilter
          ? [
              {
                $match: {
                  "processed_quote.processing_status": query.processing_status,
                },
              },
            ]
          : []),

        // Project only needed fields
        {
          $project: {
            _id: 1,
            file_name: 1,
            contractor_name: 1,
            service_type: 1,
            location: 1,
            zip_code: 1,
            created_at: 1,
            archived_at: 1,
            deleted_at: 1,
            customer: {
              _id: "$customer._id",
              email: "$customer.email",
              first_name: "$customer.first_name",
              last_name: "$customer.last_name",
              phone_number: "$customer.phone_number",
            },
            processed_quote: {
              processing_status: "$processed_quote.processing_status",
              service_category: "$processed_quote.vendor_info.service_category",
              fairness_score:
                "$processed_quote.fairness_analysis.fairness_score",
            },
          },
        },

        // Sort
        { $sort: sort },
      ];

      // Execute aggregation to get all matching records
      const quotes = await this.quoteUploadModel.aggregate(pipeline);

      // Generate CSV content
      let csvContent = this.generateCsvHeaders();

      quotes.forEach((quote) => {
        csvContent += "\n" + this.generateCsvRow(quote);
      });

      this.logger.log(
        `Admin quotes exported to CSV: ${quotes.length} quotes, user: ${user._id}`,
      );

      return csvContent;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      this.logger.error("Error exporting quotes to CSV:", error);
      throw new BadRequestException("Failed to export quotes to CSV");
    }
  }

  /**
   * Generate CSV headers for quotes export
   * @returns CSV header row with BOM for Excel compatibility
   */
  private generateCsvHeaders(): string {
    const headers = [
      "Customer Email",
      "Customer First Name",
      "Customer Last Name",
      "Customer Phone",
      "File Name",
      "Service Category",
      "ZIP Code",
      "Upload Date",
      "Processing Status",
      "Fairness Score",
    ];

    // Add BOM (Byte Order Mark) for better Excel compatibility
    return "\uFEFF" + headers.join(",");
  }

  /**
   * Generate CSV row for a quote
   * @param quote - Quote data from aggregation
   * @returns CSV row string
   */
  private generateCsvRow(quote: any): string {
    const serviceCategory =
      quote.processed_quote?.service_category || quote.service_type || "";
    // Archived quotes are exported as "archived"; quotes the customer
    // deleted as "deleted by customer".
    const processingStatus = quote.deleted_at
      ? "deleted by customer"
      : quote.archived_at
        ? "archived"
        : quote.processed_quote?.processing_status || "";
    const fairnessScore =
      quote.processed_quote?.fairness_score !== undefined &&
      quote.processed_quote?.fairness_score !== null
        ? quote.processed_quote.fairness_score
        : "";

    // Format date as DD/MM/YYYY h:mm (matching frontend moment format)
    const formattedDate = quote.created_at
      ? this.formatDateForCsv(new Date(quote.created_at))
      : "";

    return [
      this.escapeCsvField(quote.customer?.email || ""),
      this.escapeCsvField(quote.customer?.first_name || ""),
      this.escapeCsvField(quote.customer?.last_name || ""),
      this.escapeCsvField(quote.customer?.phone_number || ""),
      this.escapeCsvField(quote.file_name || ""),
      this.escapeCsvField(serviceCategory),
      this.escapeCsvField(quote.zip_code || ""),
      this.escapeCsvField(formattedDate),
      this.escapeCsvField(processingStatus),
      fairnessScore !== "" ? fairnessScore : "",
    ].join(",");
  }

  /**
   * Format date as DD/MM/YYYY h:mm (matching frontend moment format)
   * @param date - Date object
   * @returns Formatted date string (e.g., "03/12/2025 5:43")
   */
  private formatDateForCsv(date: Date): string {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();

    // Convert to 12-hour format (h:mm) - no leading zero for hours
    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, "0");

    // Convert 24-hour to 12-hour format
    const hours12 = hours % 12 || 12; // 0 becomes 12, 1-11 stay as is, 12-23 convert to 1-12

    return `${day}/${month}/${year} ${hours12}:${minutes}`;
  }

  /**
   * Escape CSV field value
   * @param value - Field value to escape
   * @returns Escaped CSV field
   */
  private escapeCsvField(value: any): string {
    if (value === null || value === undefined) {
      return "";
    }

    const stringValue = String(value);

    // If the value contains comma, newline, or quote, wrap it in quotes and escape quotes
    if (
      stringValue.includes(",") ||
      stringValue.includes("\n") ||
      stringValue.includes('"')
    ) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }

    return stringValue;
  }
}
