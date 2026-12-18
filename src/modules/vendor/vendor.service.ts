import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  Vendor,
  VendorDocumentType,
} from "../../database/schemas/vendor.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";
import { BusinessProfileDto } from "./dto/business-profile.dto";
import { UpdateVendorProfileDto } from "./dto/update-vendor-profile.dto";
import { UpdateBusinessDocumentsDto } from "./dto/update-business-documents.dto";
import { RemoveBusinessDocumentsDto } from "./dto/remove-business-documents.dto";
import {
  ApproveRejectVendorDto,
  VendorListResponseDto,
  UpdateVendorByAdminDto,
  UpdateUserStatusDto,
} from "./dto/admin-vendor-management.dto";
import { VendorListDto } from "./dto/vendor-list.dto";
import { VendorStatusEnum } from "../../common/constants/vendor-status.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { RoleEnum } from "../../common/constants/roles.constant";
import { DocumentTypeEnum } from "../../common/constants/document-types.constant";
import {
  normalizeServiceCategories,
  expandServiceCategoryForFilter,
} from "../../common/constants/service-categories.constant";
import { requiresOtherServiceDescription } from "../../common/utils/service-category-matching.util";
import { SubscriptionService } from "../../common/services/subscription.service";
import {
  RestoreVendorDto,
  RestoreVendorResponseDto,
} from "./dto/restore-vendor.dto";
import { EmailService } from "../../common/services/email.service";
import { VendorDashboardMetricsResponseDto } from "./dto/vendor-dashboard-metrics.dto";
import { PlanLimitService } from "../../common/services/plan-limit.service";
import {
  QuoteUpload,
  QuoteUploadDocument,
} from "../../database/schemas/quote-upload.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionDocument,
  VendorBidStatus,
} from "../../database/schemas/vendor-bid-submission.schema";
import {
  VendorInviteTracking,
  VendorInviteTrackingDocument,
} from "../../database/schemas/vendor-invite-tracking.schema";
import {
  InviteBid,
  InviteBidDocument,
  InviteBidStatus,
} from "../../database/schemas/invite-bid.schema";
import { NotificationService } from "../notification/notification.service";
import { Logger } from "@nestjs/common";
import { VerificationTokenUtil } from "../../common/utils/verification-token.util";
import { buildCreatedAtFilter } from "../../common/utils/date-filter.util";

@Injectable()
export class VendorService {
  private readonly logger = new Logger(VendorService.name);

  constructor(
    @InjectModel(Vendor.name) private vendorModel: Model<VendorDocumentType>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    @InjectModel(QuoteUpload.name)
    private quoteUploadModel: Model<QuoteUploadDocument>,
    @InjectModel(VendorBidSubmission.name)
    private vendorBidSubmissionModel: Model<VendorBidSubmissionDocument>,
    @InjectModel(VendorInviteTracking.name)
    private vendorInviteTrackingModel: Model<VendorInviteTrackingDocument>,
    @InjectModel(InviteBid.name)
    private inviteBidModel: Model<InviteBidDocument>,
    private subscriptionService: SubscriptionService,
    private emailService: EmailService,
    private planLimitService: PlanLimitService,
    private notificationService: NotificationService,
    private verificationTokenUtil: VerificationTokenUtil,
  ) {}

  private resolveOtherServiceDescription(
    serviceCategories: string[],
    otherServiceDescription?: string,
  ): string | undefined {
    if (!requiresOtherServiceDescription(serviceCategories)) {
      return undefined;
    }

    const trimmed = otherServiceDescription?.trim();
    if (!trimmed || trimmed.length < 3) {
      throw new BadRequestException(
        "A specific service description is required when the Other category is selected",
      );
    }

    return trimmed;
  }

  /**
   * Check and auto-reset subscription expired flag if more than 1 day has passed
   * @param subscription - Subscription document
   * @returns Updated subscription or null
   */
  private async checkAndResetExpiredFlag(
    subscription: SubscriptionDocument | null,
  ): Promise<SubscriptionDocument | null> {
    if (!subscription || !subscription.subscription_expired_flag) {
      return subscription;
    }

    // Check if flag was set more than 1 day ago
    if (subscription.subscription_expired_flag_set_at) {
      const oneDayAgo = new Date();
      oneDayAgo.setDate(oneDayAgo.getDate() - 1);

      if (subscription.subscription_expired_flag_set_at < oneDayAgo) {
        // More than 1 day has passed, reset the flag
        subscription.subscription_expired_flag = false;
        subscription.subscription_expired_flag_set_at = undefined;
        await subscription.save();

        return subscription;
      }
    }

    return subscription;
  }

  /**
   * Create vendor business profile during registration
   * @param userId - User ID
   * @param businessProfileData - Business profile data including documents
   * @returns Created business profile
   */
  async createBusinessProfileForRegistration(
    userId: string,
    businessProfileData: {
      business_name: string;
      business_license_number?: string;
      service_categories: string[];
      other_service_description?: string;
      service_zip_codes?: string[];
      base_zip_code?: string;
      address?: string;
      business_documents?: any[];
      /** Public registration only; omitted for admin-created vendors */
      referred_by?: string;
    },
  ): Promise<any> {
    const {
      business_name,
      business_license_number: rawLicenseNumber,
      service_categories: rawServiceCategories,
      other_service_description: rawOtherServiceDescription,
      service_zip_codes,
      address,
      business_documents,
    } = businessProfileData;

    // Normalize: empty/whitespace license number -> undefined so we don't save "" (avoids unique index conflict for multiple OTHER-only vendors)
    const business_license_number =
      rawLicenseNumber &&
      typeof rawLicenseNumber === "string" &&
      rawLicenseNumber.trim().length > 0
        ? rawLicenseNumber.trim()
        : undefined;

    const service_categories = normalizeServiceCategories(
      rawServiceCategories || [],
    );

    const other_service_description = this.resolveOtherServiceDescription(
      service_categories,
      rawOtherServiceDescription,
    );

    // Check if business license number already exists only when a non-empty value is provided (e.g. for license-required categories).
    const hasLicenseNumber =
      business_license_number &&
      typeof business_license_number === "string" &&
      business_license_number.trim().length > 0;
    if (hasLicenseNumber) {
      const existingVendor = await this.vendorModel
        .findOne({
          business_license_number: business_license_number.trim(),
          user_id: { $ne: new Types.ObjectId(userId) },
        })
        .exec();
      if (existingVendor) {
        throw new ConflictException(
          "Business license number already registered. Please use another license number.",
        );
      }
    }

    // Process business documents
    const processedDocuments = business_documents
      ? business_documents.map((doc) => {
          // Validate document type
          if (
            !Object.values(DocumentTypeEnum).includes(
              doc.documentType as DocumentTypeEnum,
            )
          ) {
            throw new BadRequestException(
              `Invalid document type: ${doc.documentType}. Valid types are: ${Object.values(DocumentTypeEnum).join(", ")}`,
            );
          }

          return {
            document_type: doc.documentType as DocumentTypeEnum,
            file_name: doc.fileName,
            file_url: doc.fileUrl,
            file_size: doc.fileSize,
            mime_type: doc.mimeType,
            uploaded_at: new Date(),
            description: doc.description || undefined,
          };
        })
      : [];

    // Normalize service zip codes: they can be omitted when base_zip_code is used
    const normalizedServiceZips = (
      service_zip_codes && Array.isArray(service_zip_codes)
        ? service_zip_codes
        : []
    ).filter((z) => typeof z === "string" && z.trim().length > 0);

    // Create new vendor profile (omit business_license_number when empty to avoid unique index issues with null)
    const vendorPayload: Record<string, unknown> = {
      user_id: new Types.ObjectId(userId),
      business_name,
      service_categories,
      service_zip_codes: normalizedServiceZips,
      address,
      service_area: normalizedServiceZips.map((zip) => ({ zip_code: zip })),
      business_documents: processedDocuments,
    };
    if (other_service_description) {
      vendorPayload.other_service_description = other_service_description;
    }
    if (businessProfileData.base_zip_code) {
      vendorPayload["base_zip_code"] = businessProfileData.base_zip_code;
    }
    if (business_license_number != null && business_license_number !== "") {
      vendorPayload.business_license_number = business_license_number;
    }
    if (businessProfileData.referred_by) {
      vendorPayload.referred_by = businessProfileData.referred_by;
    }
    const vendor = new this.vendorModel(vendorPayload);

    const savedVendor = await vendor.save();

    return {
      message: "Business profile created successfully",
      business_profile: {
        id: savedVendor._id,
        business_name: savedVendor.business_name,
        business_license_number: savedVendor.business_license_number,
        service_categories: savedVendor.service_categories,
        other_service_description: savedVendor.other_service_description,
        service_zip_codes: savedVendor.service_zip_codes,
        base_zip_code: (savedVendor as any).base_zip_code,
        address: savedVendor.address,
        status: savedVendor.status,
        has_business_profile: true,
        business_documents: savedVendor.business_documents,
        referred_by: savedVendor.referred_by,
      },
    };
  }

  /**
   * Update vendor business profile with documents
   * @param businessProfileData - Business profile data including documents and email
   * @returns Updated business profile
   */
  async addBusinessProfile(
    businessProfileData: BusinessProfileDto,
  ): Promise<any> {
    const {
      email,
      business_name,
      business_license_number,
      service_categories: rawCategories,
      other_service_description: rawOtherServiceDescription,
      service_zip_codes,
      address,
      business_documents,
    } = businessProfileData;
    const service_categories = normalizeServiceCategories(rawCategories || []);
    const other_service_description = this.resolveOtherServiceDescription(
      service_categories,
      rawOtherServiceDescription,
    );

    // Find the user by email
    const user = await this.userModel.findOne({ email });
    if (!user) {
      throw new NotFoundException("User not found");
    }

    // Check if business license number already exists only when a non-empty value is provided.
    const hasLicenseNumber =
      business_license_number &&
      typeof business_license_number === "string" &&
      business_license_number.trim().length > 0;
    if (hasLicenseNumber) {
      const existingVendor = await this.vendorModel
        .findOne({
          business_license_number: business_license_number.trim(),
          user_id: { $ne: user._id },
        })
        .exec();
      if (existingVendor) {
        throw new ConflictException(
          "Business license number already registered. Please use another license number.",
        );
      }
    }

    // Find existing vendor profile or create new one
    let vendor = await this.vendorModel.findOne({ user_id: user._id }).exec();

    if (!vendor) {
      // Create new vendor profile
      vendor = new this.vendorModel({
        user_id: user._id,
        business_name,
        business_license_number,
        service_categories,
        other_service_description,
        service_zip_codes,
        address,
        service_area: service_zip_codes.map((zip) => ({ zip_code: zip })),
        business_documents: business_documents
          ? business_documents.map((doc) => ({
              document_type: doc.documentType,
              file_name: doc.fileName,
              file_url: doc.fileUrl,
              file_size: doc.fileSize,
              mime_type: doc.mimeType,
              uploaded_at: new Date(),
              description: doc.description || undefined,
            }))
          : [],
        base_zip_code: (service_zip_codes && service_zip_codes[0]) || undefined,
      });
    } else {
      // Update existing vendor profile
      vendor.business_name = business_name;
      vendor.business_license_number = business_license_number;
      vendor.service_categories = service_categories;
      vendor.other_service_description = other_service_description;
      vendor.service_zip_codes = service_zip_codes;
      if (address) {
        vendor.address = address;
      }

      // Update service area from zip codes
      vendor.service_area = service_zip_codes.map((zip) => ({ zip_code: zip }));
      if (!vendor.base_zip_code && service_zip_codes?.length) {
        vendor.base_zip_code = service_zip_codes[0];
      }

      // Handle business documents if provided
      if (business_documents && business_documents.length > 0) {
        // Clear existing documents and add new ones
        vendor.business_documents = business_documents.map((doc) => ({
          document_type: doc.documentType,
          file_name: doc.fileName,
          file_url: doc.fileUrl,
          file_size: doc.fileSize,
          mime_type: doc.mimeType,
          uploaded_at: new Date(),
          description: doc.description || undefined,
        }));
      }
    }

    await vendor.save();

    return {
      message: "Business profile updated successfully",
      business_profile: {
        id: vendor._id,
        business_name: vendor.business_name,
        business_license_number: vendor.business_license_number,
        service_categories: vendor.service_categories,
        other_service_description: vendor.other_service_description,
        service_zip_codes: vendor.service_zip_codes,
        base_zip_code: (vendor as any).base_zip_code,
        address: vendor.address,
        status: vendor.status,
        has_business_profile: true,
        business_documents: vendor.business_documents,
      },
    };
  }

  /**
   * Update vendor profile (self-update)
   * @param userId - User ID
   * @param updateData - Update data
   * @returns Updated vendor profile
   */
  async updateVendorProfile(
    userId: string,
    updateData: UpdateVendorProfileDto,
  ): Promise<any> {
    try {
      // Validate user ID
      if (!userId || userId.trim() === "") {
        throw new BadRequestException("User ID is required");
      }

      // Validate update data
      if (!updateData || Object.keys(updateData).length === 0) {
        throw new BadRequestException("Update data is required");
      }

      // Check if user exists
      const existingUser = await this.userModel
        .findOne({
          _id: new Types.ObjectId(userId),
          role: RoleEnum.VENDOR,
        })
        .exec();

      if (!existingUser) {
        throw new NotFoundException("Vendor user not found");
      }

      // Check for email uniqueness if email is being updated
      if (updateData.email && updateData.email !== existingUser.email) {
        const emailExists = await this.userModel
          .findOne({
            email: updateData.email,
            _id: { $ne: new Types.ObjectId(userId) },
          })
          .exec();

        if (emailExists) {
          throw new BadRequestException(
            "Email already exists. Please use a different email address.",
          );
        }
      }

      // Check for business license uniqueness only when a non-empty license number is being set
      const hasLicenseNumber =
        updateData.business_license_number &&
        typeof updateData.business_license_number === "string" &&
        updateData.business_license_number.trim().length > 0;
      if (hasLicenseNumber) {
        const existingVendor = await this.vendorModel
          .findOne({
            business_license_number: updateData.business_license_number.trim(),
            user_id: { $ne: new Types.ObjectId(userId) },
          })
          .exec();

        if (existingVendor) {
          throw new BadRequestException(
            "Business license number already exists. Please use a different license number.",
          );
        }
      }

      // Separate user and vendor fields
      const userFields: any = {};
      if (updateData.first_name !== undefined)
        userFields.first_name = updateData.first_name;
      if (updateData.last_name !== undefined)
        userFields.last_name = updateData.last_name;
      if (updateData.phone_number !== undefined)
        userFields.phone_number = updateData.phone_number;
      if (updateData.email !== undefined) userFields.email = updateData.email;
      if (updateData.country_code !== undefined)
        userFields.country_code = updateData.country_code;
      if (updateData.address !== undefined)
        userFields.address = updateData.address;
      if (updateData.profile_pic !== undefined)
        userFields.profile_pic = updateData.profile_pic;

      const vendorFields: any = {};
      if (updateData.business_name !== undefined)
        vendorFields.business_name = updateData.business_name;
      if (updateData.business_license_number !== undefined)
        vendorFields.business_license_number =
          updateData.business_license_number;
      if (updateData.service_categories !== undefined)
        vendorFields.service_categories = normalizeServiceCategories(
          updateData.service_categories,
        );
      if (
        updateData.service_categories !== undefined ||
        updateData.other_service_description !== undefined
      ) {
        const categories =
          vendorFields.service_categories ||
          (
            await this.vendorModel
              .findOne({ user_id: new Types.ObjectId(userId) })
              .lean()
              .exec()
          )?.service_categories ||
          [];

        vendorFields.other_service_description =
          this.resolveOtherServiceDescription(
            categories,
            updateData.other_service_description,
          );
      }
      if (updateData.service_zip_codes !== undefined) {
        vendorFields.service_zip_codes = updateData.service_zip_codes;
        vendorFields.service_area = updateData.service_zip_codes.map((zip) => ({
          zip_code: zip,
        }));
      }
      if (updateData.base_zip_code !== undefined) {
        vendorFields.base_zip_code = updateData.base_zip_code;
      }
      if (updateData.business_address !== undefined)
        vendorFields.address = updateData.business_address;

      // Update user if user fields are provided
      if (Object.keys(userFields).length > 0) {
        await this.userModel
          .findByIdAndUpdate(
            new Types.ObjectId(userId),
            { ...userFields, updated_at: new Date() },
            { runValidators: true },
          )
          .exec();
      }

      // Update vendor if vendor fields are provided
      let updatedVendor = null;
      if (Object.keys(vendorFields).length > 0) {
        updatedVendor = await this.vendorModel
          .findOneAndUpdate(
            { user_id: new Types.ObjectId(userId) },
            { ...vendorFields, updated_at: new Date() },
            { new: true, runValidators: true },
          )
          .exec();

        if (!updatedVendor) {
          throw new BadRequestException("Failed to update vendor profile");
        }
      } else {
        // Get existing vendor if no vendor fields to update
        updatedVendor = await this.vendorModel
          .findOne({ user_id: new Types.ObjectId(userId) })
          .exec();
      }

      if (!updatedVendor) {
        throw new NotFoundException("Vendor profile not found");
      }

      // Get updated user data
      const updatedUser = await this.userModel
        .findById(new Types.ObjectId(userId))
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!updatedUser) {
        throw new BadRequestException("Failed to retrieve updated user data");
      }

      return {
        message: "Vendor profile updated successfully",
        vendor: {
          user: {
            id: updatedUser._id.toString(),
            email: updatedUser.email,
            first_name: updatedUser.first_name,
            last_name: updatedUser.last_name,
            phone_number: updatedUser.phone_number,
            country_code: updatedUser.country_code,
            address: updatedUser.address,
            profile_pic: updatedUser.profile_pic,
            status: updatedUser.status,
            is_email_verified: updatedUser.is_email_verified,
            created_at: updatedUser.created_at,
            updated_at: updatedUser.updated_at,
          },
          business_profile: {
            id: updatedVendor._id.toString(),
            business_name: updatedVendor.business_name,
            business_license_number: updatedVendor.business_license_number,
            service_categories: updatedVendor.service_categories,
            other_service_description: updatedVendor.other_service_description,
            service_zip_codes: updatedVendor.service_zip_codes,
            address: updatedVendor.address,
            status: updatedVendor.status,
            business_documents: updatedVendor.business_documents,
            created_at: updatedVendor.created_at,
            updated_at: updatedVendor.updated_at,
          },
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ConflictException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid user ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException("Invalid update data provided");
      }

      throw new BadRequestException(
        "Failed to update vendor profile. Please try again.",
      );
    }
  }

  /**
   * Update vendor business documents
   * @param userId - User ID
   * @param updateData - Business documents update data
   * @returns Updated vendor profile with documents
   */
  async updateBusinessDocuments(
    userId: string,
    updateData: UpdateBusinessDocumentsDto,
  ): Promise<any> {
    try {
      // Validate user ID
      if (!userId || userId.trim() === "") {
        throw new BadRequestException("User ID is required");
      }

      // Validate update data
      if (
        !updateData ||
        !updateData.business_documents ||
        updateData.business_documents.length === 0
      ) {
        throw new BadRequestException("Business documents are required");
      }

      // Check if user exists
      const existingUser = await this.userModel
        .findOne({
          _id: new Types.ObjectId(userId),
          role: RoleEnum.VENDOR,
        })
        .exec();

      if (!existingUser) {
        throw new NotFoundException("Vendor user not found");
      }

      // Check if vendor profile exists
      const existingVendor = await this.vendorModel
        .findOne({ user_id: new Types.ObjectId(userId) })
        .exec();

      if (!existingVendor) {
        throw new NotFoundException("Vendor profile not found");
      }

      // Validate and process business documents
      const processedDocuments = updateData.business_documents.map((doc) => {
        // Validate document type
        if (!Object.values(DocumentTypeEnum).includes(doc.document_type)) {
          throw new BadRequestException(
            `Invalid document type: ${doc.document_type}. Valid types are: ${Object.values(DocumentTypeEnum).join(", ")}`,
          );
        }

        return {
          document_type: doc.document_type,
          file_name: doc.file_name,
          file_url: doc.file_url,
          file_size: doc.file_size,
          mime_type: doc.mime_type,
          uploaded_at: new Date(),
          description: doc.description || undefined,
        };
      });

      // Update vendor with new business documents
      const updatedVendor = await this.vendorModel
        .findOneAndUpdate(
          { user_id: new Types.ObjectId(userId) },
          {
            business_documents: processedDocuments,
            updated_at: new Date(),
          },
          { new: true, runValidators: true },
        )
        .exec();

      if (!updatedVendor) {
        throw new BadRequestException("Failed to update business documents");
      }

      // Get updated user data
      const updatedUser = await this.userModel
        .findById(new Types.ObjectId(userId))
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!updatedUser) {
        throw new BadRequestException("Failed to retrieve updated user data");
      }

      return {
        message: "Business documents updated successfully",
        vendor: {
          user: {
            id: updatedUser._id.toString(),
            email: updatedUser.email,
            first_name: updatedUser.first_name,
            last_name: updatedUser.last_name,
            phone_number: updatedUser.phone_number,
            country_code: updatedUser.country_code,
            address: updatedUser.address,
            profile_pic: updatedUser.profile_pic,
            status: updatedUser.status,
            is_email_verified: updatedUser.is_email_verified,
            created_at: updatedUser.created_at,
            updated_at: updatedUser.updated_at,
          },
          business_profile: {
            id: updatedVendor._id.toString(),
            business_name: updatedVendor.business_name,
            business_license_number: updatedVendor.business_license_number,
            service_categories: updatedVendor.service_categories,
            service_zip_codes: updatedVendor.service_zip_codes,
            address: updatedVendor.address,
            status: updatedVendor.status,
            business_documents: updatedVendor.business_documents,
            created_at: updatedVendor.created_at,
            updated_at: updatedVendor.updated_at,
          },
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid user ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException(
          "Invalid business documents data provided",
        );
      }

      throw new BadRequestException(
        "Failed to update business documents. Please try again.",
      );
    }
  }

  /**
   * Remove vendor business documents
   * @param userId - User ID
   * @param removeData - Business documents removal data
   * @returns Updated vendor profile with remaining documents
   */
  async removeBusinessDocuments(
    userId: string,
    removeData: RemoveBusinessDocumentsDto,
  ): Promise<any> {
    try {
      // Validate user ID
      if (!userId || userId.trim() === "") {
        throw new BadRequestException("User ID is required");
      }

      // Validate remove data
      if (
        !removeData ||
        !removeData.document_types ||
        removeData.document_types.length === 0
      ) {
        throw new BadRequestException("Document types are required");
      }

      // Check if user exists
      const existingUser = await this.userModel
        .findOne({
          _id: new Types.ObjectId(userId),
          role: RoleEnum.VENDOR,
        })
        .exec();

      if (!existingUser) {
        throw new NotFoundException("Vendor user not found");
      }

      // Check if vendor profile exists
      const existingVendor = await this.vendorModel
        .findOne({ user_id: new Types.ObjectId(userId) })
        .exec();

      if (!existingVendor) {
        throw new NotFoundException("Vendor profile not found");
      }

      // Validate document types
      const invalidTypes = removeData.document_types.filter(
        (type) => !Object.values(DocumentTypeEnum).includes(type),
      );

      if (invalidTypes.length > 0) {
        throw new BadRequestException(
          `Invalid document type(s): ${invalidTypes.join(", ")}. Valid types are: ${Object.values(DocumentTypeEnum).join(", ")}`,
        );
      }

      // Get current business documents
      const currentDocuments = existingVendor.business_documents || [];

      if (currentDocuments.length === 0) {
        throw new BadRequestException("No business documents found to remove");
      }

      // Filter out documents with the specified types
      const remainingDocuments = currentDocuments.filter(
        (doc) => !removeData.document_types.includes(doc.document_type),
      );

      // Check if any documents were actually removed
      if (remainingDocuments.length === currentDocuments.length) {
        throw new BadRequestException(
          "No documents found with the specified types",
        );
      }

      // Update vendor with remaining documents
      const updatedVendor = await this.vendorModel
        .findOneAndUpdate(
          { user_id: new Types.ObjectId(userId) },
          {
            business_documents: remainingDocuments,
            updated_at: new Date(),
          },
          { new: true, runValidators: true },
        )
        .exec();

      if (!updatedVendor) {
        throw new BadRequestException("Failed to remove business documents");
      }

      // Get updated user data
      const updatedUser = await this.userModel
        .findById(new Types.ObjectId(userId))
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!updatedUser) {
        throw new BadRequestException("Failed to retrieve updated user data");
      }

      return {
        message: "Business documents removed successfully",
        vendor: {
          user: {
            id: updatedUser._id.toString(),
            email: updatedUser.email,
            first_name: updatedUser.first_name,
            last_name: updatedUser.last_name,
            phone_number: updatedUser.phone_number,
            country_code: updatedUser.country_code,
            address: updatedUser.address,
            profile_pic: updatedUser.profile_pic,
            status: updatedUser.status,
            is_email_verified: updatedUser.is_email_verified,
            created_at: updatedUser.created_at,
            updated_at: updatedUser.updated_at,
          },
          business_profile: {
            id: updatedVendor._id.toString(),
            business_name: updatedVendor.business_name,
            business_license_number: updatedVendor.business_license_number,
            service_categories: updatedVendor.service_categories,
            service_zip_codes: updatedVendor.service_zip_codes,
            address: updatedVendor.address,
            status: updatedVendor.status,
            business_documents: updatedVendor.business_documents,
            created_at: updatedVendor.created_at,
            updated_at: updatedVendor.updated_at,
          },
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid user ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException(
          "Invalid business documents removal data provided",
        );
      }

      throw new BadRequestException(
        "Failed to remove business documents. Please try again.",
      );
    }
  }

  /**
   * Get vendor business profile
   * @param userId - User ID
   * @returns Business profile data with user profile
   */
  async getBusinessProfile(userId: string): Promise<any> {
    const vendor = await this.vendorModel
      .findOne({ user_id: new Types.ObjectId(userId) })
      .exec();
    if (!vendor) {
      throw new NotFoundException("Vendor profile not found");
    }

    // Get user profile
    const user = await this.userModel
      .findById(userId)
      .select("-password")
      .exec();

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const hasServiceArea =
      vendor.service_zip_codes.length > 0 || !!vendor.base_zip_code?.trim();
    const hasBusinessProfile =
      vendor.business_name &&
      vendor.service_categories.length > 0 &&
      hasServiceArea;

    return {
      profile: {
        id: user._id.toString(),
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
        status: user.status,
        phone_number: user.phone_number,
        country_code: user.country_code,
        address: user.address,
        profile_pic: user.profile_pic,
        is_email_verified: user.is_email_verified,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
      business_profile: {
        id: vendor._id,
        business_name: vendor.business_name,
        business_license_number: vendor.business_license_number,
        service_categories: vendor.service_categories,
        other_service_description: vendor.other_service_description,
        service_zip_codes: vendor.service_zip_codes,
        base_zip_code: (vendor as any).base_zip_code,
        address: vendor.address,
        status: vendor.status,
        has_business_profile: hasBusinessProfile,
        business_documents: vendor.business_documents,
      },
    };
  }

  /**
   * Get all vendors with business details for admin with pagination, search, sorting, and filtering
   * @param queryParams - Query parameters for filtering and pagination
   * @returns Paginated list of vendors with business details
   */
  async getAllVendorsForAdmin(
    queryParams: VendorListDto,
  ): Promise<VendorListResponseDto> {
    try {
      const {
        page = 1,
        limit = 10,
        search,
        sort_by = "created_at",
        sort_order = "desc",
        business_status,
        status: statusAlias,
        user_status,
        service_category,
        zip_code,
        subscription_plan_type,
        subscription_status,
      } = queryParams;
      const businessStatusFilter = business_status ?? statusAlias;

      // Build filter query
      const filter: any = {};

      // Add search filter - search in business_name, email, first_name, last_name, business_license_number
      if (search && search.trim()) {
        const searchRegex = { $regex: search.trim(), $options: "i" };

        // Get user IDs that match the search criteria
        const matchingUsers = await this.userModel
          .find({
            $or: [
              { email: searchRegex },
              { first_name: searchRegex },
              { last_name: searchRegex },
            ],
          })
          .select("_id")
          .exec();

        const userIds = matchingUsers.map((user) => user._id);

        filter.$or = [
          { business_name: searchRegex },
          { business_license_number: searchRegex },
          { user_id: { $in: userIds } },
        ];
      }

      // Add business status filter (vendor approval status); accept either business_status or status
      if (businessStatusFilter) {
        filter.status = businessStatusFilter;
      } else {
        // Default behavior: hide vendors pending verification
        filter.status = { $ne: VendorStatusEnum.PENDING };
      }

      // Add service category filter
      if (service_category && service_category.trim()) {
        filter.service_categories = {
          $in: expandServiceCategoryForFilter(service_category.trim()),
        };
      }

      // Add zip code filter
      if (zip_code && zip_code.trim()) {
        filter.service_zip_codes = { $in: [zip_code.trim()] };
      }

      const createdAtFilter = buildCreatedAtFilter(queryParams);
      if (createdAtFilter) {
        filter.created_at = createdAtFilter;
      }

      // Restrict by user_status and/or subscription so total count matches the list
      let allowedUserIds: Types.ObjectId[] | null = null;
      if (user_status) {
        const userIdsWithStatus = await this.userModel
          .find({ status: user_status })
          .distinct("_id")
          .exec();
        allowedUserIds = userIdsWithStatus as unknown as Types.ObjectId[];
      }
      if (subscription_plan_type || subscription_status) {
        let subscriptionUserIds: Types.ObjectId[];
        if (subscription_status && subscription_plan_type) {
          const priceIds = await this.planModel
            .find({ type: subscription_plan_type })
            .distinct("price_id")
            .exec();
          const byStatus = await this.subscriptionModel
            .distinct("user_id", { status: subscription_status })
            .exec();
          const byPlan = await this.subscriptionModel
            .distinct("user_id", { price_id: { $in: priceIds } })
            .exec();
          const byStatusSet = new Set(byStatus.map((id: any) => id.toString()));
          subscriptionUserIds = byPlan.filter((id: any) =>
            byStatusSet.has(id.toString()),
          ) as unknown as Types.ObjectId[];
        } else if (subscription_status) {
          subscriptionUserIds = (await this.subscriptionModel
            .distinct("user_id", { status: subscription_status })
            .exec()) as unknown as Types.ObjectId[];
        } else {
          const priceIds = await this.planModel
            .find({ type: subscription_plan_type! })
            .distinct("price_id")
            .exec();
          subscriptionUserIds = (await this.subscriptionModel
            .distinct("user_id", { price_id: { $in: priceIds } })
            .exec()) as unknown as Types.ObjectId[];
        }
        const subSet = new Set(subscriptionUserIds.map((id) => id.toString()));
        allowedUserIds =
          allowedUserIds === null
            ? subscriptionUserIds
            : allowedUserIds.filter((id) => subSet.has(id.toString()));
      }
      if (allowedUserIds !== null && allowedUserIds.length > 0) {
        filter.user_id = { $in: allowedUserIds };
      } else if (allowedUserIds !== null && allowedUserIds.length === 0) {
        // No users match; return empty result and total 0
        return {
          vendors: [],
          total: 0,
          page,
          limit,
          total_pages: 0,
          has_next: false,
          has_prev: false,
        };
      }

      // Calculate pagination
      const skip = (page - 1) * limit;

      // Build sort object
      const sort: any = {};
      sort[sort_by] = sort_order === "asc" ? 1 : -1;
      // Tie-breaker: without it, vendors sharing a value (e.g. the same business
      // name) can come back in a different order per page and repeat across pages.
      if (sort_by !== "_id") sort._id = sort[sort_by];

      // Page query and total count run in parallel (user_status/subscription already in filter)
      const [vendors, countResult] = await Promise.all([
        this.vendorModel
          .find(filter)
          .populate({
            path: "user_id",
            select:
              "email first_name last_name phone_number country_code address zip_code profile_pic status suspension_reason",
          })
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .exec(),
        // Total: only vendors that have an existing user (so total matches list length after filtering null user_id)
        this.vendorModel
          .aggregate([
            { $match: filter },
            {
              $lookup: {
                from: "users",
                localField: "user_id",
                foreignField: "_id",
                as: "_user",
              },
            },
            { $match: { "_user.0": { $exists: true } } },
            { $count: "total" },
          ])
          .exec(),
      ]);

      const filteredVendors = vendors.filter(
        (vendor) => vendor.user_id !== null,
      ) as typeof vendors;
      const total =
        countResult.length > 0 && countResult[0].total != null
          ? countResult[0].total
          : 0;

      // Get vendor user IDs for subscription lookup
      const vendorUserIds = filteredVendors.map(
        (vendor) => (vendor.user_id as any)._id,
      );

      // Get subscriptions for these vendors
      let subscriptions = await this.subscriptionModel
        .find({ user_id: { $in: vendorUserIds } })
        .exec();

      // Check and auto-reset expired flags if more than 1 day has passed (in parallel)
      subscriptions = (await Promise.all(
        subscriptions.map(async (sub) =>
          (await this.checkAndResetExpiredFlag(sub)) ?? sub,
        ),
      )) as typeof subscriptions;

      // Get plans for subscription details: only the fields the response uses
      const planIds = [
        ...new Set(subscriptions.map((sub) => sub.price_id).filter(Boolean)),
      ];
      const plans = planIds.length
        ? await this.planModel
            .find({ price_id: { $in: planIds } })
            .select("_id name type description recurring_interval price_id")
            .lean()
            .exec()
        : [];

      // Create a map for quick lookup
      const subscriptionMap = new Map();
      const planMap = new Map();

      subscriptions.forEach((sub) => {
        subscriptionMap.set(sub.user_id.toString(), sub);
      });

      plans.forEach((plan) => {
        planMap.set(plan.price_id, plan);
      });

      // Subscription filters are already applied in the DB via filter.user_id when set
      const finalFilteredVendors = filteredVendors;

      // Transform vendors to response format
      const vendorsWithDetails = finalFilteredVendors.map((vendor) => {
        const user = vendor.user_id as any; // Type assertion for populated user
        const userIdStr = user._id.toString();
        const subscription = subscriptionMap.get(userIdStr);
        let subscriptionData = undefined;

        if (subscription) {
          const plan = planMap.get(subscription.price_id);
          subscriptionData = {
            id: subscription._id.toString(),
            sub_id: subscription.sub_id,
            status: subscription.status,
            type: subscription.type,
            price: subscription.price,
            currency: subscription.currency,
            current_period_start: subscription.current_period_start,
            current_period_end: subscription.current_period_end,
            cancel_at_period_end: subscription.cancel_at_period_end,
            subscription_expired_flag:
              subscription.subscription_expired_flag || false,
            plan: plan
              ? {
                  id: plan._id.toString(),
                  name: plan.name,
                  type: plan.type,
                  description: plan.description,
                  billing_cycle: plan.recurring_interval,
                }
              : undefined,
          };
        }

        return {
          id: vendor._id.toString(),
          user_id: user._id.toString(),
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          phone: user.phone_number
            ? `${user.country_code}${user.phone_number}`
            : undefined,
          user_address: user.address,
          profile_pic: user.profile_pic,
          user_status: user.status,
          suspension_reason: user.suspension_reason,
          business_name: vendor.business_name,
          business_license_number: vendor.business_license_number,
          service_categories: vendor.service_categories,
          other_service_description: vendor.other_service_description,
          service_zip_codes: vendor.service_zip_codes,
          base_zip_code: (vendor as any).base_zip_code,
          address: vendor.address, // Business address from vendor schema
          referred_by: vendor.referred_by,
          business_status: vendor.status,
          rejection_note: vendor.rejection_note,
          business_documents: vendor.business_documents,
          rating: vendor.rating,
          created_at: vendor.created_at,
          updated_at: vendor.updated_at,
          subscription: subscriptionData,
        };
      });

      // Calculate pagination metadata
      const total_pages = Math.ceil(total / limit);
      const has_next = page < total_pages;
      const has_prev = page > 1;

      return {
        vendors: vendorsWithDetails,
        total,
        page,
        limit,
        total_pages,
        has_next,
        has_prev,
      };
    } catch (error) {
      throw new BadRequestException(
        `Failed to retrieve vendors: ${error.message}`,
      );
    }
  }

  /**
   * Update vendor status by admin
   * @param vendorId - Vendor ID
   * @param statusUpdateData - Status update data
   * @returns Updated vendor profile
   */
  async approveRejectVendor(
    vendorId: string,
    statusUpdateData: ApproveRejectVendorDto,
  ): Promise<any> {
    const { status, note } = statusUpdateData;

    // Find the vendor
    const vendor = await this.vendorModel
      .findById(vendorId)
      .populate(
        "user_id",
        "email first_name last_name phone_number country_code status suspension_reason",
      )
      .exec();

    if (!vendor) {
      throw new NotFoundException("Vendor not found");
    }

    // Validate note requirement for rejected and suspended statuses
    if (
      (status === VendorStatusEnum.REJECTED ||
        status === VendorStatusEnum.SUSPENDED) &&
      (!note || note.trim() === "")
    ) {
      throw new BadRequestException(
        `${status.toLowerCase()} note is required when setting vendor status to ${status}`,
      );
    }

    // Validate status transitions
    this.validateStatusTransition(vendor.status, status);

    // Update vendor status
    vendor.status = status;

    // Handle note field based on status
    if (
      status === VendorStatusEnum.REJECTED ||
      status === VendorStatusEnum.SUSPENDED
    ) {
      vendor.rejection_note = note;
    } else {
      vendor.rejection_note = undefined; // Clear note for approved/pending statuses
    }

    await vendor.save();

    // Create subscription when vendor is approved
    if (status === VendorStatusEnum.VERIFIED) {
      try {
        await this.subscriptionService.createTemporarySubscription(
          vendor.user_id.toString(),
          "vendor",
        );
      } catch (error) {
        console.error(
          "Failed to create subscription for approved vendor:",
          error,
        );
        // Continue with approval even if subscription creation fails
      }
    }

    // Send email and in-app notifications based on status change
    try {
      const user = vendor.user_id as any; // Type assertion for populated user
      const userName = `${user.first_name} ${user.last_name}`;
      const vendorId = vendor._id.toString();
      const userId = user._id.toString();

      if (status === VendorStatusEnum.VERIFIED) {
        // Send approval email
        await this.emailService.sendVendorApprovalEmail({
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          businessName: vendor.business_name,
          businessLicenseNumber: vendor.business_license_number,
          serviceCategories: vendor.service_categories.join(", "),
        });

        // Send in-app notification to vendor
        try {
          await this.notificationService.notifyVendorApproval(
            vendorId,
            userId,
            vendor.business_name,
            userName,
            user.email,
          );
        } catch (notificationError) {
          console.error(
            "Failed to send vendor approval notification:",
            notificationError,
          );
        }
      } else if (status === VendorStatusEnum.REJECTED) {
        // Send rejection email
        await this.emailService.sendVendorRejectionEmail({
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          businessName: vendor.business_name,
          businessLicenseNumber: vendor.business_license_number,
          rejectionReason: note || "Application did not meet our requirements",
        });

        // Send in-app notification to vendor
        try {
          await this.notificationService.notifyVendorRejection(
            vendorId,
            userId,
            vendor.business_name,
            userName,
            user.email,
            note || "Application did not meet our requirements",
          );
        } catch (notificationError) {
          console.error(
            "Failed to send vendor rejection notification:",
            notificationError,
          );
        }
      } else if (
        status === VendorStatusEnum.PENDING &&
        note &&
        note.trim() !== ""
      ) {
        // Info request: PENDING status with a note means admin is requesting more info
        // Send in-app notification to vendor
        try {
          await this.notificationService.notifyVendorInfoRequest(
            vendorId,
            userId,
            vendor.business_name,
            userName,
            user.email,
            note,
          );
        } catch (notificationError) {
          console.error(
            "Failed to send vendor info request notification:",
            notificationError,
          );
        }
      }
    } catch (emailError) {
      // Log email error but don't fail the status update
      console.error(
        "Failed to send vendor status notification email:",
        emailError,
      );
    }

    // Return updated vendor with user details
    const updatedVendor = await this.vendorModel
      .findById(vendorId)
      .populate(
        "user_id",
        "email first_name last_name phone_number country_code status suspension_reason",
      )
      .exec();

    const user = updatedVendor.user_id as any; // Type assertion for populated user
    const vendorWithDetails = {
      id: updatedVendor._id.toString(),
      user_id: user._id.toString(),
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      phone: user.phone_number
        ? `${user.country_code}${user.phone_number}`
        : undefined,
      user_status: user.status,
      suspension_reason: user.suspension_reason,
      business_name: updatedVendor.business_name,
      business_license_number: updatedVendor.business_license_number,
      service_categories: updatedVendor.service_categories,
      service_zip_codes: updatedVendor.service_zip_codes,
      address: updatedVendor.address,
      status: updatedVendor.status,
      rejection_note: updatedVendor.rejection_note,
      business_documents: updatedVendor.business_documents,
      rating: updatedVendor.rating,
      created_at: updatedVendor.created_at,
      updated_at: updatedVendor.updated_at,
    };

    // Generate dynamic success message based on status change
    let successMessage = `Vendor status updated to ${status} successfully`;
    if (status === VendorStatusEnum.VERIFIED) {
      successMessage =
        "Vendor status updated to Active, vendor removed from pending queue, confirmation email sent";
    } else if (status === VendorStatusEnum.REJECTED) {
      successMessage =
        "Vendor status updated to Rejected, vendor removed from queue, rejection email sent with reason";
    }

    return {
      message: successMessage,
      vendor: vendorWithDetails,
    };
  }

  /**
   * Get vendor by ID with business details for admin
   * @param vendorId - Vendor ID
   * @returns Vendor with business details
   */
  async getVendorByIdForAdmin(vendorId: string): Promise<any> {
    try {
      const vendor = await this.vendorModel
        .findById(new Types.ObjectId(vendorId))
        .populate(
          "user_id",
          "email first_name last_name phone_number country_code address zip_code profile_pic status suspension_reason is_email_verified",
        )
        .exec();

      if (!vendor) {
        throw new NotFoundException("Vendor not found");
      }

      const user = vendor.user_id as any; // Type assertion for populated user

      // Get subscription for this vendor user
      let subscription = await this.subscriptionModel
        .findOne({ user_id: user._id })
        .exec();

      // Check and auto-reset expired flag if more than 1 day has passed
      if (subscription) {
        const updated = await this.checkAndResetExpiredFlag(subscription);
        if (updated) {
          subscription = updated as any;
        }
      }

      let subscriptionData = undefined;
      if (subscription) {
        // Get plan details
        const plan = await this.planModel
          .findOne({ price_id: subscription.price_id })
          .exec();

        subscriptionData = {
          id: subscription._id.toString(),
          sub_id: subscription.sub_id,
          status: subscription.status,
          type: subscription.type,
          price: subscription.price,
          currency: subscription.currency,
          current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end,
          cancel_at_period_end: subscription.cancel_at_period_end,
          plan: plan
            ? {
                id: plan._id.toString(),
                name: plan.name,
                type: plan.type,
                description: plan.description,
                billing_cycle: plan.recurring_interval,
              }
            : undefined,
        };
      }

      const vendorWithDetails = {
        id: vendor._id.toString(),
        user_id: user._id.toString(),
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone_number,
        country_code: user.country_code,
        user_address: user.address,
        profile_pic: user.profile_pic,
        user_status: user.status,
        suspension_reason: user.suspension_reason,
        is_email_verified: user.is_email_verified,
        business_name: vendor.business_name,
        business_license_number: vendor.business_license_number,
        service_categories: vendor.service_categories,
        other_service_description: vendor.other_service_description,
        service_zip_codes: vendor.service_zip_codes,
        base_zip_code: (vendor as any).base_zip_code,
        address: vendor.address, // Business address from vendor schema
        referred_by: vendor.referred_by,
        business_status: vendor.status,
        rejection_note: vendor.rejection_note,
        business_documents: vendor.business_documents,
        rating: vendor.rating,
        created_at: vendor.created_at,
        updated_at: vendor.updated_at,
        subscription: subscriptionData,
      };

      return {
        vendorWithDetails,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to retrieve vendor: ${error.message}`,
      );
    }
  }

  /**
   * Update vendor and user details by admin
   * @param vendorId - Vendor ID
   * @param updateData - Vendor and user update data
   * @returns Updated vendor profile with user details
   */
  async updateVendorByAdmin(
    vendorId: string,
    updateData: UpdateVendorByAdminDto,
  ): Promise<any> {
    try {
      // Validate vendor ID
      if (!vendorId || vendorId.trim() === "") {
        throw new BadRequestException("Vendor ID is required");
      }

      // Validate update data
      if (!updateData || Object.keys(updateData).length === 0) {
        throw new BadRequestException("Update data is required");
      }

      // Check if vendor exists
      const existingVendor = await this.vendorModel
        .findById(new Types.ObjectId(vendorId))
        .populate("user_id")
        .exec();

      if (!existingVendor) {
        throw new NotFoundException("Vendor not found");
      }

      const previousUser = existingVendor.user_id as any;

      // Check business license uniqueness when admin is setting/updating it (no DB unique index; enforced in app)
      if (
        updateData.business_license_number !== undefined &&
        updateData.business_license_number !== null &&
        typeof updateData.business_license_number === "string" &&
        updateData.business_license_number.trim().length > 0
      ) {
        const existingWithLicense = await this.vendorModel
          .findOne({
            business_license_number: updateData.business_license_number.trim(),
            _id: { $ne: existingVendor._id },
          })
          .exec();
        if (existingWithLicense) {
          throw new BadRequestException(
            "Business license number already exists. Please use a different license number.",
          );
        }
      }

      // Admin can edit email only when user has not verified their email yet
      let emailChangeVerificationToken: string | null = null;
      if (
        updateData.email !== undefined &&
        updateData.email.toLowerCase().trim() !==
          (previousUser?.email || "").toLowerCase()
      ) {
        if (previousUser?.is_email_verified) {
          throw new BadRequestException(
            "Email can only be changed for users who have not verified their email yet.",
          );
        }
        const newEmail = updateData.email.toLowerCase().trim();
        const existingUserWithEmail = await this.userModel
          .findOne({
            email: newEmail,
            _id: { $ne: previousUser._id },
          })
          .exec();
        if (existingUserWithEmail) {
          throw new ConflictException("Email address is already registered");
        }
        emailChangeVerificationToken =
          this.verificationTokenUtil.generateToken();
      }

      // Separate user and vendor fields - only include fields that are provided
      const userFields: any = {};
      if (updateData.email !== undefined) {
        userFields.email = updateData.email.toLowerCase().trim();
        if (emailChangeVerificationToken) {
          userFields.is_email_verified = false;
          userFields.email_verification_token = {
            token: emailChangeVerificationToken,
            created_at: new Date(),
          };
        }
      }
      if (updateData.first_name !== undefined)
        userFields.first_name = updateData.first_name;
      if (updateData.last_name !== undefined)
        userFields.last_name = updateData.last_name;
      if (updateData.phone_number !== undefined)
        userFields.phone_number = updateData.phone_number;
      if (updateData.country_code !== undefined)
        userFields.country_code = updateData.country_code;
      if (updateData.user_address !== undefined)
        userFields.address = updateData.user_address;
      if (updateData.profile_pic !== undefined)
        userFields.profile_pic = updateData.profile_pic;
      if (updateData.user_status !== undefined)
        userFields.status = updateData.user_status;
      if (updateData.suspension_reason !== undefined)
        userFields.suspension_reason = updateData.suspension_reason;

      // Handle soft delete for DELETED status
      if (updateData.user_status === UserStatusEnum.DELETED) {
        userFields.deleted_at = new Date();
        userFields.suspension_reason = null; // Clear suspension reason if status is DELETED
      } else if (updateData.user_status !== undefined) {
        userFields.deleted_at = null; // Clear deleted_at if status is not DELETED
      }

      // Handle suspension reason
      if (updateData.user_status === UserStatusEnum.SUSPENDED) {
        userFields.suspension_reason = updateData.suspension_reason;
      } else if (updateData.user_status !== undefined) {
        userFields.suspension_reason = null; // Clear suspension reason if status is not SUSPENDED
      }

      // Note: phone field is a convenience field that combines country_code + phone_number
      // It's not stored directly in the database, so we don't add it to userFields
      // The frontend should send country_code and phone_number separately if needed

      const vendorFields: any = {};
      if (updateData.business_name !== undefined)
        vendorFields.business_name = updateData.business_name;
      if (updateData.business_license_number !== undefined)
        vendorFields.business_license_number =
          updateData.business_license_number;
      if (updateData.service_categories !== undefined)
        vendorFields.service_categories = normalizeServiceCategories(
          updateData.service_categories,
        );
      if (
        updateData.service_categories !== undefined ||
        updateData.other_service_description !== undefined
      ) {
        const categories =
          vendorFields.service_categories ||
          (await this.vendorModel.findById(vendorId).lean().exec())
            ?.service_categories ||
          [];

        vendorFields.other_service_description =
          this.resolveOtherServiceDescription(
            categories,
            updateData.other_service_description,
          );
      }
      if (updateData.service_zip_codes !== undefined)
        vendorFields.service_zip_codes = updateData.service_zip_codes;
      if (updateData.base_zip_code !== undefined)
        vendorFields.base_zip_code = updateData.base_zip_code;
      if (updateData.address !== undefined)
        vendorFields.address = updateData.address;
      if (updateData.business_documents !== undefined)
        vendorFields.business_documents = updateData.business_documents;
      if (updateData.rating !== undefined)
        vendorFields.rating = updateData.rating;

      // Update user if user fields are provided
      if (Object.keys(userFields).length > 0) {
        const userId = previousUser._id;

        await this.userModel
          .findByIdAndUpdate(
            userId,
            { ...userFields, updated_at: new Date() },
            { runValidators: true },
          )
          .exec();

        // Send verification email to new address when admin changed email (unverified user only)
        if (emailChangeVerificationToken) {
          const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";
          const verificationUrl = `${backendUrl}/static/email-verification-page.html?token=${emailChangeVerificationToken}&role=${previousUser.role}`;
          try {
            await this.emailService.sendVerificationEmail({
              email: userFields.email,
              firstName: previousUser.first_name,
              lastName: previousUser.last_name,
              verificationToken: emailChangeVerificationToken,
              verificationUrl,
              role: previousUser.role,
            });
          } catch (error) {
            this.logger.warn(
              `Failed to send verification email after admin email change: ${error?.message}`,
            );
          }
        }
      }

      // Update vendor if vendor fields are provided; re-fetch with user when user was updated so response has latest email etc.
      let updatedVendor = existingVendor;
      if (Object.keys(vendorFields).length > 0) {
        updatedVendor = await this.vendorModel
          .findByIdAndUpdate(
            new Types.ObjectId(vendorId),
            { ...vendorFields, updated_at: new Date() },
            { new: true, runValidators: true },
          )
          .populate(
            "user_id",
            "email first_name last_name phone_number country_code address zip_code profile_pic",
          )
          .exec();

        if (!updatedVendor) {
          throw new BadRequestException("Failed to update vendor");
        }
      } else if (Object.keys(userFields).length > 0) {
        updatedVendor = await this.vendorModel
          .findById(new Types.ObjectId(vendorId))
          .populate(
            "user_id",
            "email first_name last_name phone_number country_code address zip_code profile_pic",
          )
          .exec();
        if (!updatedVendor) {
          throw new BadRequestException("Failed to update vendor");
        }
      }

      const user = updatedVendor.user_id as any; // Type assertion for populated user
      const vendorWithDetails = {
        id: updatedVendor._id.toString(),
        user_id: user._id.toString(),
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone_number
          ? `${user.country_code}${user.phone_number}`
          : undefined,
        user_address: user.address,
        profile_pic: user.profile_pic,
        user_status: user.status,
        suspension_reason: user.suspension_reason,
        business_name: updatedVendor.business_name,
        business_license_number: updatedVendor.business_license_number,
        service_categories: updatedVendor.service_categories,
        service_zip_codes: updatedVendor.service_zip_codes,
        base_zip_code: updatedVendor.base_zip_code,
        address: updatedVendor.address,
        status: updatedVendor.status,
        rejection_note: updatedVendor.rejection_note,
        business_documents: updatedVendor.business_documents,
        rating: updatedVendor.rating,
        created_at: updatedVendor.created_at,
        updated_at: updatedVendor.updated_at,
      };

      return {
        message: "Vendor updated successfully",
        vendor: vendorWithDetails,
      };
    } catch (error) {
      // Known HTTP errors - bubble up their messages as-is
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ConflictException
      ) {
        throw error;
      }

      // Common Mongoose / Mongo errors - surface more specific reasons where possible
      if (error?.name === "CastError") {
        throw new BadRequestException("Invalid vendor ID format");
      }

      if (error?.name === "ValidationError") {
        throw new BadRequestException(
          error.message || "Invalid update data provided",
        );
      }

      if ((error as any)?.code === 11000) {
        // Mongo duplicate key error (fallback safety)
        throw new ConflictException("Email address is already registered");
      }

      // Fallback - still include the original message so the client sees the real reason
      throw new BadRequestException(
        (error as any)?.message || "Failed to update vendor. Please try again.",
      );
    }
  }

  /**
   * Update user status by admin
   * @param vendorId - Vendor ID
   * @param statusData - User status update data
   * @returns Updated vendor profile with user status information
   */
  async updateUserStatus(
    vendorId: string,
    statusData: UpdateUserStatusDto,
  ): Promise<any> {
    try {
      // Validate vendor ID
      if (!vendorId || vendorId.trim() === "") {
        throw new BadRequestException("Vendor ID is required");
      }

      const { user_status, suspension_reason } = statusData;

      // Check if vendor exists
      const existingVendor = await this.vendorModel
        .findById(new Types.ObjectId(vendorId))
        .populate("user_id")
        .exec();

      if (!existingVendor) {
        throw new NotFoundException("Vendor not found");
      }

      // Validate suspension reason requirement
      if (
        user_status === UserStatusEnum.SUSPENDED &&
        (!suspension_reason || suspension_reason.trim() === "")
      ) {
        throw new BadRequestException(
          "Suspension reason is required when setting user status to SUSPENDED",
        );
      }

      // Prepare user update data
      const userUpdateData: any = {
        status: user_status,
        updated_at: new Date(),
      };

      // Handle suspension reason
      if (user_status === UserStatusEnum.SUSPENDED) {
        userUpdateData.suspension_reason = suspension_reason;
      } else {
        userUpdateData.suspension_reason = null; // Clear suspension reason for non-suspended statuses
      }

      // Handle soft delete
      if (user_status === UserStatusEnum.DELETED) {
        userUpdateData.deleted_at = new Date();
      } else {
        userUpdateData.deleted_at = null; // Clear deleted_at for non-deleted statuses
      }

      // Get the previous user status for comparison
      const previousUser = existingVendor.user_id as any;
      const previousStatus = previousUser.status;

      // Update user
      const userId = (existingVendor.user_id as any)._id;
      await this.userModel
        .findByIdAndUpdate(userId, userUpdateData, { runValidators: true })
        .exec();

      // Account deletion notification removed

      // Get updated vendor with user details
      const updatedVendor = await this.vendorModel
        .findById(new Types.ObjectId(vendorId))
        .populate(
          "user_id",
          "email first_name last_name phone_number country_code address zip_code profile_pic status suspension_reason",
        )
        .exec();

      if (!updatedVendor) {
        throw new BadRequestException("Failed to retrieve updated vendor");
      }

      const user = updatedVendor.user_id as any; // Type assertion for populated user

      // Send suspension email if vendor was suspended
      if (user_status === UserStatusEnum.SUSPENDED && suspension_reason) {
        try {
          await this.emailService.sendAccountSuspensionEmail({
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            suspensionReason: suspension_reason,
          });
        } catch (emailError) {
          // Log email error but don't fail the status update
          console.error("Failed to send suspension email:", emailError);
        }
      }

      // Send account restoration email if vendor was reactivated from suspended status
      if (
        user_status === UserStatusEnum.ACTIVE &&
        previousStatus === UserStatusEnum.SUSPENDED
      ) {
        try {
          await this.emailService.sendAccountRestorationEmail({
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            restoredAt: new Date().toISOString(),
          });
        } catch (emailError) {
          // Log email error but don't fail the status update
          console.error(
            "Failed to send account restoration email:",
            emailError,
          );
        }
      }
      const vendorWithDetails = {
        id: updatedVendor._id.toString(),
        user_id: user._id.toString(),
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone_number
          ? `${user.country_code}${user.phone_number}`
          : undefined,
        user_address: user.address,
        profile_pic: user.profile_pic,
        user_status: user.status,
        suspension_reason: user.suspension_reason,
        business_name: updatedVendor.business_name,
        business_license_number: updatedVendor.business_license_number,
        service_categories: updatedVendor.service_categories,
        service_zip_codes: updatedVendor.service_zip_codes,
        address: updatedVendor.address,
        status: updatedVendor.status,
        rejection_note: updatedVendor.rejection_note,
        business_documents: updatedVendor.business_documents,
        rating: updatedVendor.rating,
        created_at: updatedVendor.created_at,
        updated_at: updatedVendor.updated_at,
      };

      // Generate dynamic success message based on status change
      let successMessage = "User status updated successfully";
      if (user_status === UserStatusEnum.SUSPENDED) {
        successMessage = "Vendor account has been suspended successfully";
      } else if (user_status === UserStatusEnum.ACTIVE) {
        successMessage = "Vendor account has been activated successfully";
      } else if (user_status === UserStatusEnum.DELETED) {
        successMessage = "Vendor account has been deleted successfully";
      } else if (user_status === UserStatusEnum.INACTIVE) {
        successMessage = "Vendor account has been deactivated successfully";
      }

      return {
        message: successMessage,
        vendor: vendorWithDetails,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid vendor ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException("Invalid status data provided");
      }

      throw new BadRequestException(
        "Failed to update user status. Please try again.",
      );
    }
  }

  /**
   * Export all vendors as CSV with filters (no pagination)
   * @param queryParams - Query parameters for filtering (same as getAllVendorsForAdmin)
   * @returns CSV string of all vendors
   */
  async exportVendorsAsCsv(queryParams: VendorListDto): Promise<string> {
    try {
      const {
        search,
        sort_by = "created_at",
        sort_order = "desc",
        business_status,
        status: statusAlias,
        user_status,
        service_category,
        zip_code,
      } = queryParams;
      const businessStatusFilter = business_status ?? statusAlias;

      // Build filter query - same logic as getAllVendorsForAdmin but without pagination
      const filter: any = {};

      // Add search filter - search in business_name, email, first_name, last_name, business_license_number
      if (search && search.trim()) {
        const searchRegex = { $regex: search.trim(), $options: "i" };
        filter.$or = [
          { business_name: searchRegex },
          { "user_id.email": searchRegex },
          { "user_id.first_name": searchRegex },
          { "user_id.last_name": searchRegex },
          { business_license_number: searchRegex },
        ];
      }

      // Add business status filter (vendor approval status); accept either business_status or status.
      // Same default as list: when no filter is provided, exclude PENDING so export matches list.
      if (businessStatusFilter) {
        filter.status = businessStatusFilter;
      } else {
        filter.status = { $ne: VendorStatusEnum.PENDING };
      }

      // Add service category filter
      if (service_category && service_category.trim()) {
        filter.service_categories = {
          $in: expandServiceCategoryForFilter(service_category.trim()),
        };
      }

      // Add zip code filter
      if (zip_code && zip_code.trim()) {
        filter.service_zip_codes = { $in: [zip_code.trim()] };
      }

      const createdAtFilter = buildCreatedAtFilter(queryParams);
      if (createdAtFilter) {
        filter.created_at = createdAtFilter;
      }

      // Build sort object
      const sort: any = {};
      sort[sort_by] = sort_order === "asc" ? 1 : -1;

      // Build user filter for populate if user_status is specified
      const userFilter: any = {};
      if (user_status) {
        userFilter.status = user_status;
      }

      // Execute query without pagination - get ALL matching records
      const vendors = await this.vendorModel
        .find(filter)
        .populate({
          path: "user_id",
          select:
            "email first_name last_name phone_number country_code address zip_code profile_pic status suspension_reason",
          match: Object.keys(userFilter).length > 0 ? userFilter : undefined,
        })
        .sort(sort)
        .exec();

      // Filter out vendors where user_id is null (when user_status filter doesn't match)
      const filteredVendors = vendors.filter(
        (vendor) => vendor.user_id !== null,
      );

      // Transform vendors to response format
      const vendorsWithDetails = filteredVendors.map((vendor) => {
        const user = vendor.user_id as any; // Type assertion for populated user
        return {
          id: vendor._id.toString(),
          user_id: user._id.toString(),
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          phone: user.phone_number
            ? `${user.country_code}${user.phone_number}`
            : undefined,
          user_address: user.address,
          user_status: user.status,
          suspension_reason: user.suspension_reason,
          business_name: vendor.business_name,
          business_license_number: vendor.business_license_number,
          service_categories: vendor.service_categories,
          other_service_description: vendor.other_service_description,
          service_zip_codes: vendor.service_zip_codes,
          base_zip_code: vendor.base_zip_code,
          address: vendor.address, // Business address from vendor schema
          referred_by: vendor.referred_by,
          business_status: vendor.status,
          rejection_note: vendor.rejection_note,
          business_documents: vendor.business_documents,
          rating: vendor.rating,
          created_at: vendor.created_at,
          updated_at: vendor.updated_at,
        };
      });

      // Generate CSV content
      let csvContent = this.generateCsvHeaders();

      vendorsWithDetails.forEach((vendor) => {
        csvContent += "\n" + this.generateCsvRow(vendor);
      });

      return csvContent;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid parameter format");
      }

      throw new BadRequestException(
        `Failed to export vendors: ${error.message}`,
      );
    }
  }

  /**
   * Generate CSV headers
   * @returns CSV header row with BOM for Excel compatibility
   */
  private generateCsvHeaders(): string {
    const headers = [
      "ID",
      "User ID",
      "Email",
      "First Name",
      "Last Name",
      "Phone",
      "User Address",
      "User Status",
      "Suspension Reason",
      "Business Name",
      "Business License Number",
      "Service Categories",
      "Service Zip Codes",
      "Business Address",
      "Referred By",
      "Business Status",
      "Rejection Note",
      "Rating",
      "Created At",
      "Updated At",
    ];

    // Add BOM (Byte Order Mark) for better Excel compatibility
    return "\uFEFF" + headers.join(",");
  }

  /**
   * Generate CSV row for a vendor
   * @param vendor - Vendor data
   * @returns CSV row string
   */
  private generateCsvRow(vendor: any): string {
    const escapeCsvField = (field: any): string => {
      if (field === null || field === undefined) {
        return "";
      }

      const stringField = String(field);

      // If field contains comma, newline, or quotes, wrap in quotes and escape quotes
      if (
        stringField.includes(",") ||
        stringField.includes("\n") ||
        stringField.includes('"')
      ) {
        return `"${stringField.replace(/"/g, '""')}"`;
      }

      return stringField;
    };

    return [
      escapeCsvField(vendor.id),
      escapeCsvField(vendor.user_id),
      escapeCsvField(vendor.email),
      escapeCsvField(vendor.first_name),
      escapeCsvField(vendor.last_name),
      escapeCsvField(vendor.phone),
      escapeCsvField(vendor.user_address),
      escapeCsvField(vendor.user_status),
      escapeCsvField(vendor.suspension_reason),
      escapeCsvField(vendor.business_name),
      escapeCsvField(vendor.business_license_number),
      escapeCsvField(
        vendor.service_categories ? vendor.service_categories.join("; ") : "",
      ),
      escapeCsvField(
        vendor.service_zip_codes ? vendor.service_zip_codes.join("; ") : "",
      ),
      escapeCsvField(vendor.address), // Business address from vendor schema
      escapeCsvField(vendor.referred_by),
      escapeCsvField(vendor.business_status),
      escapeCsvField(vendor.rejection_note),
      escapeCsvField(vendor.rating),
      escapeCsvField(vendor.created_at),
      escapeCsvField(vendor.updated_at),
    ].join(",");
  }

  /**
   * Validate status transition rules
   * @param currentStatus - Current vendor status
   * @param newStatus - New status to set
   */
  private validateStatusTransition(
    currentStatus: VendorStatusEnum,
    newStatus: VendorStatusEnum,
  ): void {
    const transitionRules = {
      [VendorStatusEnum.PENDING]: [
        VendorStatusEnum.VERIFIED,
        VendorStatusEnum.REJECTED,
      ],
      [VendorStatusEnum.VERIFIED]: [VendorStatusEnum.SUSPENDED],
      [VendorStatusEnum.REJECTED]: [VendorStatusEnum.VERIFIED],
      [VendorStatusEnum.SUSPENDED]: [VendorStatusEnum.VERIFIED],
    };

    const allowedStatuses = transitionRules[currentStatus] || [];

    if (!allowedStatuses.includes(newStatus)) {
      throw new BadRequestException(
        `Cannot change vendor status from ${currentStatus} to ${newStatus}. ` +
          `Allowed statuses for ${currentStatus} status: ${allowedStatuses.join(", ")}`,
      );
    }
  }

  /**
   * Restore a deleted vendor account
   * @param vendorId - Vendor ID
   * @returns Restored vendor data
   */
  async restoreVendor(vendorId: string): Promise<RestoreVendorResponseDto> {
    try {
      // Validate vendor ID
      if (!vendorId || vendorId.trim() === "") {
        throw new BadRequestException("Vendor ID is required");
      }

      // Check if vendor exists and get the associated user
      const existingVendor = await this.vendorModel
        .findOne({
          _id: new Types.ObjectId(vendorId),
        })
        .populate("user_id", "email first_name last_name status")
        .exec();

      if (!existingVendor) {
        throw new NotFoundException("Vendor not found");
      }

      const user = existingVendor.user_id as any;

      // Check if the associated user is deleted
      if (user.status !== UserStatusEnum.DELETED) {
        throw new BadRequestException("Vendor user account is not deleted");
      }

      // Prepare update data to restore the user
      const userUpdateData: any = {
        status: UserStatusEnum.ACTIVE,
        deleted_at: null,
        suspension_reason: null,
        updated_at: new Date(),
      };

      // Update user status to restore
      const restoredUser = await this.userModel
        .findByIdAndUpdate(user._id, userUpdateData, {
          new: true,
          runValidators: true,
        })
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!restoredUser) {
        throw new BadRequestException("Failed to restore vendor user account");
      }

      // Send restoration confirmation email
      try {
        await this.emailService.sendAccountRestorationEmail({
          email: restoredUser.email,
          firstName: restoredUser.first_name,
          lastName: restoredUser.last_name,
          restoredAt: new Date().toLocaleString(),
        });
      } catch (emailError) {
        // Log email error but don't fail the restoration
        console.error("Failed to send restoration email:", emailError);
      }

      // // Update vendor status to PENDING and clear any rejection notes
      // const vendorUpdateData: any = {
      //   status: VendorStatusEnum.PENDING,
      //   rejection_note: null,
      //   updated_at: new Date(),
      // };

      // const restoredVendor = await this.vendorModel
      //   .findByIdAndUpdate(new Types.ObjectId(vendorId), vendorUpdateData, {
      //     new: true,
      //     runValidators: true,
      //   })
      //   .exec();

      // if (!restoredVendor) {
      //   throw new BadRequestException(
      //     "Failed to restore vendor business profile"
      //   );
      // }

      return {
        message: "Vendor account restored successfully",
        vendor: {
          id: vendorId.toString(),
          email: restoredUser.email,
          first_name: restoredUser.first_name,
          last_name: restoredUser.last_name,
          status: restoredUser.status,
          restored_at: new Date(),
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid vendor ID format");
      }

      throw new BadRequestException(
        "Failed to restore vendor account. Please try again.",
      );
    }
  }

  /**
   * Get vendor dashboard metrics
   * Returns key performance metrics for the vendor dashboard including:
   * - New leads count
   * - Bids submitted count
   * - Accepted jobs count
   * - Remaining quotes (for Free/Basic plans)
   * Always fetches fresh data from database (no caching)
   * @param userId - User ID
   * @returns Vendor dashboard metrics
   */
  async getVendorDashboardMetrics(
    userId: string,
  ): Promise<VendorDashboardMetricsResponseDto> {
    try {
      // Get vendor profile - always fetch fresh data (no cache)
      const vendor = await this.vendorModel
        .findOne({ user_id: new Types.ObjectId(userId) })
        .exec();

      if (!vendor) {
        throw new NotFoundException("Vendor profile not found");
      }

      const vendor_id = vendor._id.toString();

      // Check if vendor status is PENDING
      let pending_message: string | undefined;
      if (vendor.status === VendorStatusEnum.PENDING) {
        const support_email =
          process.env.SUPPORT_EMAIL || "support@quotecheckit.com";
        pending_message = `Your account is pending admin approval. Please wait for approval or contact support at ${support_email} for assistance.`;
      }

      // Get subscription for remaining quotes calculation and subscription details
      let subscription = await this.subscriptionModel
        .findOne({
          user_id: new Types.ObjectId(userId),
          status: { $in: ["active", "trialing"] },
        })
        .exec();

      // Check and auto-reset expired flag if more than 1 day has passed
      if (subscription) {
        const updated = await this.checkAndResetExpiredFlag(subscription);
        if (updated) {
          subscription = updated as any;
        }
      }

      let remaining_quotes: number | undefined;
      let remaining_bid_quota: number = 0; // Default to 0 if no subscription
      let subscription_data: any = undefined;
      let plan: PlanDocument | null = null;

      if (subscription) {
        // Get plan details once
        plan = await this.planModel
          .findOne({ price_id: subscription.price_id })
          .exec();

        if (plan) {
          const limit = plan.vendor_quote_submissions_count ?? 0;

          // Calculate bids submitted in current billing cycle
          const current_period_start = subscription.current_period_start
            ? new Date(subscription.current_period_start)
            : new Date();
          const current_period_end = subscription.current_period_end
            ? new Date(subscription.current_period_end)
            : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

          // Count bids submitted by vendor in current billing cycle
          // Using VendorBidSubmission model (new flow)
          const bids_in_period = await this.vendorBidSubmissionModel
            .countDocuments({
              vendor_user_id: new Types.ObjectId(userId),
              status: { $ne: VendorBidStatus.CANCELLED },
              created_at: {
                $gte: current_period_start,
                $lte: current_period_end,
              },
            })
            .exec();

          // Calculate remaining_bid_quota for all plans
          if (limit === -1) {
            // Unlimited plan
            remaining_bid_quota = -1;
          } else {
            // Limited plan - calculate remaining bids
            remaining_bid_quota = Math.max(0, limit - bids_in_period);
          }

          const plan_name = plan.name.toLowerCase();
          // Only show remaining quotes for Free or Basic plans (for backward compatibility)
          if (plan_name.includes("free") || plan_name.includes("basic")) {
            if (limit !== -1) {
              remaining_quotes = Math.max(0, limit - bids_in_period);
            }
          }

          // Build subscription and plan details
          subscription_data = {
            id: subscription._id.toString(),
            sub_id: subscription.sub_id,
            status: subscription.status,
            type: subscription.type,
            price: subscription.price,
            currency: subscription.currency,
            current_period_start: subscription.current_period_start,
            current_period_end: subscription.current_period_end,
            cancel_at_period_end: subscription.cancel_at_period_end,
            plan: {
              id: plan._id.toString(),
              name: plan.name,
              type: plan.type,
              description: plan.description,
              billing_cycle: plan.recurring_interval,
              vendor_quote_submissions_count:
                plan.vendor_quote_submissions_count,
            },
          };
        }
      }

      // Calculate metrics using new flow models

      // New leads count - match the logic from getVendorInviteBids API
      // Count unviewed invites that are not submitted and not cancelled
      // Get all vendor invite tracking records
      const vendorTrackings = await this.vendorInviteTrackingModel
        .find({
          vendor_user_id: new Types.ObjectId(userId),
        })
        .lean()
        .exec();

      let new_leads_count = 0;
      if (vendorTrackings.length > 0) {
        // Get invite bid IDs where vendor already submitted a bid (excluding cancelled)
        const submittedInviteBidIds = new Set(
          (
            await this.vendorBidSubmissionModel
              .find({
                vendor_user_id: new Types.ObjectId(userId),
                status: { $ne: VendorBidStatus.CANCELLED },
              })
              .select("invite_bid_id")
              .lean()
              .exec()
          ).map((submission: any) => submission.invite_bid_id.toString()),
        );

        // Filter out cancelled invites and already submitted bids
        const filteredVendorTrackings = vendorTrackings.filter(
          (tracking: any) =>
            !tracking.cancelled_by_vendor &&
            !submittedInviteBidIds.has(tracking.invite_bid_id.toString()),
        );

        if (filteredVendorTrackings.length > 0) {
          // Get unviewed tracking IDs
          const unviewedTrackingIds = filteredVendorTrackings
            .filter((tracking: any) => !tracking.viewed)
            .map((vt: any) => vt.invite_bid_id);

          // Count unviewed invite bids that are still actionable (not CANCELLED or CLOSED)
          // This matches the logic from getVendorInviteBids API
          // Count ACTIVE and PENDING invite bids as new leads (exclude CANCELLED and CLOSED)
          if (unviewedTrackingIds.length > 0) {
            new_leads_count = await this.inviteBidModel
              .countDocuments({
                _id: { $in: unviewedTrackingIds },
                status: {
                  $in: [InviteBidStatus.ACTIVE, InviteBidStatus.PENDING],
                }, // Count ACTIVE and PENDING invite bids as new leads
              })
              .exec();
          }
        }
      }

      // Bids submitted count - count all vendor bid submissions (excluding cancelled)
      const bids_submitted_count = await this.vendorBidSubmissionModel
        .countDocuments({
          vendor_user_id: new Types.ObjectId(userId),
          status: { $ne: VendorBidStatus.CANCELLED },
        })
        .exec();

      // Accepted jobs count - count approved vendor bid submissions
      // Ensure we're querying with the correct ObjectId format
      const accepted_jobs_count = await this.vendorBidSubmissionModel
        .countDocuments({
          vendor_user_id: new Types.ObjectId(userId),
          status: VendorBidStatus.APPROVED,
        })
        .exec();

      // Debug logging (can be removed in production)
      if (accepted_jobs_count > 0) {
        this.logger.debug(
          `Found ${accepted_jobs_count} approved bids for vendor user ${userId}`,
        );
      }

      const metrics: VendorDashboardMetricsResponseDto = {
        vendor_id,
        new_leads_count,
        bids_submitted_count,
        accepted_jobs_count,
        remaining_quotes,
        remaining_bid_quota,
        pending_message,
        rejection_note: vendor.rejection_note,
        subscription: subscription_data,
      };

      return metrics;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to retrieve vendor dashboard metrics: ${error.message}`,
      );
    }
  }

  /**
   * Clear cache for vendor metrics (no-op since cache is disabled)
   * Kept for backward compatibility with other services that call this method
   * @param userId - User ID (optional, not used since cache is disabled)
   */
  clearMetricsCache(userId?: string): void {
    // Cache is disabled - metrics are always fetched fresh from database
    // This method is kept for backward compatibility but does nothing
  }
}
