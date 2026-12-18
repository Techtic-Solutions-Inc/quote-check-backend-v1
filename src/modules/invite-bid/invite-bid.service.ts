import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  HttpStatus,
  forwardRef,
  Inject,
  ForbiddenException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  InviteBid,
  InviteBidDocument,
  InviteBidStatus,
} from "../../database/schemas/invite-bid.schema";
import {
  VendorInviteTracking,
  VendorInviteTrackingDocument,
} from "../../database/schemas/vendor-invite-tracking.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import {
  Vendor,
  VendorDocumentType,
} from "../../database/schemas/vendor.schema";
import {
  ProcessedQuote,
  ProcessedQuoteDocument,
} from "../../database/schemas/processed-quote.schema";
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
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import {
  PaymentMethod,
  PaymentMethodDocument,
} from "../../database/schemas/payment-method.schema";
import { CreateInviteBidDto } from "./dto/create-invite-bid.dto";
import {
  ServiceCategoryEnum,
} from "../../common/constants/service-categories.constant";
import {
  buildOtherJobKeywords,
  buildServiceCategoryMongoFilter,
  buildOtherJobMatchSummary,
  resolveJobCategoryForMatching,
  vendorMatchesJobCategory,
} from "../../common/utils/service-category-matching.util";
import {
  AdminUpdateInviteBidCategoryDto,
  AdminUpdateInviteBidCategoryResponseDto,
} from "./dto/admin-update-invite-bid-category.dto";
import { VendorInviteBidListDto } from "./dto/vendor-invite-bid-list.dto";
import { VendorSubmittedBidsListDto } from "./dto/vendor-submitted-bids-list.dto";
import { SubmitVendorBidDto } from "./dto/submit-vendor-bid.dto";
import { EditVendorBidItemPricesDto } from "./dto/edit-vendor-bid-item-prices.dto";
import { ReuploadVendorBidDto } from "./dto/reupload-vendor-bid.dto";
import { ApproveBidDto } from "./dto/approve-bid.dto";
import { RejectBidDto } from "./dto/reject-bid.dto";
import { CancelInviteBidDto } from "./dto/cancel-invite-bid.dto";
import {
  AdminVendorSubmittedQuotesQueryDto,
  AdminVendorSubmittedQuotesListResponseDto,
  AdminVendorSubmittedQuoteDetailsQueryDto,
  AdminVendorSubmittedQuoteDetailsResponseDto,
  AdminApprovedVendorBidsQueryDto,
  AdminApprovedVendorBidsResponseDto,
} from "./dto/admin-vendor-submitted-quotes.dto";
import {
  PaymentHistoryQueryDto,
  PaymentHistoryResponseDto,
  CustomerPaymentDetailsDto,
  VendorPaymentDetailsDto,
  VendorBidPaymentHistoryDto,
  PaymentIntentDetailsDto,
} from "./dto/payment-history.dto";
import { NotificationService } from "../notification/notification.service";
import { EmailService } from "../../common/services/email.service";
import { FileProcessingService } from "../../common/services/file-processing.service";
import { GoogleMapsService } from "../../common/services/google-maps.service";
import { VendorService } from "../vendor/vendor.service";
import { QuoteUploadService } from "../../common/services/quote-upload.service";
import { StripeService } from "../../common/services/stripe.service";
import {
  WebsiteConfig,
  WebsiteConfigDocument,
} from "../../database/schemas/website-config.schema";
import { VendorStatusEnum } from "../../common/constants/vendor-status.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { NotificationType } from "../../database/schemas/notification.schema";
import { NotificationPriority } from "../../database/schemas/notification.schema";
import { RoleEnum } from "../../common/constants/roles.constant";
import { SubmitVendorBidOldDto } from "./dto/submit-vendor-bid-old.dto";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class InviteBidService {
  private readonly logger = new Logger(InviteBidService.name);
  private readonly freePlanVendorInviteLimit: number;

  constructor(
    @InjectModel(InviteBid.name)
    private inviteBidModel: Model<InviteBidDocument>,
    @InjectModel(VendorInviteTracking.name)
    private vendorInviteTrackingModel: Model<VendorInviteTrackingDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(Vendor.name)
    private vendorModel: Model<VendorDocumentType>,
    @InjectModel(ProcessedQuote.name)
    private processedQuoteModel: Model<ProcessedQuoteDocument>,
    @InjectModel(QuoteUpload.name)
    private quoteUploadModel: Model<QuoteUploadDocument>,
    @InjectModel(VendorBidSubmission.name)
    private vendorBidSubmissionModel: Model<VendorBidSubmissionDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(PaymentMethod.name)
    private paymentMethodModel: Model<PaymentMethodDocument>,
    @InjectModel(WebsiteConfig.name)
    private websiteConfigModel: Model<WebsiteConfigDocument>,
    private notificationService: NotificationService,
    private emailService: EmailService,
    private fileProcessingService: FileProcessingService,
    private googleMapsService: GoogleMapsService,
    @Inject(forwardRef(() => VendorService))
    private vendorService: VendorService,
    private quoteUploadService: QuoteUploadService,
    private stripeService: StripeService,
    private configService: ConfigService,
  ) {
    this.freePlanVendorInviteLimit =
      parseInt(
        this.configService.get<string>("FREE_PLAN_VENDOR_INVITE_LIMIT"),
      ) || 1;
  }

  /**
   * Create a new invite bid and notify matching vendors within the configured radius.
   * Vendors must match the job service category (and Other description when applicable).
   */
  async createInviteBid(
    customerId: string,
    createDto: CreateInviteBidDto,
  ): Promise<any> {
    try {
      // Get customer information
      const customer = await this.userModel.findById(customerId).exec();
      if (!customer) {
        throw new NotFoundException(`Customer with ID ${customerId} not found`);
      }

      const resolvedCategory = resolveJobCategoryForMatching(
        createDto.service_category,
      );
      if (!resolvedCategory) {
        throw new BadRequestException("Service category is required");
      }
      const normalizedCategory = resolvedCategory.category;

      // Both processed_quote_id and quote_upload_id are required
      const processedQuoteId = new Types.ObjectId(createDto.processed_quote_id);
      const quoteUploadId = new Types.ObjectId(createDto.quote_upload_id);

      // Fetch quote upload and processed quote to get zip code
      const [quoteUpload, processedQuote] = await Promise.all([
        this.quoteUploadModel.findById(quoteUploadId).lean().exec(),
        this.processedQuoteModel.findById(processedQuoteId).lean().exec(),
      ]);

      if (!quoteUpload) {
        throw new NotFoundException(
          `Quote upload with ID ${createDto.quote_upload_id} not found`,
        );
      }

      if (!processedQuote) {
        throw new NotFoundException(
          `Processed quote with ID ${createDto.processed_quote_id} not found`,
        );
      }

      const jobKeywords =
        normalizedCategory === ServiceCategoryEnum.OTHER
          ? buildOtherJobKeywords(
              processedQuote,
              quoteUpload,
              resolvedCategory.freeTextDescription,
            )
          : [];
      const jobOtherMatchSummary =
        normalizedCategory === ServiceCategoryEnum.OTHER
          ? buildOtherJobMatchSummary(jobKeywords) ||
            resolvedCategory.freeTextDescription
          : undefined;

      // Use zip code from quote upload, then zip-only fields from processed quote
      const zipCode =
        quoteUpload.zip_code ||
        processedQuote.vendor_info?.zip_code ||
        processedQuote.customer_info?.customer_zip_code ||
        null;

      if (!zipCode) {
        throw new BadRequestException(
          "Quote upload does not have a zip code. Please ensure the quote upload has a valid zip code.",
        );
      }

      // Check for existing invite bids with the same quote and processed quote
      const existingInviteBids = await this.inviteBidModel
        .find({
          customer_id: customer._id,
          processed_quote_id: processedQuoteId,
          quote_upload_id: quoteUploadId,
          status: { $ne: InviteBidStatus.CANCELLED },
        })
        .lean()
        .exec();

      // Get all vendor IDs that have already been invited (non-cancelled) for this quote
      const alreadyInvitedVendorIds = new Set<string>();
      const cancelledVendorTrackingMap = new Map<string, any>(); // vendorId -> tracking doc
      let existingInviteBidToReuse: any = null;

      if (existingInviteBids.length > 0) {
        const existingInviteBidIds = existingInviteBids.map(
          (ib: any) => ib._id,
        );
        const existingTracking = await this.vendorInviteTrackingModel
          .find({
            invite_bid_id: { $in: existingInviteBidIds },
          })
          .lean()
          .exec();

        // Use the most recent existing invite bid for re-invite (update existing, don't create new)
        existingInviteBidToReuse = existingInviteBids.sort(
          (a: any, b: any) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        )[0];

        existingTracking.forEach((tracking: any) => {
          if (!tracking.vendor_id) {
            this.logger.warn(
              `Skipping tracking without vendor_id: ${tracking._id}`,
            );
            return;
          }
          const vendorId = tracking.vendor_id?.toString() || tracking.vendor_id;
          if (tracking.cancelled_by_vendor) {
            cancelledVendorTrackingMap.set(vendorId, tracking);
          } else {
            alreadyInvitedVendorIds.add(vendorId);
          }
        });
      }

      const vendorInviteRadiusMiles = await this.getVendorInviteRadiusMiles();

      // Find verified vendors within radius whose service categories match the job
      const allVendors = await this.findVendorsForInviteBid(
        zipCode,
        vendorInviteRadiusMiles,
        normalizedCategory,
        jobKeywords,
        resolvedCategory.freeTextDescription,
      );

      // Track invited vendors that are currently within radius (all user types).
      // Invites recorded for vendors now outside radius must not block new in-radius invites.
      const alreadyInvitedInRadiusIds = new Set(
        allVendors
          .filter((vendor) =>
            alreadyInvitedVendorIds.has(vendor._id.toString()),
          )
          .map((vendor) => vendor._id.toString()),
      );
      const alreadyInvitedInRadiusCount = alreadyInvitedInRadiusIds.size;

      // Only exclude vendors already invited and still within radius
      const availableVendors = allVendors.filter(
        (vendor) => !alreadyInvitedInRadiusIds.has(vendor._id.toString()),
      );

      // If we still have no vendors here, it means:
      // - Either no vendor is currently within the radius for this job, OR
      // - All vendors currently within radius have already been invited and none cancelled.
      // In both cases we should NOT re-send invites unless the vendor is again discovered
      // by radius calculation (e.g. after changing base_zip_code).
      if (availableVendors.length === 0) {
        if (alreadyInvitedInRadiusCount > 0) {
          throw new NotFoundException({
            message: `The quote request for this job was previously sent by you on ${new Date(
              existingInviteBids[0].created_at,
            ).toLocaleDateString()}, and all ${normalizedCategory} vendors within ${vendorInviteRadiusMiles} miles of ZIP code ${zipCode} have already been contacted. There are no additional vendors available to invite.`,
            type: "WARNING",
          });
        } else {
          throw new BadRequestException({
            message: `No verified vendors found for ${normalizedCategory} within ${vendorInviteRadiusMiles} miles of zip code ${zipCode}`,
            type: "WARNING",
          });
        }
      }

      const isFreePlanCustomer = await this.isCustomerOnFreePlan(customerId);
      if (
        isFreePlanCustomer &&
        alreadyInvitedInRadiusCount >= this.freePlanVendorInviteLimit
      ) {
        throw new NotFoundException({
          message: `Your free plan allows inviting only ${this.freePlanVendorInviteLimit} vendor per quote. You have already invited a vendor within ${vendorInviteRadiusMiles} miles for this job.`,
          type: "WARNING",
        });
      }

      const vendors = this.applyPlanVendorLimit(
        availableVendors,
        isFreePlanCustomer,
        alreadyInvitedInRadiusCount,
      );

      if (vendors.length === 0) {
        throw new BadRequestException({
          message:
            "No vendors available to invite for the current plan configuration.",
          type: "WARNING",
        });
      }

      // Filter out vendors with suspended or inactive user profiles
      const activeVendors = vendors.filter((vendor) => {
        const vendorUser = vendor.user_id as any;
        // Skip vendors without user_id
        if (!vendorUser || !vendorUser._id) {
          this.logger.warn(`Skipping vendor ${vendor._id} - missing user_id`);
          return false;
        }
        // Only include vendors with ACTIVE user status
        if (vendorUser.status !== UserStatusEnum.ACTIVE) {
          this.logger.warn(
            `Skipping vendor ${vendor._id} - user status is ${vendorUser.status} (not ACTIVE)`,
          );
          return false;
        }
        return true;
      });

      if (activeVendors.length === 0) {
        throw new BadRequestException({
          message:
            "No active vendors available to invite. All vendors have been suspended or are inactive.",
          type: "WARNING",
        });
      }

      // Separate: cancelled vendors (have tracking) vs never-invited vendors (no tracking).
      const cancelledVendorsToReinvite: typeof activeVendors = [];
      const newVendorsToInvite: typeof activeVendors = [];

      for (const vendor of activeVendors) {
        const vendorId = vendor._id.toString();
        if (cancelledVendorTrackingMap.has(vendorId)) {
          cancelledVendorsToReinvite.push(vendor);
        } else {
          newVendorsToInvite.push(vendor);
        }
      }

      if (existingInviteBidToReuse && activeVendors.length > 0) {
        const existingInviteBidDoc = await this.inviteBidModel
          .findById(existingInviteBidToReuse._id)
          .exec();

        if (!existingInviteBidDoc) {
          throw new NotFoundException("Existing invite bid not found");
        }

        existingInviteBidDoc.service_category = normalizedCategory;
        existingInviteBidDoc.other_service_description = jobOtherMatchSummary;

        // Update cancelled vendors' tracking (re-activate, reset viewed/responded)
        // Point to current invite bid in case tracking was from an older one
        // Also refresh created_at so "invited on" reflects the current reinvite time
        for (const vendor of cancelledVendorsToReinvite) {
          const vendorId = vendor._id.toString();
          const trackingInfo = cancelledVendorTrackingMap.get(vendorId);
          if (trackingInfo) {
            await this.vendorInviteTrackingModel.findByIdAndUpdate(
              trackingInfo._id,
              {
                invite_bid_id: existingInviteBidDoc._id,
                cancelled_by_vendor: false,
                cancelled_at: null,
                viewed: false,
                viewed_at: null,
                responded: false,
                responded_at: null,
                created_at: new Date(),
              },
            );
          }
        }

        // Add new tracking only for never-invited vendors (to existing invite bid)
        for (const vendor of newVendorsToInvite) {
          const vendorUser = vendor.user_id as any;
          if (!vendorUser || !vendorUser._id) continue;

          await this.vendorInviteTrackingModel.create({
            invite_bid_id: existingInviteBidDoc._id,
            vendor_id: vendor._id,
            vendor_user_id: vendorUser._id,
            viewed: false,
            responded: false,
          });
        }

        // Update total_vendors_invited count and bump timestamps so "invited on"
        // reflects the latest time vendors were (re)invited.
        const addedCount =
          cancelledVendorsToReinvite.length + newVendorsToInvite.length;
        existingInviteBidDoc.total_vendors_invited =
          (existingInviteBidDoc.total_vendors_invited || 0) + addedCount;
        const now = new Date();
        (existingInviteBidDoc as any).created_at = now;
        (existingInviteBidDoc as any).updated_at = now;
        await existingInviteBidDoc.save();

        // Send notifications to re-invited and newly invited vendors
        const vendorsToNotify = [
          ...cancelledVendorsToReinvite,
          ...newVendorsToInvite,
        ];
        await this.notifyVendors(existingInviteBidDoc, vendorsToNotify);

        this.logger.log(
          `Re-used invite bid ${existingInviteBidDoc._id}: re-activated ${cancelledVendorsToReinvite.length} cancelled vendor(s), added ${newVendorsToInvite.length} new vendor(s)`,
        );

        return existingInviteBidDoc;
      }

      // No existing invite bid: create new one (first-time invite)
      const inviteBid = new this.inviteBidModel({
        customer_id: new Types.ObjectId(customerId),
        service_category: normalizedCategory,
        other_service_description: jobOtherMatchSummary,
        zip_code: zipCode,
        status: InviteBidStatus.ACTIVE,
        total_vendors_invited: activeVendors.length,
        total_vendors_viewed: 0,
        total_vendors_responded: 0,
        quote_upload_id: quoteUploadId,
        processed_quote_id: processedQuoteId,
      });

      const savedInviteBid = await inviteBid.save();

      const vendorTrackingPromises = [];
      for (const vendor of activeVendors) {
        const vendorUser = vendor.user_id as any;
        if (!vendorUser || !vendorUser._id) continue;

        const vendorTracking = new this.vendorInviteTrackingModel({
          invite_bid_id: savedInviteBid._id,
          vendor_id: vendor._id,
          vendor_user_id: vendorUser._id,
          viewed: false,
          responded: false,
        });
        vendorTrackingPromises.push(vendorTracking.save());
      }

      await Promise.all(vendorTrackingPromises);
      await this.notifyVendors(savedInviteBid, activeVendors);

      this.logger.log(
        `Created invite bid ${savedInviteBid._id} for ${activeVendors.length} active vendors`,
      );

      return savedInviteBid;
    } catch (error) {
      this.logger.error(
        `Error creating invite bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  private applyPlanVendorLimit(
    vendors: VendorDocumentType[],
    isFreePlanCustomer: boolean,
    alreadyInvitedCount = 0,
  ): VendorDocumentType[] {
    if (!isFreePlanCustomer) {
      return vendors;
    }

    const remainingSlots = this.freePlanVendorInviteLimit - alreadyInvitedCount;
    if (remainingSlots <= 0) {
      return [];
    }

    if (vendors.length > remainingSlots) {
      this.logger.log(
        `Free plan customer already invited ${alreadyInvitedCount} vendor(s). Limiting new invites from ${vendors.length} to ${remainingSlots}.`,
      );
      return vendors.slice(0, remainingSlots);
    }
    return vendors;
  }

  private async isCustomerOnFreePlan(customerId: string): Promise<boolean> {
    const subscription = await this.subscriptionModel
      .findOne({
        user_id: new Types.ObjectId(customerId),
        status: "active",
      })
      .select("type price")
      .lean()
      .exec();

    const subscriptionType = subscription?.type || "customer";
    return (
      subscriptionType === "customer" &&
      Number(subscription?.price || "0") === 0
    );
  }

  private async getVendorInviteRadiusMiles(): Promise<number> {
    const defaultRadius = 10;
    try {
      const config = await this.websiteConfigModel
        .findOne({ is_active: true })
        .select("vendor_invite_radius_miles")
        .lean()
        .exec();

      const configuredRadius = Number(config?.vendor_invite_radius_miles);
      if (Number.isFinite(configuredRadius) && configuredRadius >= 1) {
        return configuredRadius;
      }
    } catch (error) {
      this.logger.warn(
        `Unable to load vendor invite radius from website configuration: ${error.message}`,
      );
    }
    return defaultRadius;
  }

  private normalizePostalCode(postalCode: string): string {
    return postalCode.trim().toUpperCase().replace(/\s+/g, "");
  }

  private postalCodesMatch(
    quotePostalCode: string,
    vendorPostalCode: string,
  ): boolean {
    const normalizedQuote = this.normalizePostalCode(quotePostalCode);
    const normalizedVendor = this.normalizePostalCode(vendorPostalCode);

    if (normalizedQuote === normalizedVendor) {
      return true;
    }

    const quoteBase = normalizedQuote.replace(/-.*$/, "").slice(0, 5);
    const vendorBase = normalizedVendor.replace(/-.*$/, "").slice(0, 5);

    return (
      /^\d{5}$/.test(quoteBase) &&
      /^\d{5}$/.test(vendorBase) &&
      quoteBase === vendorBase
    );
  }

  private getVendorPostalCodes(vendor: VendorDocumentType): string[] {
    const postalCodes = new Set<string>();

    if (vendor.base_zip_code?.trim()) {
      postalCodes.add(vendor.base_zip_code.trim());
    }

    vendor.service_zip_codes?.forEach((zip) => {
      if (zip?.trim()) {
        postalCodes.add(zip.trim());
      }
    });

    vendor.service_area?.forEach((area: { zip_code: string }) => {
      if (area?.zip_code?.trim()) {
        postalCodes.add(area.zip_code.trim());
      }
    });

    return Array.from(postalCodes);
  }

  private vendorMatchesQuotePostalCode(
    vendor: VendorDocumentType,
    quotePostalCode: string,
  ): boolean {
    return this.getVendorPostalCodes(vendor).some((vendorPostalCode) =>
      this.postalCodesMatch(quotePostalCode, vendorPostalCode),
    );
  }

  private async findVendorsForInviteBid(
    zipCode: string,
    radiusMiles: number,
    serviceCategory: string,
    jobKeywords: string[] = [],
    jobOtherDescription?: string | null,
  ): Promise<VendorDocumentType[]> {
    try {
      const categoryFilter = buildServiceCategoryMongoFilter(serviceCategory);
      if (!categoryFilter) {
        return [];
      }

      let customerCoordinates: { lat: number; lng: number } | null = null;
      try {
        customerCoordinates =
          await this.googleMapsService.getCoordinatesFromZipCode(zipCode);
        this.logger.log(
          `Successfully geocoded quote location "${zipCode}" to coordinates: ${customerCoordinates.lat}, ${customerCoordinates.lng}`,
        );
      } catch (error) {
        this.logger.warn(
          `Failed to geocode quote location "${zipCode}": ${error.message}. Falling back to postal code matching.`,
        );
      }

      const vendors = await this.vendorModel
        .find({
          status: VendorStatusEnum.VERIFIED,
          ...categoryFilter,
        })
        .populate("user_id")
        .exec();

      if (!vendors || vendors.length === 0) {
        this.logger.log(
          `No verified vendors found for category ${serviceCategory} before radius filtering`,
        );
        return [];
      }

      const vendorsWithinRadius: Array<{
        vendor: VendorDocumentType;
        minDistance: number;
      }> = [];

      for (const vendor of vendors) {
        if (!vendor.user_id) {
          continue;
        }

        const matchesCategory = vendorMatchesJobCategory({
          vendorCategories: vendor.service_categories || [],
          vendorOtherDescription: vendor.other_service_description,
          jobCategory: serviceCategory,
          jobKeywords,
          jobOtherDescription,
        });

        if (!matchesCategory) {
          this.logger.log(
            `Skipping vendor ${vendor._id} (${vendor.business_name}) - service category does not match job ${serviceCategory}`,
          );
          continue;
        }

        const eligibility = await this.getVendorInviteRadiusEligibility(
          vendor,
          zipCode,
          customerCoordinates,
          radiusMiles,
        );

        if (eligibility.withinRadius && eligibility.minDistance !== null) {
          vendorsWithinRadius.push({
            vendor,
            minDistance: eligibility.minDistance,
          });

          this.logger.log(
            `Vendor ${vendor._id} (${vendor.business_name}) matches ${serviceCategory} and is ${eligibility.minDistance} miles from quote location "${zipCode}" (limit ${radiusMiles}).`,
          );
        }
      }

      vendorsWithinRadius.sort((a, b) => a.minDistance - b.minDistance);

      this.logger.log(
        `Found ${vendorsWithinRadius.length} category-matching vendor(s) within ${radiusMiles} miles of "${zipCode}" for ${serviceCategory}`,
      );

      return vendorsWithinRadius.map((item) => item.vendor);
    } catch (error) {
      this.logger.error(
        `Error finding vendors for invite bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  private getVendorLocationCandidates(vendor: VendorDocumentType): string[] {
    const locations = new Set<string>();
    const vendorUser = vendor.user_id as any;

    if (vendor.base_zip_code?.trim()) {
      locations.add(vendor.base_zip_code.trim());
    }

    if (vendor.address?.trim()) {
      locations.add(vendor.address.trim());
    }

    if (vendorUser?.address?.trim()) {
      locations.add(vendorUser.address.trim());
    }

    vendor.service_zip_codes?.forEach((zip) => {
      if (zip?.trim()) {
        locations.add(zip.trim());
      }
    });

    vendor.service_area?.forEach((area: { zip_code: string }) => {
      if (area?.zip_code?.trim()) {
        locations.add(area.zip_code.trim());
      }
    });

    return Array.from(locations);
  }

  private async getVendorInviteRadiusEligibility(
    vendor: VendorDocumentType,
    quotePostalCode: string,
    customerCoordinates: { lat: number; lng: number } | null,
    radiusMiles: number,
  ): Promise<{ withinRadius: boolean; minDistance: number | null }> {
    if (this.vendorMatchesQuotePostalCode(vendor, quotePostalCode)) {
      return { withinRadius: true, minDistance: 0 };
    }

    if (!customerCoordinates) {
      return { withinRadius: false, minDistance: null };
    }

    const locationCandidates = this.getVendorLocationCandidates(vendor);

    if (locationCandidates.length === 0) {
      return { withinRadius: false, minDistance: null };
    }

    // Prefer base zip for radius-based vendors
    const orderedCandidates = vendor.base_zip_code?.trim()
      ? [
          vendor.base_zip_code.trim(),
          ...locationCandidates.filter(
            (loc) => loc !== vendor.base_zip_code?.trim(),
          ),
        ]
      : locationCandidates;

    let minDistance: number | null = null;

    for (const location of orderedCandidates) {
      try {
        const vendorCoordinates =
          await this.googleMapsService.getCoordinatesFromZipCode(location);
        const distance = this.calculateDistance(
          customerCoordinates.lat,
          customerCoordinates.lng,
          vendorCoordinates.lat,
          vendorCoordinates.lng,
        );

        if (minDistance === null || distance < minDistance) {
          minDistance = distance;
        }

        if (vendor.base_zip_code?.trim()) {
          break;
        }
      } catch (error) {
        this.logger.warn(
          `Failed to geocode vendor location "${location}" for vendor ${vendor._id}: ${error.message}`,
        );
      }
    }

    return {
      withinRadius: minDistance !== null && minDistance <= radiusMiles,
      minDistance,
    };
  }

  /**
   * Calculate distance between two coordinates (in miles) using Haversine formula
   */
  private calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 3959; // Radius of the Earth in miles
    const dLat = this.degreesToRadians(lat2 - lat1);
    const dLon = this.degreesToRadians(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.degreesToRadians(lat1)) *
        Math.cos(this.degreesToRadians(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;

    return Math.round(distance * 10) / 10; // Round to 1 decimal place
  }

  /**
   * Convert degrees to radians
   */
  private degreesToRadians(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  /**
   * Send notifications and emails to all vendors
   */
  private async notifyVendors(
    inviteBid: InviteBidDocument,
    vendors: VendorDocumentType[],
  ): Promise<void> {
    const notificationPromises = [];
    const emailPromises = [];

    for (const vendor of vendors) {
      const vendorUser = vendor.user_id as any;

      // Skip vendors without user_id
      if (!vendorUser || !vendorUser._id) {
        this.logger.warn(
          `Skipping notification for vendor ${vendor._id} - missing user_id`,
        );
        continue;
      }

      const vendorName = `${vendorUser.first_name} ${vendorUser.last_name}`;

      // Send notification
      notificationPromises.push(
        this.sendVendorNotification(
          inviteBid,
          vendor._id.toString(),
          vendorUser._id.toString(),
          vendorName,
          vendor.business_name,
        ),
      );

      // Send email
      emailPromises.push(
        this.sendVendorEmail(
          inviteBid,
          vendorUser.email,
          vendorUser.first_name,
          vendorUser.last_name,
          vendor.business_name,
        ).catch((error) => {
          this.logger.error(
            `Email promise rejected for vendor ${vendorUser.email}: ${error.message}`,
            error.stack,
          );
          return null; // Return null instead of throwing to prevent Promise.allSettled from failing
        }),
      );
    }

    // Wait for all notifications and emails to be sent
    const results = await Promise.allSettled([
      ...notificationPromises,
      ...emailPromises,
    ]);

    // Log results
    const emailResults = results.slice(notificationPromises.length);
    const successful = emailResults.filter(
      (r) => r.status === "fulfilled",
    ).length;
    const failed = emailResults.filter((r) => r.status === "rejected").length;

    this.logger.log(
      `Email sending completed for invite bid ${inviteBid._id}: ${successful} successful, ${failed} failed`,
    );

    if (failed > 0) {
      emailResults.forEach((result, index) => {
        if (result.status === "rejected") {
          this.logger.error(
            `Email ${index} failed: ${result.reason?.message || "Unknown error"}`,
          );
        }
      });
    }
  }

  /**
   * Send notification to vendor
   */
  private async sendVendorNotification(
    inviteBid: InviteBidDocument,
    vendorId: string,
    userId: string,
    vendorName: string,
    businessName: string,
  ): Promise<void> {
    try {
      await this.notificationService.createNotification({
        notification_type: NotificationType.NEW_LEAD,
        related_entity_id: inviteBid._id.toString(),
        related_entity_type: "InviteBid",
        recipient_id: userId,
        message: `New lead available: ${inviteBid.service_category} in ${inviteBid.zip_code}`,
        priority_level: NotificationPriority.HIGH,
        link_to_action: `/vendor/leads/${inviteBid._id}?source=invited`,
        metadata: {
          invite_bid_id: inviteBid._id.toString(),
          service_category: inviteBid.service_category,
          other_service_description:
            inviteBid.other_service_description ?? null,
          zip_code: inviteBid.zip_code,
          business_name: businessName,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to send notification to vendor ${vendorId}: ${error.message}`,
      );
    }
  }

  /**
   * Format line items without price information
   * Returns items with quantity and basic info (for vendor to see what to price)
   */
  private formatLineItemsWithoutPrices(lineItems: any[]): any[] {
    if (!lineItems || !Array.isArray(lineItems)) {
      return [];
    }

    return lineItems.map((item, index) => {
      const {
        total_price,
        benchmark_price_range,
        price_deviation_percentage,
        fairness_score,
        verdict,
        // Our analysis notes are not shared with bidding vendors either.
        analysis_status,
        analysis_note,
        ...itemWithoutPrices
      } = item;
      return {
        ...itemWithoutPrices,
        item_index: index, // Add index so vendor knows which item to price
      };
    });
  }

  /**
   * Format tax/permit/fee items for vendor invite responses.
   * Keep original quote fields and resolve item_name the same way on every API
   * (Gemini often puts the label in fee_type when item_name is empty).
   */
  private resolveFeeItemName(item: any): string | null {
    const candidates = [item?.item_name, item?.fee_type, item?.description];
    for (const value of candidates) {
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    }
    return item?.item_name ?? null;
  }

  private formatFeesAndTaxesItems(
    feeItems: any[],
    processedQuote?: { line_items?: any[]; labor_items?: any[] },
  ): any[] {
    if (!feeItems || !Array.isArray(feeItems)) {
      return [];
    }

    const { materialTotal, laborTotal } =
      this.getQuoteItemTotals(processedQuote);

    return feeItems.map((item, index) => {
      const source = item && typeof item === "object" ? { ...item } : {};
      const percent = this.parseFeePercent(source);
      const extractedAmount =
        source.amount === undefined || source.amount === null
          ? null
          : Number(source.amount);
      let calculatedAmount: number | null = null;
      let amount = Number.isFinite(extractedAmount as number)
        ? (extractedAmount as number)
        : null;
      // When a % is mentioned, compute the math amount for reference — but never
      // overwrite a printed dollar amount from the quote (e.g. "9% tax" with $300
      // printed must stay $300, not materials×9% = $339).
      if (percent !== null && processedQuote) {
        const base = this.getFeePercentBase(source, materialTotal, laborTotal);
        calculatedAmount = parseFloat(((base * percent) / 100).toFixed(2));
        if (amount === null) {
          amount = calculatedAmount;
        }
      }
      return {
        ...source,
        fee_item_index: index,
        item_name: this.resolveFeeItemName(source),
        description: source.description ?? null,
        fee_type: source.fee_type ?? null,
        tax_percent: percent,
        extracted_amount: extractedAmount,
        calculated_amount: calculatedAmount,
        amount,
      };
    });
  }

  private getQuoteItemTotals(processedQuote?: {
    line_items?: any[];
    labor_items?: any[];
  }): { materialTotal: number; laborTotal: number } {
    const lineItems = processedQuote?.line_items || [];
    const laborItems = processedQuote?.labor_items || [];

    const materialTotal = lineItems.reduce((sum: number, item: any) => {
      const qty = Number(item?.quantity) || 1;
      const unit = Number(item?.unit_price);
      if (Number.isFinite(unit) && unit > 0) {
        return sum + qty * unit;
      }
      return sum + (Number(item?.total_price) || 0);
    }, 0);

    const laborTotal = laborItems.reduce((sum: number, item: any) => {
      const hours = Number(item?.labor_hours) || 1;
      const rate = Number(item?.hourly_rate);
      if (Number.isFinite(rate) && rate > 0) {
        return sum + hours * rate;
      }
      return sum + (Number(item?.labor_total) || 0);
    }, 0);

    return { materialTotal, laborTotal };
  }

  private validateFeeItemPrices(
    feeItemPrices:
      | Array<{ fee_item_index: number; amount: number }>
      | undefined,
    feesCount: number,
    requireAll = false,
  ): void {
    if (feesCount <= 0) {
      return;
    }

    if (requireAll && (!feeItemPrices || feeItemPrices.length === 0)) {
      throw new BadRequestException(
        `Tax/permit amounts are required. Please provide amounts for all ${feesCount} tax/permit/fee items.`,
      );
    }

    if (!feeItemPrices || feeItemPrices.length === 0) {
      return;
    }

    const feeItemIndices = new Set<number>();
    for (const feeItemPrice of feeItemPrices) {
      if (
        feeItemPrice.fee_item_index < 0 ||
        feeItemPrice.fee_item_index >= feesCount
      ) {
        throw new BadRequestException(
          `Invalid fee_item_index: ${feeItemPrice.fee_item_index}. Must be between 0 and ${Math.max(feesCount - 1, 0)}.`,
        );
      }
      if (feeItemIndices.has(feeItemPrice.fee_item_index)) {
        throw new BadRequestException(
          `Duplicate fee_item_index: ${feeItemPrice.fee_item_index}. Each tax/permit/fee item can only have one amount.`,
        );
      }
      feeItemIndices.add(feeItemPrice.fee_item_index);
      if (feeItemPrice.amount < 0) {
        throw new BadRequestException(
          `Amount for tax/permit/fee item ${feeItemPrice.fee_item_index} must be non-negative.`,
        );
      }
    }

    if (requireAll && feeItemIndices.size !== feesCount) {
      throw new BadRequestException(
        `Please provide amounts for all ${feesCount} tax/permit/fee items.`,
      );
    }
  }

  private mapFeeItemPrices(
    feeItemPrices:
      | Array<{ fee_item_index: number; amount: number }>
      | undefined,
  ): Array<{ fee_item_index: number; amount: number }> | undefined {
    if (!feeItemPrices) {
      return undefined;
    }
    return feeItemPrices.map((fip) => ({
      fee_item_index: fip.fee_item_index,
      amount: fip.amount,
    }));
  }

  private mapAdditionalFeesAndTaxesItems(
    additionalItems:
      | Array<{
          item_name: string;
          description?: string;
          fee_type?: string;
          amount: number;
        }>
      | undefined,
  ):
    | Array<{
        item_name: string;
        description?: string;
        fee_type?: string;
        amount: number;
      }>
    | undefined {
    if (!additionalItems) {
      return undefined;
    }
    return additionalItems.map((item) => ({
      item_name: item.item_name,
      description: item.description,
      fee_type: item.fee_type,
      amount: item.amount,
    }));
  }

  private calculateVendorBidTotals(
    submission: {
      item_prices?: Array<{ item_index: number; unit_price: number }>;
      labor_item_prices?: Array<{
        labor_item_index: number;
        unit_price: number;
      }>;
      fee_item_prices?: Array<{ fee_item_index: number; amount: number }>;
      additional_fees_and_taxes_items?: Array<{
        item_name?: string;
        description?: string;
        fee_type?: string;
        amount?: number;
      }>;
    },
    processedQuote: {
      line_items?: any[];
      labor_items?: any[];
      fees_and_taxes_items?: any[];
    },
  ): {
    vendorMaterialTotal: number;
    vendorLaborTotal: number;
    vendorFeesTotal: number;
    vendorTotal: number;
  } {
    const customerLineItems = processedQuote.line_items || [];
    const customerLaborItems = processedQuote.labor_items || [];
    const customerFeeItems = processedQuote.fees_and_taxes_items || [];
    const itemPrices = submission.item_prices || [];
    const laborItemPrices = submission.labor_item_prices || [];
    const feeItemPrices = submission.fee_item_prices || [];
    const additionalFeeItems = submission.additional_fees_and_taxes_items || [];

    const vendorMaterialTotal = customerLineItems.reduce(
      (sum: number, item: any, index: number) => {
        const vendorPrice = itemPrices.find(
          (ip: any) => ip.item_index === index,
        );
        if (!vendorPrice || vendorPrice.unit_price === undefined) {
          return sum;
        }
        const qty = Number(item.quantity) || 1;
        const unit = Number(vendorPrice.unit_price) || 0;
        return sum + qty * unit;
      },
      0,
    );

    const vendorLaborTotal = customerLaborItems.reduce(
      (sum: number, laborItem: any, index: number) => {
        const vendorLaborPrice = laborItemPrices.find(
          (lip: any) => lip.labor_item_index === index,
        );
        if (!vendorLaborPrice || vendorLaborPrice.unit_price === undefined) {
          return sum;
        }
        const hours = Number(laborItem.labor_hours) || 1;
        const unit = Number(vendorLaborPrice.unit_price) || 0;
        return sum + hours * unit;
      },
      0,
    );

    const vendorExistingFeesTotal = customerFeeItems.reduce(
      (sum: number, feeItem: any, index: number) => {
        return (
          sum +
          this.resolveVendorFeeAmount(
            feeItem,
            index,
            feeItemPrices,
            vendorMaterialTotal,
            vendorLaborTotal,
          )
        );
      },
      0,
    );

    const vendorAdditionalFeesTotal = additionalFeeItems.reduce(
      (sum: number, feeItem: any) => sum + (Number(feeItem.amount) || 0),
      0,
    );

    const vendorFeesTotal = vendorExistingFeesTotal + vendorAdditionalFeesTotal;
    const vendorTotal =
      vendorMaterialTotal + vendorLaborTotal + vendorFeesTotal;

    return {
      vendorMaterialTotal,
      vendorLaborTotal,
      vendorFeesTotal,
      vendorTotal,
    };
  }

  private parseFeePercent(feeItem: any): number | null {
    const text = [feeItem?.item_name, feeItem?.description, feeItem?.fee_type]
      .filter(Boolean)
      .join(" ");
    const match = String(text).match(/(\d+(?:\.\d+)?)\s*%/);
    if (!match) {
      return null;
    }
    const percent = Number(match[1]);
    return Number.isFinite(percent) ? percent : null;
  }

  private getFeePercentBase(
    feeItem: any,
    vendorMaterialTotal: number,
    vendorLaborTotal: number,
  ): number {
    const text = [feeItem?.item_name, feeItem?.description, feeItem?.fee_type]
      .join(" ")
      .toLowerCase();

    // Explicit base wins over generic "tax" wording (e.g. "Tax (10.25% on materials)").
    if (
      text.includes("on materials") ||
      text.includes("on material") ||
      (text.includes("material") && !text.includes("labor"))
    ) {
      return vendorMaterialTotal;
    }
    if (
      text.includes("on labor") ||
      (text.includes("labor") && !text.includes("material"))
    ) {
      return vendorLaborTotal;
    }
    if (text.includes("subtotal") || /\bon\s+total\b/.test(text)) {
      return vendorMaterialTotal + vendorLaborTotal;
    }
    // Generic sales tax with no explicit base → materials only.
    if (text.includes("sales tax") || /\btax\b/.test(text)) {
      return vendorMaterialTotal;
    }
    return vendorMaterialTotal;
  }

  private resolveVendorFeeAmount(
    feeItem: any,
    index: number,
    feeItemPrices: Array<{ fee_item_index: number; amount: number }>,
    vendorMaterialTotal: number,
    vendorLaborTotal: number,
  ): number {
    const submitted = feeItemPrices.find((fip) => fip.fee_item_index === index);
    if (
      submitted &&
      submitted.amount !== undefined &&
      submitted.amount !== null
    ) {
      return Number(submitted.amount) || 0;
    }

    const percent = this.parseFeePercent(feeItem);
    if (percent !== null) {
      const base = this.getFeePercentBase(
        feeItem,
        vendorMaterialTotal,
        vendorLaborTotal,
      );
      return parseFloat(((base * percent) / 100).toFixed(2));
    }

    return Number(feeItem?.amount) || 0;
  }

  private attachVendorFeeAmounts(
    feeItems: any[],
    feeItemPrices: Array<{ fee_item_index: number; amount: number }>,
    vendorMaterialTotal: number,
    vendorLaborTotal: number,
    processedQuote?: { line_items?: any[]; labor_items?: any[] },
  ): any[] {
    return this.formatFeesAndTaxesItems(feeItems, processedQuote).map(
      (feeItem, index) => {
        const source = feeItems[index];
        const percent = this.parseFeePercent(source || feeItem);
        return {
          ...feeItem,
          tax_percent: percent,
          vendor_amount: this.resolveVendorFeeAmount(
            source || feeItem,
            index,
            feeItemPrices,
            vendorMaterialTotal,
            vendorLaborTotal,
          ),
        };
      },
    );
  }

  /**
   * Send email to vendor
   */
  private async sendVendorEmail(
    inviteBid: InviteBidDocument,
    email: string,
    firstName: string,
    lastName: string,
    businessName: string,
  ): Promise<void> {
    try {
      this.logger.log(
        `Attempting to send email to vendor: ${email} for invite bid: ${inviteBid._id}`,
      );

      const frontendUrl =
        process.env.VENDOR_FRONTEND_URL ||
        process.env.FRONTEND_URL ||
        "http://23.239.4.160:4558";
      const inviteBidId = inviteBid._id.toString();
      const location = inviteBid.zip_code || "";

      await this.emailService.sendMail({
        to: email,
        subject: `New Lead Available: ${inviteBid.service_category} - QuoteCheckIt.com`,
        template: "./vendor-new-lead-notification",
        context: {
          firstName,
          lastName,
          businessName,
          serviceCategory: inviteBid.service_category,
          zipCode: inviteBid.zip_code,
          location,
          inviteBidId,
          leadUrl: `${frontendUrl}/vendor/leads/${inviteBidId}?source=invited`,
          frontendUrl,
          logoUrl: process.env.LOGO_URL || "https://quotecheckit.com/logo.png",
          currentYear: new Date().getFullYear(),
        },
      });

      this.logger.log(
        `Email queued successfully for vendor: ${email} for invite bid: ${inviteBid._id}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send email to vendor ${email} for invite bid ${inviteBid._id}: ${error.message}`,
        error.stack,
      );
      throw error; // Re-throw to see if Promise.allSettled catches it
    }
  }

  /**
   * Get invite bids for a vendor
   */
  async getVendorInviteBids(
    vendorUserId: string,
    query: VendorInviteBidListDto,
  ): Promise<{
    invite_bids: any[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
    unviewed_count: number;
  }> {
    try {
      const {
        page = 1,
        limit = 10,
        status,
        service_category,
        zip_code,
        sort_by = "created_at",
        sort_order = "desc",
      } = query;

      // Build filter for vendor invite tracking - get ALL invites (not just pending)
      const trackingFilter: any = {
        vendor_user_id: new Types.ObjectId(vendorUserId),
      };

      // Get ALL vendor invite tracking records
      const vendorTrackings = await this.vendorInviteTrackingModel
        .find(trackingFilter)
        .lean()
        .exec();

      if (vendorTrackings.length === 0) {
        return {
          invite_bids: [],
          total: 0,
          page,
          limit,
          total_pages: 0,
          unviewed_count: 0,
        };
      }

      // Remove invites where vendor already submitted a bid (excluding cancelled)
      const submittedInviteBidIds = new Set(
        (
          await this.vendorBidSubmissionModel
            .find(
              {
                vendor_user_id: new Types.ObjectId(vendorUserId),
                status: { $ne: VendorBidStatus.CANCELLED },
              },
              { invite_bid_id: 1 },
            )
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

      if (filteredVendorTrackings.length === 0) {
        return {
          invite_bids: [],
          total: 0,
          page,
          limit,
          total_pages: 0,
          unviewed_count: 0,
        };
      }

      // Build filter for invite bids
      const inviteBidIds = filteredVendorTrackings.map(
        (vt: any) => vt.invite_bid_id,
      );
      const filter: any = {
        _id: { $in: inviteBidIds },
      };

      if (status) {
        filter.status = status;
      }

      if (service_category) {
        filter.service_category = service_category.toUpperCase();
      }

      if (zip_code) {
        filter.zip_code = zip_code;
      }

      // Count unviewed invites BEFORE pagination (using the same filters)
      const unviewedTrackingIds = filteredVendorTrackings
        .filter((tracking: any) => !tracking.viewed)
        .map((vt: any) => vt.invite_bid_id);

      const unviewedFilter = {
        ...filter,
        _id: { $in: unviewedTrackingIds },
      };

      const unviewed_count = await this.inviteBidModel
        .countDocuments(unviewedFilter)
        .exec();

      // Calculate pagination
      const skip = (page - 1) * limit;
      const sort: any = {};
      sort[sort_by] = sort_order === "asc" ? 1 : -1;

      // Execute query with customer population
      const [inviteBids, total] = await Promise.all([
        this.inviteBidModel
          .find(filter)
          .populate("customer_id", "first_name last_name email phone")
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        this.inviteBidModel.countDocuments(filter).exec(),
      ]);

      // Create a map of invite_bid_id to vendor tracking
      const trackingMap = new Map();
      filteredVendorTrackings.forEach((vt: any) => {
        trackingMap.set(vt.invite_bid_id.toString(), vt);
      });

      // Fetch processed quotes for all invite bids
      const processedQuoteIds = inviteBids.map(
        (ib: any) => ib.processed_quote_id,
      );
      const processedQuotes = await this.processedQuoteModel
        .find({ _id: { $in: processedQuoteIds } })
        .lean()
        .exec();

      const processedQuoteMap = new Map();
      processedQuotes.forEach((pq: any) => {
        processedQuoteMap.set(pq._id.toString(), pq);
      });

      // Get all approved bid submissions for this vendor to check for customer details
      const inviteBidObjectIds = inviteBids.map((ib: any) => ib._id);
      const approvedBids = await this.vendorBidSubmissionModel
        .find({
          invite_bid_id: { $in: inviteBidObjectIds },
          vendor_user_id: new Types.ObjectId(vendorUserId),
          status: VendorBidStatus.APPROVED,
        })
        .lean()
        .exec();

      const approvedBidMap = new Map();
      approvedBids.forEach((ab: any) => {
        approvedBidMap.set(ab.invite_bid_id.toString(), ab);
      });

      // Format response
      const formattedInviteBids = inviteBids.map((inviteBid: any) => {
        const vendorTracking = trackingMap.get(inviteBid._id.toString());
        const customer = inviteBid.customer_id as any;
        const processedQuote = processedQuoteMap.get(
          inviteBid.processed_quote_id?.toString(),
        );

        // Check if vendor has approved bid for this invite (to show customer details)
        const approvedBid = approvedBidMap.get(inviteBid._id.toString());
        const customerDetails =
          approvedBid && customer
            ? {
                customer_id: customer._id.toString(),
                customer_name: `${customer.first_name} ${customer.last_name}`,
                customer_email: customer.email,
                customer_phone: customer.phone || null,
              }
            : null;

        return {
          id: inviteBid._id.toString(),
          service_category: inviteBid.service_category,
          other_service_description: inviteBid.other_service_description ?? null,
          zip_code: inviteBid.zip_code,
          status: inviteBid.status,
          line_items: processedQuote
            ? this.formatLineItemsWithoutPrices(processedQuote.line_items || [])
            : [],
          fees_and_taxes_items: processedQuote
            ? this.formatFeesAndTaxesItems(
                processedQuote.fees_and_taxes_items || [],
                processedQuote,
              )
            : [],
          customer_details: customerDetails,
          vendor_invite: vendorTracking
            ? {
                vendor_id: vendorTracking.vendor_id.toString(),
                vendor_user_id: vendorTracking.vendor_user_id.toString(),
                viewed: vendorTracking.viewed,
                viewed_at: vendorTracking.viewed_at,
                responded: vendorTracking.responded,
                responded_at: vendorTracking.responded_at,
                created_at: vendorTracking.created_at,
                updated_at: vendorTracking.updated_at,
              }
            : null,
          quote_upload_id: inviteBid.quote_upload_id?.toString(),
          processed_quote_id: inviteBid.processed_quote_id?.toString(),
          // Keep invite bid timestamps as-is…
          created_at: inviteBid.created_at,
          updated_at: inviteBid.updated_at,
          // …and expose a separate per-vendor "invited_at" based on tracking.updated_at.
          invited_at: vendorTracking?.updated_at || inviteBid.updated_at,
        };
      });

      const total_pages = Math.ceil(total / limit);

      return {
        invite_bids: formattedInviteBids,
        total,
        page,
        limit,
        total_pages,
        unviewed_count,
      };
    } catch (error) {
      this.logger.error(
        `Error getting vendor invite bids: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Mark invite bid as viewed by vendor
   */
  async markAsViewed(inviteBidId: string, vendorUserId: string): Promise<void> {
    try {
      const inviteBid = await this.inviteBidModel.findById(inviteBidId).exec();
      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      const vendorTracking = await this.vendorInviteTrackingModel
        .findOne({
          invite_bid_id: new Types.ObjectId(inviteBidId),
          vendor_user_id: new Types.ObjectId(vendorUserId),
        })
        .exec();

      if (!vendorTracking) {
        throw new NotFoundException("Vendor invite not found");
      }

      if (!vendorTracking.viewed) {
        vendorTracking.viewed = true;
        vendorTracking.viewed_at = new Date();
        await vendorTracking.save();

        // Update total count in invite bid
        inviteBid.total_vendors_viewed += 1;
        await inviteBid.save();
      }
    } catch (error) {
      this.logger.error(
        `Error marking invite bid as viewed: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Resolve vendor payment issues when payment method is updated
   * Marks all failed vendor bid submissions as resolved
   */
  async resolveVendorPaymentIssues(vendorUserId: string): Promise<void> {
    try {
      const vendorUserObjectId = new Types.ObjectId(vendorUserId);
      const now = new Date();

      // Update all failed vendor bid submissions to mark issue as resolved
      // Only update those that haven't been resolved yet
      const result = await this.vendorBidSubmissionModel.updateMany(
        {
          vendor_user_id: vendorUserObjectId,
          vendor_payment_status: "failed",
          $or: [
            { vendor_payment_issue_resolved_at: { $exists: false } },
            { vendor_payment_issue_resolved_at: null },
          ],
        },
        {
          $set: {
            vendor_payment_issue_resolved_at: now,
          },
        },
      );

      if (result.modifiedCount > 0) {
        this.logger.log(
          `Resolved payment issues for vendor ${vendorUserId}. Updated ${result.modifiedCount} bid submission(s).`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error resolving vendor payment issues: ${error.message}`,
        error.stack,
      );
      // Don't throw - this is a background operation
    }
  }

  /**
   * Check if vendor has payment issues
   * Returns payment status information including:
   * - Whether vendor has inactive payment methods
   * - Whether vendor has subscription payment failures
   * - Whether vendor has recent bid payment failures (excluding resolved ones)
   */
  private async checkVendorPaymentStatus(vendorUserId: string): Promise<{
    has_payment_issue: boolean;
    message?: string;
  }> {
    try {
      const vendorUserObjectId = new Types.ObjectId(vendorUserId);

      // Check for inactive payment methods
      const inactivePaymentMethods = await this.paymentMethodModel
        .find({
          user_id: vendorUserObjectId,
          is_active: false,
        })
        .lean()
        .exec();

      // Check for subscription payment failures (past_due, unpaid, etc.)
      const failedSubscriptions = await this.subscriptionModel
        .find({
          user_id: vendorUserObjectId,
          status: {
            $in: ["past_due", "unpaid", "incomplete", "incomplete_expired"],
          },
        })
        .lean()
        .exec();

      // Check for recent bid payment failures (within last 30 days)
      // Exclude those that have been resolved
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const recentBidPaymentFailures = await this.vendorBidSubmissionModel
        .find({
          vendor_user_id: vendorUserObjectId,
          vendor_payment_status: "failed",
          created_at: { $gte: thirtyDaysAgo },
          // Exclude resolved issues
          $or: [
            { vendor_payment_issue_resolved_at: { $exists: false } },
            { vendor_payment_issue_resolved_at: null },
          ],
        })
        .lean()
        .exec();

      // Determine if there's a payment issue
      const hasPaymentIssue =
        inactivePaymentMethods.length > 0 ||
        failedSubscriptions.length > 0 ||
        recentBidPaymentFailures.length > 0;

      let message: string | undefined;
      if (hasPaymentIssue) {
        message =
          "There is an issue with your payment method. Please check your payment method and update it if necessary to continue receiving bids and completing transactions.";
      }

      return {
        has_payment_issue: hasPaymentIssue,
        message,
      };
    } catch (error) {
      this.logger.error(
        `Error checking vendor payment status: ${error.message}`,
        error.stack,
      );
      // Don't throw - return safe default
      return {
        has_payment_issue: false,
      };
    }
  }

  /**
   * Get invite bid by ID for vendor
   */
  async getInviteBidById(
    inviteBidId: string,
    vendorUserId: string,
  ): Promise<any> {
    try {
      if (!Types.ObjectId.isValid(inviteBidId)) {
        throw new BadRequestException(
          "Invalid invite bid ID format. Expected a 24-character hex string.",
        );
      }

      if (!Types.ObjectId.isValid(vendorUserId)) {
        throw new BadRequestException(
          "Invalid vendor user ID format. Expected a 24-character hex string.",
        );
      }

      const inviteBidObjectId = new Types.ObjectId(inviteBidId);
      const vendorUserObjectId = new Types.ObjectId(vendorUserId);

      const inviteBid = await this.inviteBidModel
        .findById(inviteBidObjectId)
        .populate(
          "customer_id",
          "first_name last_name email phone_number country_code address city state country zip_code",
        )
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      const vendorTracking = await this.vendorInviteTrackingModel
        .findOne({
          invite_bid_id: inviteBidObjectId,
          vendor_user_id: vendorUserObjectId,
        })
        .lean()
        .exec();

      if (!vendorTracking) {
        throw new NotFoundException("Vendor invite not found");
      }

      // Mark as viewed if not already viewed
      if (!vendorTracking.viewed) {
        await this.markAsViewed(inviteBidId, vendorUserId);
        // Refresh vendor tracking after update
        const updatedTracking = await this.vendorInviteTrackingModel
          .findOne({
            invite_bid_id: inviteBidObjectId,
            vendor_user_id: vendorUserObjectId,
          })
          .lean()
          .exec();
        if (updatedTracking) {
          Object.assign(vendorTracking, updatedTracking);
        }
      }

      // Fetch processed quote for line items
      const processedQuote = await this.processedQuoteModel
        .findById((inviteBid as any).processed_quote_id)
        .lean()
        .exec();

      const customer = (inviteBid as any).customer_id as any;

      // Fetch vendor bid submission (if any) so we can expose the real bid status
      const vendorBidSubmission = await this.vendorBidSubmissionModel
        .findOne({
          invite_bid_id: inviteBidObjectId,
          vendor_user_id: vendorUserObjectId,
        })
        .lean()
        .exec();

      const vendorBidStatus = vendorBidSubmission?.status || null;

      const fairnessScore =
        processedQuote?.fairness_analysis?.fairness_score ?? null;
      const transparencyScore =
        processedQuote?.transparency_analysis?.transparency_score ?? null;

      // Include full customer details only when this vendor's bid is approved
      const customerDetails =
        vendorBidStatus === VendorBidStatus.APPROVED && customer
          ? {
              customer_id: customer._id.toString(),
              customer_name:
                `${customer.first_name || ""} ${customer.last_name || ""}`.trim() ||
                "Unknown",
              first_name: customer.first_name || null,
              last_name: customer.last_name || null,
              email: customer.email || "",
              phone: customer.phone_number || customer.phone || "",
              phone_number: customer.phone_number || customer.phone || "",
              country_code: customer.country_code || null,
              address: customer.address || null,
              city: customer.city || null,
              state: customer.state || null,
              country: customer.country || null,
              zip_code: customer.zip_code || null,
            }
          : null;
      const result = await this.mergeQuoteAndVendor(
        vendorBidSubmission,
        processedQuote,
      );

      // Check if vendor payment failed for this specific bid (customer tried to approve but vendor payment failed)
      const hasVendorPaymentFailure =
        vendorBidSubmission &&
        vendorBidSubmission.vendor_payment_status === "failed" &&
        (vendorBidStatus === VendorBidStatus.PENDING ||
          vendorBidStatus === VendorBidStatus.REJECTED ||
          vendorBidStatus === VendorBidStatus.CLOSED);

      // Check if payment issue was resolved
      const isPaymentIssueResolved =
        hasVendorPaymentFailure &&
        vendorBidSubmission.vendor_payment_issue_resolved_at;

      const vendorBidTotals =
        processedQuote && vendorBidSubmission
          ? this.calculateVendorBidTotals(vendorBidSubmission, processedQuote)
          : null;

      // Build response object
      const responseObject: any = {
        id: (inviteBid as any)._id.toString(),
        service_category: (inviteBid as any).service_category,
        other_service_description:
          (inviteBid as any).other_service_description ?? null,
        zip_code: (inviteBid as any).zip_code,
        status: vendorBidStatus || (inviteBid as any).status,
        invite_status: (inviteBid as any).status,
        vendor_bid_status: vendorBidStatus,
        vendor_bid_submission_id: vendorBidSubmission?._id?.toString() || null,
        line_items: processedQuote
          ? this.formatLineItemsWithoutPrices(processedQuote.line_items || [])
          : [],
        labor_items: processedQuote?.labor_items || [],
        labor_item_prices: vendorBidSubmission?.labor_item_prices || [],
        fees_and_taxes_items: processedQuote
          ? vendorBidTotals
            ? this.attachVendorFeeAmounts(
                processedQuote.fees_and_taxes_items || [],
                vendorBidSubmission.fee_item_prices || [],
                vendorBidTotals.vendorMaterialTotal,
                vendorBidTotals.vendorLaborTotal,
                processedQuote,
              )
            : this.formatFeesAndTaxesItems(
                processedQuote.fees_and_taxes_items || [],
                processedQuote,
              )
          : [],
        fee_item_prices: vendorBidSubmission?.fee_item_prices || [],
        additional_fees_and_taxes_items:
          vendorBidSubmission?.additional_fees_and_taxes_items || [],
        fairness_score: fairnessScore,
        transparency_score: transparencyScore,
        customer_details: customerDetails,
        vendor_invite: {
          vendor_id: vendorTracking.vendor_id.toString(),
          vendor_user_id: vendorTracking.vendor_user_id.toString(),
          viewed: vendorTracking.viewed,
          viewed_at: vendorTracking.viewed_at,
          responded: vendorTracking.responded,
          responded_at: vendorTracking.responded_at,
        },
        mergedQuoteAndVendor: result,
        quote_upload_id: (inviteBid as any).quote_upload_id?.toString(),
        processed_quote_id: (inviteBid as any).processed_quote_id?.toString(),
        processing_status: processedQuote?.processing_status || null,
        created_at: (inviteBid as any).created_at,
        updated_at: (inviteBid as any).updated_at,
        // Payment status fields
        vendor_payment_status:
          vendorBidSubmission?.vendor_payment_status || null,
        vendor_payment_issue_resolved_at:
          vendorBidSubmission?.vendor_payment_issue_resolved_at || null,
        payment_summary:
          vendorBidSubmission?.payment_summary ||
          (processedQuote && vendorBidSubmission
            ? this.computePaymentSummaryForPendingBid(
                vendorBidSubmission,
                processedQuote,
              )
            : null),
      };

      // Add payment_status if vendor payment failed or was resolved
      if (hasVendorPaymentFailure) {
        if (isPaymentIssueResolved) {
          responseObject.payment_status = {
            has_payment_issue: false,
            is_resolved: true,
            message:
              "Your payment issue has been resolved. The customer can now approve your bid.",
            resolved_at: vendorBidSubmission.vendor_payment_issue_resolved_at,
          };
        } else {
          responseObject.payment_status = {
            has_payment_issue: true,
            message:
              "A customer tried to approve your bid, but there is an issue with your payment method. Please update your payment method to complete the transaction and receive payment.",
          };
        }
      }

      return responseObject;
    } catch (error) {
      this.logger.error(
        `Error getting invite bid by ID: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * COMMENTED OUT: Old flow with quote upload and analysis
   * Submit vendor quote for an invited lead (OLD FLOW)
   */

  async submitVendorBid(
    vendorUserId: string,
    submitDto: SubmitVendorBidOldDto,
  ): Promise<VendorBidSubmissionDocument> {
    try {
      // Validate ObjectIds
      const inviteBidId = new Types.ObjectId(submitDto.invite_bid_id);
      const quoteUploadId = new Types.ObjectId(submitDto.quote_upload_id);

      // Get invite bid
      const inviteBid = await this.inviteBidModel
        .findById(inviteBidId)
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      // Check if invite bid is still active
      if (inviteBid.status !== InviteBidStatus.ACTIVE) {
        throw new BadRequestException(
          `Cannot submit bid for invite bid with status: ${inviteBid.status}`,
        );
      }

      // Get vendor tracking to verify vendor is invited
      const vendorTracking = await this.vendorInviteTrackingModel
        .findOne({
          invite_bid_id: inviteBidId,
          vendor_user_id: new Types.ObjectId(vendorUserId),
        })
        .exec();

      if (!vendorTracking) {
        throw new NotFoundException(
          "You are not invited to this bid or invite not found",
        );
      }

      // Get vendor information
      const vendor = await this.vendorModel
        .findById(vendorTracking.vendor_id)
        .lean()
        .exec();

      if (!vendor) {
        throw new NotFoundException("Vendor not found");
      }

      // Verify quote upload exists and belongs to vendor
      const quoteUpload = await this.quoteUploadModel
        .findById(quoteUploadId)
        .lean()
        .exec();

      if (!quoteUpload) {
        throw new NotFoundException("Quote upload not found");
      }

      if (
        quoteUpload.uploader_id?.toString() !== vendorUserId ||
        quoteUpload.uploader_role !== RoleEnum.VENDOR
      ) {
        throw new BadRequestException(
          "Quote upload does not belong to the authenticated vendor",
        );
      }

      // Check if vendor has already submitted a bid for this invite
      const existingSubmission = await this.vendorBidSubmissionModel
        .findOne({
          invite_bid_id: inviteBidId,
          vendor_user_id: new Types.ObjectId(vendorUserId),
        })
        .exec();

      if (existingSubmission) {
        throw new BadRequestException(
          "You have already submitted a bid for this invite",
        );
      }

      // Create vendor bid submission
      const vendorBidSubmission = new this.vendorBidSubmissionModel({
        invite_bid_id: inviteBidId,
        vendor_id: vendorTracking.vendor_id,
        vendor_user_id: new Types.ObjectId(vendorUserId),
        customer_id: inviteBid.customer_id,
        quote_upload_id: quoteUploadId,
        message_to_customer: submitDto.message_to_customer,
        status: VendorBidStatus.PENDING,
        service_category: inviteBid.service_category,
        zip_code: inviteBid.zip_code,
      });

      const savedSubmission = await vendorBidSubmission.save();

      // Increment vendor quote submissions used count
      try {
        await this.quoteUploadService.incrementQuoteUploadCount(
          vendorUserId,
          RoleEnum.VENDOR,
        );
        this.logger.log(
          `Incremented vendor_quote_submissions_used for vendor user ${vendorUserId}`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to increment vendor_quote_submissions_used: ${error.message}`,
          error.stack,
        );
        // Don't throw - counter increment failure shouldn't break the bid submission flow
      }

      // Start quote processing in the background
      this.triggerQuoteProcessingForVendorBid(
        savedSubmission._id.toString(),
        quoteUploadId.toString(),
      );

      // showCongratulations/showVendorCompanyName not calculated for file-upload flow (processed async)
      const showCongratulationsFileUpload = false;
      const showVendorCompanyNameFileUpload = true;

      // Update vendor tracking to mark as responded
      if (!vendorTracking.responded) {
        vendorTracking.responded = true;
        vendorTracking.responded_at = new Date();
        await vendorTracking.save();

        // Update invite bid total vendors responded count
        inviteBid.total_vendors_responded =
          (inviteBid.total_vendors_responded || 0) + 1;
        await this.inviteBidModel.findByIdAndUpdate(inviteBidId, {
          total_vendors_responded: inviteBid.total_vendors_responded,
        });
      }

      // Get customer information for notification
      const customer = await this.userModel
        .findById(inviteBid.customer_id)
        .lean()
        .exec();

      if (customer) {
        // Get vendor user information for email
        const vendorUser = await this.userModel
          .findById(vendorTracking.vendor_user_id)
          .lean()
          .exec();

        const vendorBusinessName = vendor?.business_name || "Vendor";

        // Send notification to customer
        await this.notificationService
          .createNotification({
            notification_type: NotificationType.NEW_BID,
            related_entity_id: inviteBidId.toString(),
            related_entity_type: "InviteBid",
            recipient_id: customer._id.toString(),
            message: `New bid received from ${vendorBusinessName} for ${inviteBid.service_category} in ${inviteBid.zip_code}`,
            priority_level: NotificationPriority.HIGH,
            link_to_action: `/history/${inviteBid.quote_upload_id.toString()}/invited-vendors/${savedSubmission._id.toString()}`,
            metadata: {
              invite_bid_id: inviteBidId.toString(),
              vendor_bid_submission_id: savedSubmission._id.toString(),
              vendor_id: vendorTracking.vendor_id.toString(),
              service_category: inviteBid.service_category,
              zip_code: inviteBid.zip_code,
            },
          })
          .catch((error) => {
            this.logger.error(
              `Failed to send notification to customer: ${error.message}`,
            );
          });

        // Send email notification to customer
        if (vendorUser) {
          await this.emailService
            .sendMail({
              to: (customer as any).email,
              subject: `New Bid Received: ${inviteBid.service_category} - QuoteCheckIt.com`,
              template: "./customer-new-bid-notification",
              context: {
                firstName: (customer as any).first_name,
                lastName: (customer as any).last_name,
                vendorBusinessName: vendorBusinessName,
                vendorName: vendorUser
                  ? `${(vendorUser as any).first_name} ${(vendorUser as any).last_name}`
                  : "Vendor",
                serviceCategory: inviteBid.service_category,
                zipCode: inviteBid.zip_code,
                inviteBidId: inviteBidId.toString(),
                quoteUploadId: inviteBid.quote_upload_id?.toString() || "",
                vendorBidSubmissionId: savedSubmission._id.toString(),
                messageToCustomer: submitDto.message_to_customer || "",
                showCongratulations: showCongratulationsFileUpload,
                showVendorCompanyName: showVendorCompanyNameFileUpload,
                frontendUrl:
                  process.env.FRONTEND_URL || "http://23.239.4.160:4557",
                logoUrl:
                  process.env.LOGO_URL || "https://quotecheckit.com/logo.png",
                currentYear: new Date().getFullYear(),
              },
            })
            .catch((error) => {
              this.logger.error(
                `Failed to send email to customer: ${error.message}`,
                error.stack,
              );
            });
        }
      }

      this.logger.log(
        `Vendor ${vendorUserId} submitted bid ${savedSubmission._id} for invite bid ${inviteBidId}`,
      );

      // Clear vendor dashboard metrics cache to reflect updated counts
      this.vendorService.clearMetricsCache(vendorUserId);

      return savedSubmission;
    } catch (error) {
      this.logger.error(
        `Error submitting vendor bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * NEW FLOW: Submit vendor bid with unit prices for each item
   * Vendors submit unit prices for each item instead of uploading a quote file
   */
  async submitVendorBidWithPrices(
    vendorUserId: string,
    submitDto: SubmitVendorBidDto,
  ): Promise<VendorBidSubmissionDocument> {
    try {
      // Validate ObjectIds
      const inviteBidId = new Types.ObjectId(submitDto.invite_bid_id);

      // Get invite bid
      const inviteBid = await this.inviteBidModel
        .findById(inviteBidId)
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      // Check if invite bid is still active
      if (inviteBid.status !== InviteBidStatus.ACTIVE) {
        throw new BadRequestException(
          `Cannot submit bid for invite bid with status: ${inviteBid.status}`,
        );
      }

      // Get vendor tracking to verify vendor is invited
      const vendorTracking = await this.vendorInviteTrackingModel
        .findOne({
          invite_bid_id: inviteBidId,
          vendor_user_id: new Types.ObjectId(vendorUserId),
        })
        .exec();

      if (!vendorTracking) {
        throw new NotFoundException(
          "You are not invited to this bid or invite not found",
        );
      }

      // Get vendor information
      const vendor = await this.vendorModel
        .findById(vendorTracking.vendor_id)
        .lean()
        .exec();

      if (!vendor) {
        throw new NotFoundException("Vendor not found");
      }

      // Get customer's processed quote to validate item indices
      const customerProcessedQuote = await this.processedQuoteModel
        .findById((inviteBid as any).processed_quote_id)
        .lean()
        .exec();

      if (!customerProcessedQuote || !customerProcessedQuote.line_items) {
        throw new BadRequestException(
          "Customer quote items not found. Cannot submit bid.",
        );
      }

      const lineItemsCount = customerProcessedQuote.line_items.length;

      // Validate item_prices array
      if (!submitDto.item_prices || submitDto.item_prices.length === 0) {
        throw new BadRequestException(
          "Item prices are required. Please provide unit prices for all items.",
        );
      }

      // Validate that all items have prices and indices are valid
      const itemIndices = new Set<number>();
      for (const itemPrice of submitDto.item_prices) {
        if (
          itemPrice.item_index < 0 ||
          itemPrice.item_index >= lineItemsCount
        ) {
          throw new BadRequestException(
            `Invalid item_index: ${itemPrice.item_index}. Must be between 0 and ${lineItemsCount - 1}.`,
          );
        }
        if (itemIndices.has(itemPrice.item_index)) {
          throw new BadRequestException(
            `Duplicate item_index: ${itemPrice.item_index}. Each item can only have one price.`,
          );
        }
        itemIndices.add(itemPrice.item_index);
        if (itemPrice.unit_price < 0) {
          throw new BadRequestException(
            `Unit price for item ${itemPrice.item_index} must be non-negative.`,
          );
        }
      }

      // Check if all items have prices
      if (itemIndices.size !== lineItemsCount) {
        throw new BadRequestException(
          `Please provide unit prices for all ${lineItemsCount} items.`,
        );
      }

      // Validate labor_item_prices if provided
      const laborItemsCount = customerProcessedQuote.labor_items?.length || 0;
      if (
        submitDto.labor_item_prices &&
        submitDto.labor_item_prices.length > 0
      ) {
        const laborItemIndices = new Set<number>();
        for (const laborItemPrice of submitDto.labor_item_prices) {
          if (
            laborItemPrice.labor_item_index < 0 ||
            laborItemPrice.labor_item_index >= laborItemsCount
          ) {
            throw new BadRequestException(
              `Invalid labor_item_index: ${laborItemPrice.labor_item_index}. Must be between 0 and ${laborItemsCount - 1}.`,
            );
          }
          if (laborItemIndices.has(laborItemPrice.labor_item_index)) {
            throw new BadRequestException(
              `Duplicate labor_item_index: ${laborItemPrice.labor_item_index}. Each labor item can only have one price.`,
            );
          }
          laborItemIndices.add(laborItemPrice.labor_item_index);
          if (laborItemPrice.unit_price < 0) {
            throw new BadRequestException(
              `Unit price for labor item ${laborItemPrice.labor_item_index} must be non-negative.`,
            );
          }
        }
      }

      const feesCount =
        customerProcessedQuote.fees_and_taxes_items?.length || 0;
      this.validateFeeItemPrices(submitDto.fee_item_prices, feesCount, true);

      // Check if vendor has already submitted a bid for this invite
      const existingSubmission = await this.vendorBidSubmissionModel
        .findOne({
          invite_bid_id: inviteBidId,
          vendor_user_id: new Types.ObjectId(vendorUserId),
        })
        .exec();

      if (existingSubmission) {
        throw new BadRequestException(
          "You have already submitted a bid for this invite",
        );
      }

      // Create vendor bid submission with quote_upload_id and item_prices
      const vendorBidSubmission = new this.vendorBidSubmissionModel({
        invite_bid_id: inviteBidId,
        vendor_id: vendorTracking.vendor_id,
        vendor_user_id: new Types.ObjectId(vendorUserId),
        customer_id: inviteBid.customer_id,
        message_to_customer: submitDto.message_to_customer,
        status: VendorBidStatus.PENDING,
        service_category: inviteBid.service_category,
        zip_code: inviteBid.zip_code,
        item_prices: submitDto.item_prices.map((ip) => ({
          item_index: ip.item_index,
          unit_price: ip.unit_price,
        })),
        labor_item_prices: submitDto.labor_item_prices
          ? submitDto.labor_item_prices.map((lip) => ({
              labor_item_index: lip.labor_item_index,
              unit_price: lip.unit_price,
            }))
          : undefined,
        fee_item_prices: this.mapFeeItemPrices(submitDto.fee_item_prices),
        additional_fees_and_taxes_items: this.mapAdditionalFeesAndTaxesItems(
          submitDto.additional_fees_and_taxes_items,
        ),
      });

      const savedSubmission = await vendorBidSubmission.save();

      // Increment vendor quote submissions used count
      try {
        await this.quoteUploadService.incrementQuoteUploadCount(
          vendorUserId,
          RoleEnum.VENDOR,
        );
        this.logger.log(
          `Incremented vendor_quote_submissions_used for vendor user ${vendorUserId}`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to increment vendor_quote_submissions_used: ${error.message}`,
          error.stack,
        );
        // Don't throw - counter increment failure shouldn't break the bid submission flow
      }

      // NO ANALYSIS: Quote processing is commented out - we only store item_prices
      // // Start quote processing in the background
      // this.triggerQuoteProcessingForVendorBid(
      //   savedSubmission._id.toString(),
      //   quoteUploadId.toString()
      // );

      // Update vendor tracking to mark as responded
      if (!vendorTracking.responded) {
        vendorTracking.responded = true;
        vendorTracking.responded_at = new Date();
        await vendorTracking.save();

        // Update invite bid total vendors responded count
        inviteBid.total_vendors_responded =
          (inviteBid.total_vendors_responded || 0) + 1;
        await this.inviteBidModel.findByIdAndUpdate(inviteBidId, {
          total_vendors_responded: inviteBid.total_vendors_responded,
        });
      }

      // Get customer information for notification
      const customer = await this.userModel
        .findById(inviteBid.customer_id)
        .lean()
        .exec();

      if (customer) {
        // Get vendor user information for email
        const vendorUser = await this.userModel
          .findById(vendorTracking.vendor_user_id)
          .lean()
          .exec();

        const vendorBusinessName = vendor?.business_name || "Vendor";

        // Calculate vendor bid total vs customer's existing quote for email customization
        let showCongratulations = false;
        let showVendorCompanyName = true;
        if (customerProcessedQuote?.quote_totals) {
          const customerTotal =
            customerProcessedQuote.quote_totals.grand_total ??
            customerProcessedQuote.quote_totals.subtotal ??
            0;
          const { vendorTotal } = this.calculateVendorBidTotals(
            savedSubmission,
            customerProcessedQuote,
          );
          if (
            Number.isFinite(vendorTotal) &&
            Number.isFinite(customerTotal) &&
            vendorTotal < customerTotal
          ) {
            showCongratulations = true;
            showVendorCompanyName = false;
          }
        }

        // Send notification to customer (omit vendor company name when bid is lower)
        const notificationMessage = showVendorCompanyName
          ? `New bid received from ${vendorBusinessName} for ${inviteBid.service_category} in ${inviteBid.zip_code}`
          : `New bid received for ${inviteBid.service_category} in ${inviteBid.zip_code}`;
        await this.notificationService
          .createNotification({
            notification_type: NotificationType.NEW_BID,
            related_entity_id: inviteBidId.toString(),
            related_entity_type: "InviteBid",
            recipient_id: customer._id.toString(),
            message: notificationMessage,
            priority_level: NotificationPriority.HIGH,
            link_to_action: `/history/${inviteBid.quote_upload_id.toString()}/invited-vendors/${savedSubmission._id.toString()}`,
            metadata: {
              invite_bid_id: inviteBidId.toString(),
              vendor_bid_submission_id: savedSubmission._id.toString(),
              vendor_id: vendorTracking.vendor_id.toString(),
              service_category: inviteBid.service_category,
              zip_code: inviteBid.zip_code,
            },
          })
          .catch((error) => {
            this.logger.error(
              `Failed to send notification to customer: ${error.message}`,
            );
          });

        // Send email notification to customer
        if (vendorUser) {
          await this.emailService
            .sendMail({
              to: (customer as any).email,
              subject: `New Bid Received: ${inviteBid.service_category} - QuoteCheckIt.com`,
              template: "./customer-new-bid-notification",
              context: {
                firstName: (customer as any).first_name,
                lastName: (customer as any).last_name,
                vendorBusinessName: vendorBusinessName,
                vendorName: vendorUser
                  ? `${(vendorUser as any).first_name} ${(vendorUser as any).last_name}`
                  : "Vendor",
                serviceCategory: inviteBid.service_category,
                zipCode: inviteBid.zip_code,
                inviteBidId: inviteBidId.toString(),
                quoteUploadId: inviteBid.quote_upload_id?.toString() || "",
                vendorBidSubmissionId: savedSubmission._id.toString(),
                messageToCustomer: submitDto.message_to_customer || "",
                showCongratulations,
                showVendorCompanyName,
                frontendUrl:
                  process.env.FRONTEND_URL || "http://23.239.4.160:4557",
                logoUrl:
                  process.env.LOGO_URL || "https://quotecheckit.com/logo.png",
                currentYear: new Date().getFullYear(),
              },
            })
            .catch((error) => {
              this.logger.error(
                `Failed to send email to customer: ${error.message}`,
                error.stack,
              );
            });
        }
      }

      this.logger.log(
        `Vendor ${vendorUserId} submitted bid ${savedSubmission._id} for invite bid ${inviteBidId}`,
      );

      // Clear vendor dashboard metrics cache to reflect updated counts
      this.vendorService.clearMetricsCache(vendorUserId);

      return savedSubmission;
    } catch (error) {
      this.logger.error(
        `Error submitting vendor bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Edit vendor bid item unit prices
   * Vendor can only edit when customer has not approved yet
   */
  async editVendorBidItemPrices(
    vendorUserId: string,
    editDto: EditVendorBidItemPricesDto,
  ): Promise<VendorBidSubmissionDocument> {
    try {
      // Validate ObjectId
      const submissionId = new Types.ObjectId(editDto.vendor_bid_submission_id);

      // Get vendor bid submission
      const vendorBidSubmission = await this.vendorBidSubmissionModel
        .findById(submissionId)
        .exec();

      if (!vendorBidSubmission) {
        throw new NotFoundException("Vendor bid submission not found");
      }

      // Verify vendor owns this bid submission
      if (vendorBidSubmission.vendor_user_id.toString() !== vendorUserId) {
        throw new ForbiddenException(
          "You are not authorized to edit this bid submission",
        );
      }

      // Check if customer has already approved - vendor cannot edit if approved
      if (vendorBidSubmission.status === VendorBidStatus.APPROVED) {
        throw new BadRequestException(
          "Cannot edit bid item prices. Customer has already approved this bid.",
        );
      }

      // Check if bid is rejected or closed - vendor cannot edit
      if (
        vendorBidSubmission.status === VendorBidStatus.REJECTED ||
        vendorBidSubmission.status === VendorBidStatus.CLOSED ||
        vendorBidSubmission.status === VendorBidStatus.CANCELLED
      ) {
        throw new BadRequestException(
          `Cannot edit bid item prices. Bid status is ${vendorBidSubmission.status}.`,
        );
      }

      // Get invite bid to access processed quote
      const inviteBid = await this.inviteBidModel
        .findById(vendorBidSubmission.invite_bid_id)
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      // Get customer's processed quote to validate item indices
      const customerProcessedQuote = await this.processedQuoteModel
        .findById((inviteBid as any).processed_quote_id)
        .lean()
        .exec();

      if (!customerProcessedQuote || !customerProcessedQuote.line_items) {
        throw new BadRequestException(
          "Customer quote items not found. Cannot edit bid.",
        );
      }

      const lineItemsCount = customerProcessedQuote.line_items.length;

      // Validate item_prices array
      if (!editDto.item_prices || editDto.item_prices.length === 0) {
        throw new BadRequestException(
          "Item prices are required. Please provide unit prices for all items.",
        );
      }

      // Validate that all items have prices and indices are valid
      const itemIndices = new Set<number>();
      for (const itemPrice of editDto.item_prices) {
        if (
          itemPrice.item_index < 0 ||
          itemPrice.item_index >= lineItemsCount
        ) {
          throw new BadRequestException(
            `Invalid item_index: ${itemPrice.item_index}. Must be between 0 and ${lineItemsCount - 1}.`,
          );
        }
        if (itemIndices.has(itemPrice.item_index)) {
          throw new BadRequestException(
            `Duplicate item_index: ${itemPrice.item_index}. Each item can only have one price.`,
          );
        }
        itemIndices.add(itemPrice.item_index);
        if (itemPrice.unit_price < 0) {
          throw new BadRequestException(
            `Unit price for item ${itemPrice.item_index} must be non-negative.`,
          );
        }
      }

      // Check if all items have prices
      if (itemIndices.size !== lineItemsCount) {
        throw new BadRequestException(
          `Please provide unit prices for all ${lineItemsCount} items.`,
        );
      }

      // Validate labor_item_prices if provided
      const laborItemsCount = customerProcessedQuote.labor_items?.length || 0;
      if (editDto.labor_item_prices && editDto.labor_item_prices.length > 0) {
        const laborItemIndices = new Set<number>();
        for (const laborItemPrice of editDto.labor_item_prices) {
          if (
            laborItemPrice.labor_item_index < 0 ||
            laborItemPrice.labor_item_index >= laborItemsCount
          ) {
            throw new BadRequestException(
              `Invalid labor_item_index: ${laborItemPrice.labor_item_index}. Must be between 0 and ${laborItemsCount - 1}.`,
            );
          }
          if (laborItemIndices.has(laborItemPrice.labor_item_index)) {
            throw new BadRequestException(
              `Duplicate labor_item_index: ${laborItemPrice.labor_item_index}. Each labor item can only have one price.`,
            );
          }
          laborItemIndices.add(laborItemPrice.labor_item_index);
          if (laborItemPrice.unit_price < 0) {
            throw new BadRequestException(
              `Unit price for labor item ${laborItemPrice.labor_item_index} must be non-negative.`,
            );
          }
        }
      }

      const feesCount =
        customerProcessedQuote.fees_and_taxes_items?.length || 0;
      this.validateFeeItemPrices(editDto.fee_item_prices, feesCount, true);

      // Update item prices
      vendorBidSubmission.item_prices = editDto.item_prices.map((ip) => ({
        item_index: ip.item_index,
        unit_price: ip.unit_price,
      }));

      // Update message if provided
      if (editDto.message_to_customer !== undefined) {
        vendorBidSubmission.message_to_customer = editDto.message_to_customer;
      }

      // Update labor_item_prices if provided
      if (editDto.labor_item_prices !== undefined) {
        vendorBidSubmission.labor_item_prices = editDto.labor_item_prices.map(
          (lip) => ({
            labor_item_index: lip.labor_item_index,
            unit_price: lip.unit_price,
          }),
        );
      }

      if (editDto.fee_item_prices !== undefined) {
        vendorBidSubmission.fee_item_prices = this.mapFeeItemPrices(
          editDto.fee_item_prices,
        );
      }

      if (editDto.additional_fees_and_taxes_items !== undefined) {
        vendorBidSubmission.additional_fees_and_taxes_items =
          this.mapAdditionalFeesAndTaxesItems(
            editDto.additional_fees_and_taxes_items,
          );
      }

      const updatedSubmission = await vendorBidSubmission.save();

      this.logger.log(
        `Vendor ${vendorUserId} edited bid item prices for submission ${submissionId}`,
      );

      return updatedSubmission;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      this.logger.error(
        `Error editing vendor bid item prices: ${error.message}`,
        error.stack,
      );
      throw new BadRequestException("Failed to edit vendor bid item prices");
    }
  }

  /**
   * COMMENTED OUT: Old flow with quote upload and analysis
   * Allow vendors to re-upload a quote when previous processing failed
   */

  async reuploadVendorBid(
    vendorUserId: string,
    reuploadDto: ReuploadVendorBidDto,
  ): Promise<VendorBidSubmissionDocument> {
    try {
      const submissionId = new Types.ObjectId(
        reuploadDto.vendor_bid_submission_id,
      );
      const newQuoteUploadId = new Types.ObjectId(reuploadDto.quote_upload_id);

      const vendorBidSubmission = await this.vendorBidSubmissionModel
        .findById(submissionId)
        .exec();

      if (!vendorBidSubmission) {
        throw new NotFoundException("Vendor bid submission not found");
      }

      if (vendorBidSubmission.vendor_user_id.toString() !== vendorUserId) {
        throw new ForbiddenException(
          "You are not authorized to modify this bid submission",
        );
      }

      if (vendorBidSubmission.status !== VendorBidStatus.PENDING) {
        throw new BadRequestException(
          "Re-upload is only allowed while the bid is pending",
        );
      }

      const inviteBid = await this.inviteBidModel
        .findById(vendorBidSubmission.invite_bid_id)
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      if (inviteBid.status !== InviteBidStatus.ACTIVE) {
        throw new BadRequestException(
          `Cannot re-upload for invite bids with status: ${inviteBid.status}`,
        );
      }

      const failedProcessedQuote = await this.processedQuoteModel
        .findOne({
          quote_upload_id: vendorBidSubmission.quote_upload_id,
        })
        .lean()
        .exec();

      if (!failedProcessedQuote) {
        throw new BadRequestException(
          "Previous quote processing result not found for this bid",
        );
      }

      if (failedProcessedQuote.processing_status !== "failed") {
        throw new BadRequestException(
          "Re-upload is only available when the previous analysis failed",
        );
      }

      const newQuoteUpload = await this.quoteUploadModel
        .findById(newQuoteUploadId)
        .lean()
        .exec();

      if (!newQuoteUpload) {
        throw new NotFoundException("Quote upload not found");
      }

      if (
        newQuoteUpload.uploader_id?.toString() !== vendorUserId ||
        newQuoteUpload.uploader_role !== RoleEnum.VENDOR
      ) {
        throw new BadRequestException(
          "Quote upload does not belong to the authenticated vendor",
        );
      }

      vendorBidSubmission.quote_upload_id = newQuoteUploadId;
      vendorBidSubmission.processed_quote_id = undefined;

      if (reuploadDto.message_to_customer !== undefined) {
        vendorBidSubmission.message_to_customer =
          reuploadDto.message_to_customer;
      }

      const updatedSubmission = await vendorBidSubmission.save();

      this.triggerQuoteProcessingForVendorBid(
        updatedSubmission._id.toString(),
        newQuoteUploadId.toString(),
      );

      this.logger.log(
        `Vendor ${vendorUserId} re-uploaded quote for bid ${updatedSubmission._id}, old quote upload ${failedProcessedQuote.quote_upload_id?.toString()}`,
      );

      return updatedSubmission;
    } catch (error) {
      this.logger.error(
        `Error re-uploading vendor bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get all vendor bids for a customer (customer side)
   */
  async getCustomerBids(customerId: string): Promise<any> {
    try {
      // Get all vendor bid submissions for this customer (exclude cancelled bids)
      const bidSubmissions = await this.vendorBidSubmissionModel
        .find({
          customer_id: new Types.ObjectId(customerId),
          status: { $ne: VendorBidStatus.CANCELLED },
        })
        .populate(
          "invite_bid_id",
          "service_category zip_code status created_at",
        )
        .populate("vendor_id", "business_name")
        .populate("vendor_user_id", "first_name last_name email")
        .populate("quote_upload_id", "file_name file_url")
        .populate("processed_quote_id")
        .sort({ created_at: -1 })
        .lean()
        .exec();

      // Format response
      const formattedBids = bidSubmissions.map((bid: any) => {
        const inviteBid = bid.invite_bid_id as any;
        const vendor = bid.vendor_id as any;
        const vendorUser = bid.vendor_user_id as any;
        const quoteUpload = bid.quote_upload_id as any;

        // Include vendor details (always available to customer)
        const vendorDetails = {
          vendor_id: bid.vendor_id.toString(),
          vendor_user_id: bid.vendor_user_id.toString(),
          vendor_business_name: vendor?.business_name || "Unknown",
          vendor_name: vendorUser
            ? `${vendorUser.first_name} ${vendorUser.last_name}`
            : "Unknown",
          vendor_email: vendorUser?.email || "",
          vendor_phone: vendorUser?.phone || null,
        };

        return {
          id: bid._id.toString(),
          invite_bid_id: bid.invite_bid_id.toString(),
          invite_bid_service_category:
            inviteBid?.service_category || bid.service_category,
          invite_bid_zip_code: inviteBid?.zip_code || bid.zip_code,
          invite_bid_status: inviteBid?.status || "unknown",
          vendor: vendorDetails,
          quote_upload_id: bid.quote_upload_id.toString(),
          quote_file_name: quoteUpload?.file_name || "",
          quote_file_url: quoteUpload?.file_url || "",
          processed_quote_id: bid.processed_quote_id?.toString(),
          message_to_customer: bid.message_to_customer,
          status: bid.status,
          customer_viewed: bid.customer_viewed || false,
          customer_viewed_at: bid.customer_viewed_at,
          service_category: bid.service_category,
          zip_code: bid.zip_code,
          // Payment status fields
          vendor_payment_status: bid.vendor_payment_status || null,
          vendor_payment_issue_resolved_at:
            bid.vendor_payment_issue_resolved_at || null,
          created_at: bid.created_at,
          updated_at: bid.updated_at,
        };
      });

      return {
        bids: formattedBids,
        total_bids: formattedBids.length,
        pending_bids: formattedBids.filter(
          (b) => b.status === VendorBidStatus.PENDING,
        ).length,
        approved_bids: formattedBids.filter(
          (b) => b.status === VendorBidStatus.APPROVED,
        ).length,
        rejected_bids: formattedBids.filter(
          (b) => b.status === VendorBidStatus.REJECTED,
        ).length,
        closed_bids: formattedBids.filter(
          (b) => b.status === VendorBidStatus.CLOSED,
        ).length,
        cancelled_bids: formattedBids.filter(
          (b) => b.status === VendorBidStatus.CANCELLED,
        ).length,
      };
    } catch (error) {
      this.logger.error(
        `Error getting customer bids: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get detailed information about a specific vendor bid (customer side)
   */
  async getCustomerBidDetails(
    customerId: string,
    vendorBidSubmissionId: string,
  ): Promise<any> {
    try {
      const bidSubmissionId = new Types.ObjectId(vendorBidSubmissionId);

      // Get bid submission with all populated data (full vendor and user details)
      const bidSubmission: any = await this.vendorBidSubmissionModel
        .findById(bidSubmissionId)
        .populate("invite_bid_id")
        .populate("vendor_id") // Full vendor profile
        .populate(
          "vendor_user_id",
          "first_name last_name email phone_number country_code address city state country zip_code",
        )
        .populate("quote_upload_id")
        .populate("invite_bid_id", "processed_quote_id")
        .lean()
        .exec();

      if (!bidSubmission) {
        throw new NotFoundException("Bid submission not found");
      }
      // Ensure invite_bid_id is an object
      const inviteBidCustomer: any = bidSubmission.invite_bid_id;

      if (!inviteBidCustomer || !inviteBidCustomer.processed_quote_id) {
        throw new BadRequestException(
          "processed_quote_id missing in invite_bid",
        );
      }

      const processedQuoteCustomer = await this.processedQuoteModel
        .findById(new Types.ObjectId(inviteBidCustomer.processed_quote_id))
        .lean()
        .exec();

      if (!processedQuoteCustomer) {
        throw new NotFoundException("Processed quote not found");
      }

      // Verify customer owns this bid
      if (bidSubmission.customer_id.toString() !== customerId) {
        throw new BadRequestException(
          "You are not authorized to view this bid",
        );
      }

      const inviteBid = bidSubmission.invite_bid_id as any;
      const vendor = bidSubmission.vendor_id as any;
      const vendorUser = bidSubmission.vendor_user_id as any;
      const quoteUpload = bidSubmission.quote_upload_id as any;
      let processedQuote = bidSubmission.processed_quote_id as any;

      // If processed quote is not linked yet, try to find it by quote_upload_id
      if (!processedQuote && quoteUpload?._id) {
        const foundProcessedQuote = await this.processedQuoteModel
          .findOne({
            quote_upload_id: quoteUpload._id,
            processing_status: "completed",
          })
          .lean()
          .exec();

        if (foundProcessedQuote) {
          // Update vendor bid submission with processed quote ID
          await this.updateVendorBidWithProcessedQuote(
            vendorBidSubmissionId,
            foundProcessedQuote._id.toString(),
          );
          processedQuote = foundProcessedQuote;
        }
      }

      // Mark as viewed if not already viewed
      if (!bidSubmission.customer_viewed) {
        await this.vendorBidSubmissionModel.findByIdAndUpdate(bidSubmissionId, {
          customer_viewed: true,
          customer_viewed_at: new Date(),
        });
      }

      const vendorId = this.normalizeObjectId(bidSubmission.vendor_id);
      const vendorUserId = this.normalizeObjectId(bidSubmission.vendor_user_id);
      const quoteUploadId = this.normalizeObjectId(
        bidSubmission.quote_upload_id,
      );
      const processedQuoteId = processedQuote?._id
        ? this.normalizeObjectId(processedQuote._id)
        : this.normalizeObjectId(bidSubmission.processed_quote_id);
      const mergedQuoteAndVendor = await this.mergeQuoteAndVendor(
        bidSubmission,
        processedQuoteCustomer,
      );
      const vendorBidTotals = this.calculateVendorBidTotals(
        bidSubmission,
        processedQuoteCustomer,
      );

      return {
        id: bidSubmission._id.toString(),
        vendor_bid_submission_id: bidSubmission._id.toString(),
        invite_bid: {
          id: inviteBid?._id.toString(),
          service_category:
            inviteBid?.service_category || bidSubmission.service_category,
          zip_code: inviteBid?.zip_code || bidSubmission.zip_code,
          status: inviteBid?.status || "unknown",
          created_at: inviteBid?.created_at,
        },
        vendor: {
          id: vendorId,
          user_id: vendorUserId,
          business_name: vendor?.business_name || "Unknown",
          business_license_number: vendor?.business_license_number || null,
          service_categories: vendor?.service_categories || [],
          service_zip_codes: vendor?.service_zip_codes || [],
          service_area: vendor?.service_area || [],
          address: vendor?.address || vendorUser?.address || null,
          rating: vendor?.rating ?? null,
          status: vendor?.status || null,
          business_documents: vendor?.business_documents || [],
          // Contact person details (from user)
          vendor_name: vendorUser
            ? `${vendorUser.first_name || ""} ${vendorUser.last_name || ""}`.trim() ||
              "Unknown"
            : "Unknown",
          first_name: vendorUser?.first_name || null,
          last_name: vendorUser?.last_name || null,
          email: vendorUser?.email || "",
          phone: vendorUser?.phone_number || vendorUser?.phone || "",
          phone_number: vendorUser?.phone_number || vendorUser?.phone || "",
          country_code: vendorUser?.country_code || null,
          // User address (if different from business address)
          city: vendorUser?.city || null,
          state: vendorUser?.state || null,
          country: vendorUser?.country || null,
        },
        quote: {
          upload_id: quoteUploadId,
          file_name: quoteUpload?.file_name || "",
          file_url: quoteUpload?.file_url || "",
          file_size: quoteUpload?.file_size || 0,
          mime_type: quoteUpload?.mime_type || "",
          processed_quote_id: processedQuoteId,
          processed_quote: processedQuote || null,
        },
        message_to_customer: bidSubmission.message_to_customer,
        status: bidSubmission.status,
        customer_viewed: bidSubmission.customer_viewed || false,
        customer_viewed_at: bidSubmission.customer_viewed_at,
        service_category: bidSubmission.service_category,
        zip_code: bidSubmission.zip_code,
        labor_items: processedQuoteCustomer?.labor_items || [],
        labor_item_prices: bidSubmission.labor_item_prices || [],
        fees_and_taxes_items: this.attachVendorFeeAmounts(
          processedQuoteCustomer?.fees_and_taxes_items || [],
          bidSubmission.fee_item_prices || [],
          vendorBidTotals.vendorMaterialTotal,
          vendorBidTotals.vendorLaborTotal,
          processedQuoteCustomer,
        ),
        fee_item_prices: bidSubmission.fee_item_prices || [],
        additional_fees_and_taxes_items:
          bidSubmission.additional_fees_and_taxes_items || [],
        // Payment status fields
        vendor_payment_status: bidSubmission.vendor_payment_status || null,
        vendor_payment_issue_resolved_at:
          bidSubmission.vendor_payment_issue_resolved_at || null,
        payment_summary:
          bidSubmission.payment_summary ||
          (processedQuoteCustomer
            ? this.computePaymentSummaryForPendingBid(
                bidSubmission,
                processedQuoteCustomer,
              )
            : null),
        created_at: bidSubmission.created_at,
        updated_at: bidSubmission.updated_at,

        mergedQuoteAndVendor,
      };
    } catch (error) {
      this.logger.error(
        `Error getting customer bid details: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Combined comparison payload for a customer's invite bid
   * Returns the customer's original quote and all vendor submissions
   */
  async getInviteBidComparison(
    customerId: string,
    filters: {
      quote_upload_id?: string;
      processed_quote_id?: string;
      vendor_id?: string[];
    },
  ): Promise<any> {
    try {
      const inviteBid = await this.findInviteBidForCustomer(
        customerId,
        filters,
      );

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      const inviteQuoteUpload = inviteBid.quote_upload_id as any;
      let inviteProcessedQuote = inviteBid.processed_quote_id as any;

      if (!inviteProcessedQuote) {
        inviteProcessedQuote =
          await this.getCompletedProcessedQuoteForUpload(inviteQuoteUpload);
      }

      // Get customer's line items for comparison
      const customerLineItems = inviteProcessedQuote?.line_items || [];

      // Get all vendors that were actually invited to this invite bid
      const invitedVendors = await this.vendorInviteTrackingModel
        .find({ invite_bid_id: inviteBid._id })
        .select("vendor_id")
        .lean()
        .exec();

      // Extract invited vendor IDs
      const invitedVendorIds = invitedVendors.map(
        (tracking: any) => tracking.vendor_id,
      );

      // If no vendors were invited, return empty vendor bids
      if (invitedVendorIds.length === 0) {
        // Format customer's items for display
        const customer_items = customerLineItems.map(
          (item: any, index: number) => {
            const {
              total_price,
              benchmark_price_range,
              price_deviation_percentage,
              fairness_score,
              ...itemWithoutPrices
            } = item;
            return {
              ...itemWithoutPrices,
              item_index: index,
              unit_price: item.unit_price,
              verdict: item.verdict,
            };
          },
        );

        // Format customer's labor items for display
        const customer_labor_items = (
          inviteProcessedQuote?.labor_items || []
        ).map((laborItem: any, index: number) => {
          return {
            labor_item_index: index,
            item_name: laborItem.item_name || "",
            description: laborItem.description || "",
            labor_hours: Number(laborItem.labor_hours) || 1,
            hourly_rate: laborItem.hourly_rate || null,
            labor_total: laborItem.labor_total || null,
          };
        });

        return {
          invite_bid: {
            id: inviteBid._id.toString(),
            customer_id: inviteBid.customer_id.toString(),
            service_category: inviteBid.service_category,
            other_service_description:
              inviteBid.other_service_description ?? null,
            zip_code: inviteBid.zip_code,
            status: inviteBid.status,
            total_vendors_invited: inviteBid.total_vendors_invited,
            total_vendors_viewed: inviteBid.total_vendors_viewed,
            total_vendors_responded: inviteBid.total_vendors_responded,
            quote_upload_id: this.normalizeObjectId(inviteQuoteUpload),
            processed_quote_id: this.normalizeObjectId(inviteProcessedQuote),
            created_at: inviteBid.created_at,
            updated_at: inviteBid.updated_at,
          },
          customer_items: customer_items,
          customer_labor_items: customer_labor_items,
          customer_fees_and_taxes_items: this.formatFeesAndTaxesItems(
            inviteProcessedQuote?.fees_and_taxes_items || [],
            inviteProcessedQuote,
          ),
          vendor_bids: [],
          statistics: {
            total_vendor_bids: 0,
            pending_bids: 0,
            approved_bids: 0,
            rejected_bids: 0,
            closed_bids: 0,
          },
        };
      }

      // Build query for vendor bids - only from invited vendors (exclude cancelled)
      const vendorBidQuery: any = {
        invite_bid_id: inviteBid._id,
        vendor_id: { $in: invitedVendorIds },
        status: { $ne: VendorBidStatus.CANCELLED },
      };

      // If vendor_id filter is provided, intersect with invited vendors
      // Only return vendors that were both invited AND in the filter array
      if (filters.vendor_id && filters.vendor_id.length > 0) {
        const filterVendorIds = filters.vendor_id.map(
          (id) => new Types.ObjectId(id),
        );
        // Convert invited vendor IDs to strings for comparison
        const invitedVendorIdStrings = invitedVendorIds.map((id) =>
          id.toString(),
        );
        // Intersect: only vendors that are in both arrays
        const intersectedVendorIds = filterVendorIds.filter((filterId) =>
          invitedVendorIdStrings.includes(filterId.toString()),
        );

        // If no vendors match both criteria, return empty result
        if (intersectedVendorIds.length === 0) {
          // Format customer's items for display
          const customer_items = customerLineItems.map(
            (item: any, index: number) => {
              const {
                total_price,
                benchmark_price_range,
                price_deviation_percentage,
                fairness_score,
                ...itemWithoutPrices
              } = item;
              return {
                ...itemWithoutPrices,
                item_index: index,
                unit_price: item.unit_price,
                verdict: item.verdict,
              };
            },
          );

          // Format customer's labor items for display
          const customer_labor_items = (
            inviteProcessedQuote?.labor_items || []
          ).map((laborItem: any, index: number) => {
            return {
              labor_item_index: index,
              item_name: laborItem.item_name || "",
              description: laborItem.description || "",
              labor_hours: Number(laborItem.labor_hours) || 1,
              hourly_rate: laborItem.hourly_rate || null,
              labor_total: laborItem.labor_total || null,
            };
          });

          return {
            invite_bid: {
              id: inviteBid._id.toString(),
              customer_id: inviteBid.customer_id.toString(),
              service_category: inviteBid.service_category,
              other_service_description:
                inviteBid.other_service_description ?? null,
              zip_code: inviteBid.zip_code,
              status: inviteBid.status,
              total_vendors_invited: inviteBid.total_vendors_invited,
              total_vendors_viewed: inviteBid.total_vendors_viewed,
              total_vendors_responded: inviteBid.total_vendors_responded,
              quote_upload_id: this.normalizeObjectId(inviteQuoteUpload),
              processed_quote_id: this.normalizeObjectId(inviteProcessedQuote),
              created_at: inviteBid.created_at,
              updated_at: inviteBid.updated_at,
            },
            customer_items: customer_items,
            customer_labor_items: customer_labor_items,
            vendor_bids: [],
            statistics: {
              total_vendor_bids: 0,
              pending_bids: 0,
              approved_bids: 0,
              rejected_bids: 0,
              closed_bids: 0,
              cancelled_bids: 0,
            },
          };
        }

        vendorBidQuery.vendor_id = {
          $in: intersectedVendorIds,
        };
      }

      const vendorBids = await this.vendorBidSubmissionModel
        .find(vendorBidQuery)
        .populate(
          "vendor_id",
          "business_name service_categories service_zip_codes",
        )
        .populate("vendor_user_id", "first_name last_name email phone")
        .populate("quote_upload_id")
        .populate("processed_quote_id")
        .sort({ created_at: -1 })
        .lean()
        .exec();

      const formattedVendorBids = [];

      for (const bid of vendorBids) {
        const vendor = bid.vendor_id as any;
        const vendorUser = bid.vendor_user_id as any;
        const bidQuoteUpload = bid.quote_upload_id as any;
        let bidProcessedQuote = bid.processed_quote_id as any;

        // NEW FLOW: Use item_prices from bid submission instead of processed quote
        const itemPrices = bid.item_prices || [];
        const laborItemPrices = bid.labor_item_prices || [];
        const feeItemPrices = bid.fee_item_prices || [];

        // Build items with vendor prices by merging customer items with vendor prices
        const items_with_vendor_prices = customerLineItems.map(
          (item: any, index: number) => {
            const vendorPrice = itemPrices.find(
              (ip: any) => ip.item_index === index,
            );
            return {
              item_name: item.item_name || "",
              description: item.description || "",
              quantity: Number(item.quantity) || 1,
              classification_tag: item.classification_tag || "Other",
              model_number: item.model_number || null,
              brand: item.brand || null,
              warranty_info: item.warranty_info || null,
              // Vendor's unit price for this item
              vendor_unit_price: vendorPrice ? vendorPrice.unit_price : null,
              // Calculate total price (quantity * unit_price)
              vendor_total_price: vendorPrice
                ? (Number(item.quantity) || 1) * vendorPrice.unit_price
                : null,
            };
          },
        );

        // Build labor items with vendor prices by merging customer labor items with vendor labor prices
        const customerLaborItems = inviteProcessedQuote?.labor_items || [];
        const labor_items_with_vendor_prices = customerLaborItems.map(
          (laborItem: any, index: number) => {
            const vendorLaborPrice = laborItemPrices.find(
              (lip: any) => lip.labor_item_index === index,
            );
            const hours = Number(laborItem.labor_hours) || 1;
            return {
              item_name: laborItem.item_name || "",
              description: laborItem.description || "",
              labor_hours: hours,
              hourly_rate: laborItem.hourly_rate || null,
              labor_total: laborItem.labor_total || null,
              // Vendor's unit price (hourly rate) for this labor item
              vendor_unit_price: vendorLaborPrice
                ? vendorLaborPrice.unit_price
                : null,
              // Calculate total price (labor_hours * unit_price)
              vendor_total_price: vendorLaborPrice
                ? hours * vendorLaborPrice.unit_price
                : null,
            };
          },
        );

        const customerFeeItems = inviteProcessedQuote?.fees_and_taxes_items || [];
        const vendorBidTotals = this.calculateVendorBidTotals(
          bid,
          inviteProcessedQuote,
        );
        const fees_and_taxes_items_with_vendor_amounts =
          this.attachVendorFeeAmounts(
            customerFeeItems,
            feeItemPrices,
            vendorBidTotals.vendorMaterialTotal,
            vendorBidTotals.vendorLaborTotal,
            inviteProcessedQuote,
          );

        // COMMENTED OUT: Old flow with processed quote
        // if (!bidProcessedQuote) {
        //   bidProcessedQuote =
        //     await this.getCompletedProcessedQuoteForUpload(bidQuoteUpload);
        //
        //   if (bidProcessedQuote && !bid.processed_quote_id) {
        //     await this.updateVendorBidWithProcessedQuote(
        //       bid._id.toString(),
        //       bidProcessedQuote._id.toString()
        //     );
        //   }
        // }

        formattedVendorBids.push({
          id: bid._id.toString(),
          vendor_bid_submission_id: bid._id.toString(),
          status: bid.status,
          message_to_customer: bid.message_to_customer || "",
          customer_viewed: bid.customer_viewed || false,
          customer_viewed_at: bid.customer_viewed_at || null,
          created_at: bid.created_at,
          updated_at: bid.updated_at,
          vendor: {
            vendor_id: this.normalizeObjectId(vendor),
            vendor_user_id: this.normalizeObjectId(vendorUser),
            vendor_business_name: vendor?.business_name || "Unknown",
            vendor_contact_name: vendorUser
              ? `${vendorUser.first_name} ${vendorUser.last_name}`
              : "Unknown",
            vendor_email: vendorUser?.email || "",
            vendor_phone: vendorUser?.phone || "",
            service_categories: vendor?.service_categories || [],
            service_zip_codes: vendor?.service_zip_codes || [],
          },
          // NEW: Items with vendor prices
          items: items_with_vendor_prices,
          // NEW: Labor items with vendor prices
          labor_items: labor_items_with_vendor_prices,
          labor_item_prices: laborItemPrices,
          fees_and_taxes_items: fees_and_taxes_items_with_vendor_amounts,
          fee_item_prices: feeItemPrices,
          additional_fees_and_taxes_items:
            bid.additional_fees_and_taxes_items || [],
          // COMMENTED OUT: Old flow with quote upload and processed quote
          // quote: {
          //   quote_upload: this.buildQuoteUploadResponse(bidQuoteUpload),
          //   processed_quote:
          //     this.buildProcessedQuoteResponse(bidProcessedQuote),
          // },
        });
      }

      const statistics = vendorBids.reduce(
        (acc, bid) => {
          acc.total_vendor_bids += 1;
          acc.pending_bids += bid.status === VendorBidStatus.PENDING ? 1 : 0;
          acc.approved_bids += bid.status === VendorBidStatus.APPROVED ? 1 : 0;
          acc.rejected_bids += bid.status === VendorBidStatus.REJECTED ? 1 : 0;
          acc.closed_bids += bid.status === VendorBidStatus.CLOSED ? 1 : 0;
          acc.cancelled_bids +=
            bid.status === VendorBidStatus.CANCELLED ? 1 : 0;
          return acc;
        },
        {
          total_vendor_bids: 0,
          pending_bids: 0,
          approved_bids: 0,
          rejected_bids: 0,
          closed_bids: 0,
          cancelled_bids: 0,
        },
      );

      // Format customer's items for display
      const customer_items = customerLineItems.map(
        (item: any, index: number) => {
          const {
            total_price,
            benchmark_price_range,
            price_deviation_percentage,
            fairness_score,
            ...itemWithoutPrices
          } = item;
          return {
            ...itemWithoutPrices,
            item_index: index,
            unit_price: item.unit_price,
            verdict: item.verdict,
          };
        },
      );

      // Format customer's labor items for display
      const customer_labor_items = (
        inviteProcessedQuote?.labor_items || []
      ).map((laborItem: any, index: number) => {
        return {
          labor_item_index: index,
          item_name: laborItem.item_name || "",
          description: laborItem.description || "",
          labor_hours: Number(laborItem.labor_hours) || 1,
          hourly_rate: laborItem.hourly_rate || null,
          labor_total: laborItem.labor_total || null,
        };
      });

      return {
        invite_bid: {
          id: inviteBid._id.toString(),
          customer_id: inviteBid.customer_id.toString(),
          service_category: inviteBid.service_category,
          other_service_description:
            inviteBid.other_service_description ?? null,
          zip_code: inviteBid.zip_code,
          status: inviteBid.status,
          total_vendors_invited: inviteBid.total_vendors_invited,
          total_vendors_viewed: inviteBid.total_vendors_viewed,
          total_vendors_responded: inviteBid.total_vendors_responded,
          quote_upload_id: this.normalizeObjectId(inviteQuoteUpload),
          processed_quote_id: this.normalizeObjectId(inviteProcessedQuote),
          created_at: inviteBid.created_at,
          updated_at: inviteBid.updated_at,
        },
        // NEW: Customer items (without prices, just for reference)
        customer_items: customer_items,
        // NEW: Customer labor items (without prices, just for reference)
        customer_labor_items: customer_labor_items,
        customer_fees_and_taxes_items: this.formatFeesAndTaxesItems(
          inviteProcessedQuote?.fees_and_taxes_items || [],
          inviteProcessedQuote,
        ),
        // COMMENTED OUT: Old flow with quote upload and processed quote
        // customer_quote: {
        //   quote_upload: this.buildQuoteUploadResponse(inviteQuoteUpload),
        //   processed_quote:
        //     this.buildProcessedQuoteResponse(inviteProcessedQuote),
        // },
        vendor_bids: formattedVendorBids,
        statistics,
      };
    } catch (error) {
      this.logger.error(
        `Error getting invite bid comparison: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Compute payment_summary for a pending bid (when not yet approved).
   * Uses same logic as approveBid: original total, vendor total, savings, fees.
   */
  private computePaymentSummaryForPendingBid(
    submission: {
      item_prices?: Array<{ item_index: number; unit_price: number }>;
      labor_item_prices?: Array<{
        labor_item_index: number;
        unit_price: number;
      }>;
      fee_item_prices?: Array<{ fee_item_index: number; amount: number }>;
      additional_fees_and_taxes_items?: Array<{
        item_name?: string;
        description?: string;
        fee_type?: string;
        amount?: number;
      }>;
    },
    processedQuote: {
      line_items?: any[];
      labor_items?: any[];
      fees_and_taxes_items?: any[];
      quote_totals?: { grand_total?: number; subtotal?: number };
    },
  ): {
    currency: string;
    original_total_cents: number;
    vendor_total_cents: number;
    savings_cents: number;
    customer_fee_cents: number;
    vendor_fee_cents: number;
  } | null {
    if (!processedQuote?.quote_totals) return null;
    const originalTotal =
      processedQuote.quote_totals.grand_total ??
      processedQuote.quote_totals.subtotal;
    if (originalTotal === undefined || originalTotal === null) return null;

    const { vendorTotal } = this.calculateVendorBidTotals(
      submission,
      processedQuote,
    );
    if (!Number.isFinite(vendorTotal) || vendorTotal < 0) return null;

    const savings = Math.max(0, Number(originalTotal) - vendorTotal);
    const customerFee = Math.min(savings * 0.1, 100);
    const vendorFee = Math.min(vendorTotal * 0.1, 100);
    const toCents = (amount: number) =>
      Math.max(0, Math.round(Number(amount || 0) * 100));

    return {
      currency: "usd",
      original_total_cents: toCents(originalTotal),
      vendor_total_cents: toCents(vendorTotal),
      savings_cents: toCents(savings),
      customer_fee_cents: toCents(customerFee),
      vendor_fee_cents: toCents(vendorFee),
    };
  }

  /**
   * List vendors invited to a customer's invite bid (business info only)
   */
  async getCustomerInvitedVendors(
    customerId: string,
    filters: {
      quote_upload_id?: string;
      processed_quote_id?: string;
    },
  ): Promise<any> {
    try {
      const inviteBid = await this.findInviteBidForCustomer(
        customerId,
        filters,
      );

      if (!inviteBid) {
        return {
          invite_bid: null,
          vendors: [],
          statistics: {
            total_vendors: 0,
            vendors_viewed: 0,
            vendors_responded: 0,
          },
        };
      }

      const trackingEntries = await this.vendorInviteTrackingModel
        .find({ invite_bid_id: inviteBid._id })
        .populate(
          "vendor_id",
          "business_name service_categories service_zip_codes status",
        )
        .sort({ created_at: 1 })
        .lean()
        .exec();

      // Get all vendor bid submissions for this invite bid to map submission IDs
      const vendorBidSubmissions = await this.vendorBidSubmissionModel
        .find({ invite_bid_id: inviteBid._id })
        .select(
          "_id vendor_id vendor_user_id status processed_quote_id customer_payment_status vendor_payment_status customer_payment_intent_id vendor_payment_intent_id customer_payment_error_code customer_payment_error_message vendor_payment_error_code vendor_payment_error_message vendor_payment_issue_resolved_at payment_summary item_prices labor_item_prices fee_item_prices additional_fees_and_taxes_items",
        )
        .lean()
        .exec();

      // Fetch invite bid's processed quote (customer's original) for payment_summary computation
      let customerProcessedQuote: any = null;
      if (inviteBid.processed_quote_id) {
        customerProcessedQuote = await this.processedQuoteModel
          .findById(inviteBid.processed_quote_id)
          .select("line_items labor_items fees_and_taxes_items quote_totals")
          .lean()
          .exec();
      }

      // Get all processed quote IDs from submissions
      const processedQuoteIds = vendorBidSubmissions
        .filter((sub: any) => sub.processed_quote_id)
        .map((sub: any) => sub.processed_quote_id);

      // Fetch all processed quotes to get their processing status
      const processedQuotes = await this.processedQuoteModel
        .find({
          _id: { $in: processedQuoteIds },
        })
        .select("_id processing_status")
        .lean()
        .exec();

      // Create a map of processed_quote_id to processing_status
      const processedQuoteMap = new Map();
      processedQuotes.forEach((pq: any) => {
        processedQuoteMap.set(pq._id.toString(), pq.processing_status);
      });

      // Create a map of vendor_id to submission_id for quick lookup
      const submissionMap = new Map();
      vendorBidSubmissions.forEach((submission: any) => {
        const vendorId = this.normalizeObjectId(submission.vendor_id);
        const processedQuoteId = submission.processed_quote_id
          ? submission.processed_quote_id.toString()
          : null;
        const processingStatus = processedQuoteId
          ? processedQuoteMap.get(processedQuoteId) || null
          : null;

        // Use stored payment_summary if present; otherwise compute for pending bids
        let paymentSummary = submission.payment_summary || null;
        if (!paymentSummary && customerProcessedQuote) {
          paymentSummary = this.computePaymentSummaryForPendingBid(
            submission,
            customerProcessedQuote,
          );
        }

        submissionMap.set(vendorId, {
          id: submission._id.toString(),
          status: submission.status,
          processed_quote_id: processedQuoteId,
          quote_processing_status: processingStatus,
          customer_payment_status: submission.customer_payment_status || null,
          vendor_payment_status: submission.vendor_payment_status || null,
          vendor_payment_issue_resolved_at:
            submission.vendor_payment_issue_resolved_at || null,
          customer_payment_intent_id:
            submission.customer_payment_intent_id || null,
          vendor_payment_intent_id: submission.vendor_payment_intent_id || null,
          customer_payment_error_code:
            submission.customer_payment_error_code || null,
          customer_payment_error_message:
            submission.customer_payment_error_message || null,
          vendor_payment_error_code:
            submission.vendor_payment_error_code || null,
          vendor_payment_error_message:
            submission.vendor_payment_error_message || null,
          payment_summary: paymentSummary,
        });
      });

      const vendors = trackingEntries.map((entry: any) => {
        const vendor = entry.vendor_id as any;
        const vendorId = this.normalizeObjectId(entry.vendor_id);
        const submissionDetails = submissionMap.get(vendorId) || null;
        const vendorSubmissionStatus = submissionDetails?.status || null;
        const customerDecision = vendorSubmissionStatus || null;
        const hasSubmittedQuote = !!submissionDetails?.id;
        const quoteProcessingStatus =
          submissionDetails?.quote_processing_status || null;

        return {
          invite_tracking_id: entry._id.toString(),
          vendor_id: vendorId,
          vendor_business_name: vendor?.business_name || "Unknown",
          vendor_status: vendor?.status || null,
          service_categories: vendor?.service_categories || [],
          service_zip_codes: vendor?.service_zip_codes || [],
          vendor_submission_id: submissionDetails?.id || null,
          vendor_submission_status: vendorSubmissionStatus,
          customer_decision: customerDecision,
          has_submitted_quote: hasSubmittedQuote,
          quote_processing_status: quoteProcessingStatus,
          viewed: entry.cancelled_by_vendor ? false : entry.viewed || false,
          viewed_at: entry.cancelled_by_vendor ? null : entry.viewed_at || null,
          responded: entry.cancelled_by_vendor
            ? false
            : entry.responded || false,
          responded_at: entry.cancelled_by_vendor
            ? null
            : entry.responded_at || null,
          cancelled_by_vendor: entry.cancelled_by_vendor || false,
          cancelled_at: entry.cancelled_at || null,
          invited_at: entry.created_at || null,
          updated_at: entry.updated_at || null,
          // Bid payment fields
          customer_payment_status:
            submissionDetails?.customer_payment_status || null,
          vendor_payment_status:
            submissionDetails?.vendor_payment_status || null,
          vendor_payment_issue_resolved_at:
            submissionDetails?.vendor_payment_issue_resolved_at || null,
          customer_payment_intent_id:
            submissionDetails?.customer_payment_intent_id || null,
          vendor_payment_intent_id:
            submissionDetails?.vendor_payment_intent_id || null,
          customer_payment_error_code:
            submissionDetails?.customer_payment_error_code || null,
          customer_payment_error_message:
            submissionDetails?.customer_payment_error_message || null,
          vendor_payment_error_code:
            submissionDetails?.vendor_payment_error_code || null,
          vendor_payment_error_message:
            submissionDetails?.vendor_payment_error_message || null,
          payment_summary: submissionDetails?.payment_summary || null,
        };
      });

      const statistics = {
        total_vendors: vendors.length,
        vendors_viewed: vendors.filter((v) => v.viewed).length,
        vendors_responded: vendors.filter((v) => v.responded).length,
      };

      return {
        invite_bid: {
          id: inviteBid._id.toString(),
          service_category: inviteBid.service_category,
          other_service_description:
            inviteBid.other_service_description ?? null,
          zip_code: inviteBid.zip_code,
          status: inviteBid.status,
          total_vendors_invited: inviteBid.total_vendors_invited,
          total_vendors_viewed: inviteBid.total_vendors_viewed,
          total_vendors_responded: inviteBid.total_vendors_responded,
          created_at: inviteBid.created_at,
          updated_at: inviteBid.updated_at,
        },
        vendors,
        statistics,
      };
    } catch (error) {
      this.logger.error(
        `Error getting invited vendors: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Approve a vendor bid (customer side)
   * When a bid is approved, all other pending bids for the same invite are closed
   */
  async approveBid(
    customerId: string,
    approveDto: ApproveBidDto,
  ): Promise<VendorBidSubmissionDocument | any> {
    try {
      const bidSubmissionId = new Types.ObjectId(
        approveDto.vendor_bid_submission_id,
      );

      // Get bid submission
      const bidSubmission = await this.vendorBidSubmissionModel
        .findById(bidSubmissionId)
        .exec();

      if (!bidSubmission) {
        throw new NotFoundException("Bid submission not found");
      }

      // Verify customer owns this bid
      if (bidSubmission.customer_id.toString() !== customerId) {
        throw new BadRequestException(
          "You are not authorized to approve this bid",
        );
      }

      // Check if bid is already approved or rejected
      if (bidSubmission.status === VendorBidStatus.APPROVED) {
        throw new BadRequestException("Bid is already approved");
      }

      if (bidSubmission.status === VendorBidStatus.REJECTED) {
        throw new BadRequestException("Cannot approve a rejected bid");
      }

      // Reset payment status fields for pending bids to allow retry after payment failures
      // This allows users to retry approval after fixing their payment method
      if (bidSubmission.status === VendorBidStatus.PENDING) {
        // Only reset if there was a previous failure - allow fresh attempt
        if (bidSubmission.customer_payment_status === "failed") {
          bidSubmission.customer_payment_status = "not_required";
          (bidSubmission as any).customer_payment_error_code = undefined;
          (bidSubmission as any).customer_payment_error_message = undefined;
          bidSubmission.customer_payment_intent_id = undefined;
        }

        if (bidSubmission.vendor_payment_status === "failed") {
          bidSubmission.vendor_payment_status = "not_required";
          (bidSubmission as any).vendor_payment_error_code = undefined;
          (bidSubmission as any).vendor_payment_error_message = undefined;
          bidSubmission.vendor_payment_intent_id = undefined;
        }
      }

      // Get invite bid and processed quote to calculate savings and fees
      const inviteBid = await this.inviteBidModel
        .findById(bidSubmission.invite_bid_id)
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      const processedQuote = await this.processedQuoteModel
        .findById(inviteBid.processed_quote_id)
        .lean()
        .exec();

      if (!processedQuote || !processedQuote.quote_totals) {
        throw new BadRequestException(
          "Cannot approve bid because original quote totals are unavailable",
        );
      }

      const originalTotal =
        processedQuote.quote_totals.grand_total ??
        processedQuote.quote_totals.subtotal;

      if (originalTotal === undefined || originalTotal === null) {
        throw new BadRequestException(
          "Cannot approve bid because original quote total is missing",
        );
      }

      const { vendorTotal } = this.calculateVendorBidTotals(
        bidSubmission,
        processedQuote,
      );

      if (!Number.isFinite(vendorTotal) || vendorTotal < 0) {
        throw new BadRequestException(
          "Unable to calculate vendor total for payment",
        );
      }

      const savings = Math.max(0, Number(originalTotal) - vendorTotal);
      console.log(originalTotal, vendorTotal);
      const customerFee = Math.min(savings * 0.1, 100);
      const vendorFee = Math.min(vendorTotal * 0.1, 100);

      const toCents = (amount: number) =>
        Math.max(0, Math.round(Number(amount || 0) * 100));

      const customerFeeCents = toCents(customerFee);
      const vendorFeeCents = toCents(vendorFee);

      const customer = await this.userModel
        .findById(bidSubmission.customer_id)
        .lean()
        .exec();

      const vendorUserRecord = await this.userModel
        .findById(bidSubmission.vendor_user_id)
        .lean()
        .exec();

      const vendorRecord = await this.vendorModel
        .findById(bidSubmission.vendor_id)
        .lean()
        .exec();

      if (!customer) {
        throw new NotFoundException("Customer not found");
      }

      if (!vendorUserRecord) {
        throw new NotFoundException("Vendor user not found");
      }

      if (!vendorRecord) {
        throw new NotFoundException("Vendor not found");
      }

      const vendorUnavailable =
        vendorRecord.status !== VendorStatusEnum.VERIFIED ||
        vendorUserRecord.status !== UserStatusEnum.ACTIVE;

      if (vendorUnavailable) {
        throw new BadRequestException(
          "Vendor account has issues. Please choose another vendor.",
        );
      }

      let customerPaymentIntentId: string | undefined;
      let vendorPaymentIntentId: string | undefined;
      let customerPaymentStatus:
        | "not_required"
        | "authorized"
        | "captured"
        | "failed" = "not_required";
      let vendorPaymentStatus:
        | "not_required"
        | "authorized"
        | "captured"
        | "failed" = "not_required";

      // Step 1: Authorize customer payment first
      if (customerFeeCents > 0) {
        if (
          !customer.stripe_customer_id ||
          !customer.default_payment_method_id
        ) {
          throw new BadRequestException(
            "Customer payment method not set. Please add a card before approving the bid.",
          );
        }

        try {
          const intent =
            await this.stripeService.createManualCapturePaymentIntent({
              amount_cents: customerFeeCents,
              customer_id: customer.stripe_customer_id,
              payment_method_id: customer.default_payment_method_id,
              description:
                "QuoteCheckIt customer success fee (10% capped at $100)",
              metadata: {
                invite_bid_id: bidSubmission.invite_bid_id.toString(),
                vendor_bid_submission_id: bidSubmission._id.toString(),
                role: "customer",
              },
            });

          customerPaymentIntentId = intent.id;
          customerPaymentStatus = "authorized";
        } catch (error) {
          const { code, message } = this.extractPaymentErrorInfo(error);

          bidSubmission.customer_payment_status = "failed";
          bidSubmission.customer_payment_intent_id =
            (error as any)?.raw?.payment_intent?.id || customerPaymentIntentId;
          (bidSubmission as any).customer_payment_error_code = code;
          (bidSubmission as any).customer_payment_error_message = message;

          await bidSubmission
            .save()
            .catch((saveErr) =>
              this.logger.error(
                `Failed to save customer payment failure on bid ${bidSubmission._id}: ${
                  (saveErr as any)?.message
                }`,
                (saveErr as any)?.stack,
              ),
            );

          await this.sendCustomerPaymentFailureEmail(
            customer,
            message ||
              "We could not authorize your card for the QuoteCheckIt 10% savings fee. Please update your payment method or try a different card.",
          );

          // Send notification to customer about payment failure
          try {
            const quoteUploadId = inviteBid.quote_upload_id?.toString() || "";
            await this.notificationService.createNotification({
              notification_type: NotificationType.FAILED_PAYMENT,
              related_entity_id: bidSubmission.invite_bid_id.toString(),
              related_entity_type: "InviteBid",
              recipient_id: customer._id.toString(),
              message:
                message ||
                "We could not authorize your card for the QuoteCheckIt 10% savings fee. Please update your payment method or try a different card.",
              priority_level: NotificationPriority.HIGH,
              link_to_action: `/history/${quoteUploadId}/invited-vendors`,
              metadata: {
                invite_bid_id: bidSubmission.invite_bid_id.toString(),
                vendor_bid_submission_id: bidSubmission._id.toString(),
                quote_upload_id: quoteUploadId,
                error_code: code,
                error_message: message,
              },
            });
          } catch (notifError) {
            this.logger.error(
              `Failed to send payment failure notification to customer: ${notifError.message}`,
            );
          }

          throw new BadRequestException(
            "We couldn't process your payment while approving this bid. Your card could not be authorized for the QuoteCheckIt service fee. Please update your payment method in Account Settings and try again.",
          );
        }
      }

      // Step 2: Only proceed to vendor authorization if customer authorization succeeded
      // Note: If customer authorization failed, exception was already thrown in catch block above

      // Step 3: Authorize vendor payment (only if customer authorization is good)
      if (vendorFeeCents > 0) {
        if (
          !vendorUserRecord.stripe_customer_id ||
          !vendorUserRecord.default_payment_method_id
        ) {
          // Cancel customer authorization if vendor cannot be charged
          if (
            customerPaymentIntentId &&
            customerPaymentStatus === "authorized"
          ) {
            await this.safeCancelPaymentIntent(customerPaymentIntentId);
            customerPaymentStatus = "failed";
          }

          throw new BadRequestException(
            "We can't approve this bid right now due to a temporary issue on vendor side.",
          );
        }

        try {
          const intent =
            await this.stripeService.createManualCapturePaymentIntent({
              amount_cents: vendorFeeCents,
              customer_id: vendorUserRecord.stripe_customer_id,
              payment_method_id: vendorUserRecord.default_payment_method_id,
              description:
                "QuoteCheckIt vendor transaction fee (10% capped at $100)",
              metadata: {
                invite_bid_id: bidSubmission.invite_bid_id.toString(),
                vendor_bid_submission_id: bidSubmission._id.toString(),
                role: "vendor",
              },
            });

          vendorPaymentIntentId = intent.id;
          vendorPaymentStatus = "authorized";
        } catch (error) {
          // Vendor authorization failed; cancel customer hold, record failure, notify, then throw error
          if (
            customerPaymentIntentId &&
            customerPaymentStatus === "authorized"
          ) {
            await this.safeCancelPaymentIntent(customerPaymentIntentId);
            customerPaymentStatus = "failed";
          }

          const { code, message } = this.extractPaymentErrorInfo(error);

          bidSubmission.vendor_payment_status = "failed";
          bidSubmission.vendor_payment_intent_id =
            (error as any)?.raw?.payment_intent?.id || vendorPaymentIntentId;
          (bidSubmission as any).vendor_payment_error_code = code;
          (bidSubmission as any).vendor_payment_error_message = message;
          // Clear resolved_at if it was previously resolved, as this is a new payment failure
          (bidSubmission as any).vendor_payment_issue_resolved_at = null;
          bidSubmission.customer_payment_status = customerPaymentStatus;
          bidSubmission.customer_payment_intent_id = customerPaymentIntentId;

          await bidSubmission
            .save()
            .catch((saveErr) =>
              this.logger.error(
                `Failed to save vendor payment failure on bid ${bidSubmission._id}: ${
                  (saveErr as any)?.message
                }`,
                (saveErr as any)?.stack,
              ),
            );

          // Notify vendor that their 10% fee authorization failed
          const vendorErrorMessage = message || "Your card was declined";
          await this.sendVendorPaymentFailureEmail(
            vendorUserRecord,
            `A customer tried to approve your bid, but we couldn't process the payment. ${vendorErrorMessage}. Please update your payment method in Account Settings. Once updated, the customer can try approving the bid again.`,
          );

          // Send notification to vendor about payment failure
          try {
            await this.notificationService.createNotification({
              notification_type: NotificationType.FAILED_PAYMENT,
              related_entity_id: bidSubmission.invite_bid_id.toString(),
              related_entity_type: "InviteBid",
              recipient_id: bidSubmission.vendor_user_id.toString(),
              message: `A customer tried to approve your bid, but your card was declined. Please update your payment method in Account Settings so the customer can approve the bid.`,
              priority_level: NotificationPriority.HIGH,
              link_to_action: `/vendor/leads/${bidSubmission.invite_bid_id}?source=applied`,
              metadata: {
                invite_bid_id: bidSubmission.invite_bid_id.toString(),
                vendor_bid_submission_id: bidSubmission._id.toString(),
                error_code: code,
                error_message: message,
              },
            });
          } catch (notifError) {
            this.logger.error(
              `Failed to send payment failure notification to vendor: ${notifError.message}`,
            );
          }

          // Inform customer that vendor payment failed and they were not charged
          if (customer && customerFeeCents > 0) {
            await this.sendCustomerPaymentFailureEmail(
              customer,
              "We couldn't complete the vendor payment, so your card was not charged. Please choose another verified vendor or ask this vendor to update their payment details and try again.",
            );

            // Send notification to customer about vendor payment failure
            try {
              const quoteUploadId = inviteBid.quote_upload_id?.toString() || "";
              await this.notificationService.createNotification({
                notification_type: NotificationType.FAILED_PAYMENT,
                related_entity_id: bidSubmission.invite_bid_id.toString(),
                related_entity_type: "InviteBid",
                recipient_id: customer._id.toString(),
                message:
                  "We couldn't complete the vendor payment, so your card was not charged. Please choose another verified vendor or ask this vendor to update their payment details and try again.",
                priority_level: NotificationPriority.HIGH,
                link_to_action: `/history/${quoteUploadId}/invited-vendors`,
                metadata: {
                  invite_bid_id: bidSubmission.invite_bid_id.toString(),
                  vendor_bid_submission_id: bidSubmission._id.toString(),
                  quote_upload_id: quoteUploadId,
                  vendor_business_name: vendorRecord.business_name,
                },
              });
            } catch (notifError) {
              this.logger.error(
                `Failed to send vendor payment failure notification to customer: ${notifError.message}`,
              );
            }
          }

          // Always use customer-friendly message - don't expose vendor's payment error details to customer
          throw new BadRequestException(
            "We could not complete the payment with this vendor. Their payment method failed, and your card has not been charged. Please choose another vendor or try again later.",
          );
        }
      }

      // Note: If vendor authorization failed, exception was already thrown in catch block above

      // Step 4: Only capture if both customer and vendor authorizations succeeded
      // Verify both are authorized before capturing
      // Note: At this point, if authorization failed, exception was already thrown above
      const customerAuthorized =
        customerFeeCents === 0 || customerPaymentStatus === "authorized";
      const vendorAuthorized =
        vendorFeeCents === 0 || vendorPaymentStatus === "authorized";

      if (!customerAuthorized || !vendorAuthorized) {
        throw new BadRequestException(
          "Payment authorization incomplete. Cannot proceed with capture.",
        );
      }

      // Step 5: Capture both payments (only if both are authorized)
      try {
        if (customerPaymentIntentId && customerPaymentStatus === "authorized") {
          await this.stripeService.capturePaymentIntent(
            customerPaymentIntentId,
          );
          customerPaymentStatus = "captured";
        }

        if (vendorPaymentIntentId && vendorPaymentStatus === "authorized") {
          await this.stripeService.capturePaymentIntent(vendorPaymentIntentId);
          vendorPaymentStatus = "captured";
        }
      } catch (captureError) {
        // Roll back any captured payments to avoid partial charges
        if (customerPaymentIntentId && customerPaymentStatus === "captured") {
          await this.safeRefundPaymentIntent(customerPaymentIntentId);
          customerPaymentStatus = "failed";
        } else if (
          customerPaymentIntentId &&
          customerPaymentStatus === "authorized"
        ) {
          await this.safeCancelPaymentIntent(customerPaymentIntentId);
          customerPaymentStatus = "failed";
        }

        if (vendorPaymentIntentId && vendorPaymentStatus === "captured") {
          await this.safeRefundPaymentIntent(vendorPaymentIntentId);
          vendorPaymentStatus = "failed";
        } else if (
          vendorPaymentIntentId &&
          vendorPaymentStatus === "authorized"
        ) {
          await this.safeCancelPaymentIntent(vendorPaymentIntentId);
          vendorPaymentStatus = "failed";
        }

        const { code, message } = this.extractPaymentErrorInfo(captureError);

        bidSubmission.customer_payment_status = customerPaymentStatus;
        bidSubmission.vendor_payment_status = vendorPaymentStatus;
        // Clear resolved_at if vendor payment status is being set to failed (new payment failure)
        if (vendorPaymentStatus === "failed") {
          (bidSubmission as any).vendor_payment_issue_resolved_at = null;
        }
        bidSubmission.customer_payment_intent_id = customerPaymentIntentId;
        bidSubmission.vendor_payment_intent_id = vendorPaymentIntentId;
        (bidSubmission as any).customer_payment_error_code =
          (bidSubmission as any).customer_payment_error_code || code;
        (bidSubmission as any).customer_payment_error_message =
          (bidSubmission as any).customer_payment_error_message ||
          message ||
          "Customer payment capture failed.";
        (bidSubmission as any).vendor_payment_error_code =
          (bidSubmission as any).vendor_payment_error_code || code;
        (bidSubmission as any).vendor_payment_error_message =
          (bidSubmission as any).vendor_payment_error_message ||
          message ||
          "Vendor payment capture failed.";

        await bidSubmission
          .save()
          .catch((saveErr) =>
            this.logger.error(
              `Failed to save capture failure on bid ${bidSubmission._id}: ${
                (saveErr as any)?.message
              }`,
              (saveErr as any)?.stack,
            ),
          );

        // Notify both sides of a generic payment failure
        if (customer && customerFeeCents > 0) {
          await this.sendCustomerPaymentFailureEmail(
            customer,
            "We encountered an issue while finalizing your QuoteCheckIt payment. Any pending holds have been released and your card should not be charged. Please try again later or use a different card.",
          );

          // Send notification to customer about capture failure
          try {
            const quoteUploadId = inviteBid.quote_upload_id?.toString() || "";
            await this.notificationService.createNotification({
              notification_type: NotificationType.FAILED_PAYMENT,
              related_entity_id: bidSubmission.invite_bid_id.toString(),
              related_entity_type: "InviteBid",
              recipient_id: customer._id.toString(),
              message:
                "We encountered an issue while finalizing your QuoteCheckIt payment. Any pending holds have been released and your card should not be charged. Please try again later or use a different card.",
              priority_level: NotificationPriority.HIGH,
              link_to_action: `/history/${quoteUploadId}/invited-vendors`,
              metadata: {
                invite_bid_id: bidSubmission.invite_bid_id.toString(),
                vendor_bid_submission_id: bidSubmission._id.toString(),
                quote_upload_id: quoteUploadId,
                error_code: code,
                error_message: message,
              },
            });
          } catch (notifError) {
            this.logger.error(
              `Failed to send capture failure notification to customer: ${notifError.message}`,
            );
          }
        }

        if (vendorUserRecord && vendorFeeCents > 0) {
          await this.sendVendorPaymentFailureEmail(
            vendorUserRecord,
            "We encountered an issue while finalizing your 10% QuoteCheckIt vendor transaction fee. Any pending holds have been released. Please check your payment method before the customer tries again.",
          );

          // Send notification to vendor about capture failure
          try {
            await this.notificationService.createNotification({
              notification_type: NotificationType.FAILED_PAYMENT,
              related_entity_id: bidSubmission.invite_bid_id.toString(),
              related_entity_type: "InviteBid",
              recipient_id: bidSubmission.vendor_user_id.toString(),
              message:
                "We encountered an issue while finalizing your 10% QuoteCheckIt vendor transaction fee. Any pending holds have been released. Please check your payment method before the customer tries again.",
              priority_level: NotificationPriority.HIGH,
              link_to_action: `/vendor/invite-bids/${bidSubmission.invite_bid_id}`,
              metadata: {
                invite_bid_id: bidSubmission.invite_bid_id.toString(),
                vendor_bid_submission_id: bidSubmission._id.toString(),
                error_code: code,
                error_message: message,
              },
            });
          } catch (notifError) {
            this.logger.error(
              `Failed to send capture failure notification to vendor: ${notifError.message}`,
            );
          }
        }

        throw new BadRequestException(
          message ||
            "We could not complete the payment at this time. Any pending holds have been released. Please try again later.",
        );
      }

      // Approve the bid only after both payments are captured (or not required)
      bidSubmission.status = VendorBidStatus.APPROVED;
      bidSubmission.customer_payment_intent_id = customerPaymentIntentId;
      bidSubmission.vendor_payment_intent_id = vendorPaymentIntentId;
      bidSubmission.customer_payment_status = customerPaymentStatus;
      bidSubmission.vendor_payment_status = vendorPaymentStatus;
      // Note: No need to clear resolved_at here as this is the success path
      // where payments have been captured successfully
      bidSubmission.payment_summary = {
        currency: "usd",
        original_total_cents: toCents(originalTotal),
        vendor_total_cents: toCents(vendorTotal),
        savings_cents: toCents(savings),
        customer_fee_cents: customerFeeCents,
        vendor_fee_cents: vendorFeeCents,
      };

      if (!bidSubmission.customer_viewed) {
        bidSubmission.customer_viewed = true;
        bidSubmission.customer_viewed_at = new Date();
      }
      const savedBidSubmission = await bidSubmission.save();

      // Verify the bid was saved with APPROVED status by querying the database
      const verifiedBid = await this.vendorBidSubmissionModel
        .findById(savedBidSubmission._id)
        .lean()
        .exec();

      if (verifiedBid && verifiedBid.status === VendorBidStatus.APPROVED) {
        this.logger.log(
          `Bid ${savedBidSubmission._id} verified as APPROVED in database for vendor user ${savedBidSubmission.vendor_user_id.toString()}`,
        );
      } else {
        this.logger.error(
          `Bid ${savedBidSubmission._id} status verification failed. Expected: ${VendorBidStatus.APPROVED}, Got: ${verifiedBid?.status}`,
        );
      }

      // Close all other pending bids for the same invite bid
      await this.vendorBidSubmissionModel.updateMany(
        {
          invite_bid_id: bidSubmission.invite_bid_id,
          _id: { $ne: bidSubmissionId },
          status: VendorBidStatus.PENDING,
        },
        {
          $set: {
            status: VendorBidStatus.CLOSED,
          },
        },
      );

      // Update invite bid status to closed
      await this.inviteBidModel.findByIdAndUpdate(bidSubmission.invite_bid_id, {
        status: InviteBidStatus.CLOSED,
      });

      // Send payment emails to customer and vendor about the 10% capped fees
      try {
        const paymentDate = new Date().toISOString();

        if (customer && customerFeeCents > 0) {
          // Detailed customer payment summary (savings + fees) - customer only sees their own transaction
          await this.emailService.sendMail({
            to: (customer as any).email,
            subject:
              "QuoteCheckIt Payment Summary – Savings & 10% Success Fee Details",
            template: "./customer-bid-payment-summary",
            context: {
              firstName: (customer as any).first_name || "",
              lastName: (customer as any).last_name || "",
              serviceCategory: inviteBid.service_category,
              zipCode: inviteBid.zip_code,
              vendorBusinessName: vendorRecord.business_name,
              originalTotal: Number(originalTotal || 0).toFixed(2),
              vendorTotal: Number(vendorTotal || 0).toFixed(2),
              savings: Number(savings || 0).toFixed(2),
              customerFee: (customerFeeCents / 100).toFixed(2),
              customerTransactionId:
                customerPaymentIntentId || savedBidSubmission._id.toString(),
              paymentDate,
              logoUrl:
                process.env.LOGO_URL || "https://quotecheckit.com/logo.png",
              currentYear: new Date().getFullYear(),
            },
          });
        }

        if (vendorUserRecord && vendorFeeCents > 0) {
          // Detailed vendor payment summary (contract + fee) - vendor only sees their own transaction
          await this.emailService.sendMail({
            to: vendorUserRecord.email,
            subject:
              "QuoteCheckIt Vendor Payment Summary – 10% Transaction Fee Details",
            template: "./vendor-bid-payment-summary",
            context: {
              firstName: (vendorUserRecord as any).first_name || "",
              lastName: (vendorUserRecord as any).last_name || "",
              serviceCategory: inviteBid.service_category,
              zipCode: inviteBid.zip_code,
              vendorBusinessName: vendorRecord.business_name,
              vendorTotal: Number(vendorTotal || 0).toFixed(2),
              vendorFee: (vendorFeeCents / 100).toFixed(2),
              vendorTransactionId:
                vendorPaymentIntentId || savedBidSubmission._id.toString(),
              paymentDate,
              logoUrl:
                process.env.LOGO_URL || "https://quotecheckit.com/logo.png",
              currentYear: new Date().getFullYear(),
            },
          });
        }
      } catch (emailError) {
        this.logger.error(
          `Failed to send payment emails after bid approval: ${emailError.message}`,
          emailError.stack,
        );
      }

      // Send notifications to both vendor and customer (similar to email notifications)
      // Send notification to vendor with customer details
      if (vendorUserRecord && customer) {
        try {
          await this.notificationService.createNotification({
            notification_type: NotificationType.BID_APPROVED,
            related_entity_id: bidSubmission.invite_bid_id.toString(),
            related_entity_type: "InviteBid",
            recipient_id: bidSubmission.vendor_user_id.toString(),
            message: `Your bid has been approved for ${bidSubmission.service_category} in ${bidSubmission.zip_code}. Customer details are now available.`,
            priority_level: NotificationPriority.HIGH,
            link_to_action: `/vendor/leads/${bidSubmission.invite_bid_id}?source=applied`,
            metadata: {
              invite_bid_id: bidSubmission.invite_bid_id.toString(),
              vendor_bid_submission_id: bidSubmission._id.toString(),
              service_category: bidSubmission.service_category,
              zip_code: bidSubmission.zip_code,
              customer_id: customer._id.toString(),
              customer_name: `${(customer as any).first_name} ${(customer as any).last_name}`,
              customer_email: (customer as any).email,
              customer_phone: (customer as any).phone || null,
              vendor_total: Number(vendorTotal || 0).toFixed(2),
              vendor_fee: (vendorFeeCents / 100).toFixed(2),
            },
          });
          this.logger.log(
            `Notification sent to vendor ${bidSubmission.vendor_user_id.toString()} for approved bid ${bidSubmission._id.toString()}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to send notification to vendor: ${error.message}`,
            error.stack,
          );
        }
      }

      // Send notification to customer that payments succeeded and vendor contact is unlocked
      if (customer && vendorUserRecord && vendorRecord) {
        try {
          // Get quote upload ID from invite bid
          const quoteUploadId = inviteBid.quote_upload_id?.toString() || "";
          const vendorBidSubmissionId = bidSubmission._id.toString();
          const customerLinkToAction = `/history/${quoteUploadId}/invited-vendors/${vendorBidSubmissionId}`;

          await this.notificationService.createNotification({
            notification_type: NotificationType.BID_APPROVED,
            related_entity_id: bidSubmission.invite_bid_id.toString(),
            related_entity_type: "InviteBid",
            recipient_id: customer._id.toString(),
            message: `Payment completed. ${vendorRecord.business_name} contact details are now available.`,
            priority_level: NotificationPriority.HIGH,
            link_to_action: customerLinkToAction,
            metadata: {
              invite_bid_id: bidSubmission.invite_bid_id.toString(),
              vendor_bid_submission_id: bidSubmission._id.toString(),
              quote_upload_id: quoteUploadId,
              vendor_business_name: vendorRecord.business_name,
              vendor_email: vendorUserRecord.email,
              vendor_phone: (vendorUserRecord as any).phone_number || null,
              customer_fee_cents:
                bidSubmission.payment_summary?.customer_fee_cents,
              vendor_fee_cents: bidSubmission.payment_summary?.vendor_fee_cents,
              original_total: Number(originalTotal || 0).toFixed(2),
              vendor_total: Number(vendorTotal || 0).toFixed(2),
              savings: Number(savings || 0).toFixed(2),
              customer_fee: (customerFeeCents / 100).toFixed(2),
            },
          });
          this.logger.log(
            `Notification sent to customer ${customer._id.toString()} for approved bid ${bidSubmission._id.toString()}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to send notification to customer after aa: ${error.message}`,
            error.stack,
          );
        }
      }

      this.logger.log(
        `Customer ${customerId} approved bid ${savedBidSubmission._id} for invite bid ${savedBidSubmission.invite_bid_id}`,
      );

      // Send admin notification for bid approval (in-app notification without recipient_id = admin notification)
      try {
        // Get quote upload ID from invite bid
        const quoteUploadId = inviteBid.quote_upload_id?.toString() || "";
        const customerName = `${(customer as any).first_name} ${(customer as any).last_name}`;
        const encodedCustomerName = encodeURIComponent(customerName);
        const linkToAction = `/quotes/view?id=${quoteUploadId}&customer=${encodedCustomerName}&tab=approved-vendors`;

        await this.notificationService.createNotification({
          notification_type: NotificationType.BID_APPROVED,
          related_entity_id: bidSubmission.invite_bid_id.toString(),
          related_entity_type: "InviteBid",
          recipient_id: undefined, // No recipient_id means this is an admin notification
          message: `Customer ${customerName} approved vendor bid from ${vendorRecord.business_name} for ${bidSubmission.service_category} in ${bidSubmission.zip_code}. Customer fee: $${(customerFeeCents / 100).toFixed(2)}, Vendor fee: $${(vendorFeeCents / 100).toFixed(2)}.`,
          priority_level: NotificationPriority.HIGH,
          link_to_action: linkToAction,
          metadata: {
            invite_bid_id: bidSubmission.invite_bid_id.toString(),
            vendor_bid_submission_id: bidSubmission._id.toString(),
            quote_upload_id: quoteUploadId,
            customer_id: customer._id.toString(),
            customer_name: customerName,
            customer_email: (customer as any).email,
            vendor_id: vendorRecord._id.toString(),
            vendor_business_name: vendorRecord.business_name,
            vendor_user_id: bidSubmission.vendor_user_id.toString(),
            service_category: bidSubmission.service_category,
            zip_code: bidSubmission.zip_code,
            customer_fee_cents: customerFeeCents,
            vendor_fee_cents: vendorFeeCents,
            customer_fee: (customerFeeCents / 100).toFixed(2),
            vendor_fee: (vendorFeeCents / 100).toFixed(2),
            original_total: Number(originalTotal || 0).toFixed(2),
            vendor_total: Number(vendorTotal || 0).toFixed(2),
            savings: Number(savings || 0).toFixed(2),
          },
        });
        this.logger.log(
          `Admin notification sent for approved bid ${savedBidSubmission._id.toString()}`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to send admin notification for bid approval: ${error.message}`,
          error.stack,
        );
      }

      // Send admin email notification for bid approval
      try {
        const adminUsers = await this.userModel
          .find({ role: RoleEnum.ADMIN })
          .exec();

        for (const admin of adminUsers) {
          try {
            await this.emailService.sendMail({
              to: admin.email,
              subject: `Bid Approved: ${vendorRecord.business_name} - ${bidSubmission.service_category}`,
              template: "./bid-approval-admin-notification",
              context: {
                adminName: `${admin.first_name} ${admin.last_name}`,
                customerName: `${(customer as any).first_name} ${(customer as any).last_name}`,
                customerEmail: (customer as any).email,
                vendorBusinessName: vendorRecord.business_name,
                serviceCategory: bidSubmission.service_category,
                zipCode: bidSubmission.zip_code,
                customerFee: (customerFeeCents / 100).toFixed(2),
                vendorFee: (vendorFeeCents / 100).toFixed(2),
                originalTotal: Number(originalTotal || 0).toFixed(2),
                vendorTotal: Number(vendorTotal || 0).toFixed(2),
                savings: Number(savings || 0).toFixed(2),
                inviteBidId: bidSubmission.invite_bid_id.toString(),
                vendorBidSubmissionId: bidSubmission._id.toString(),
                logoUrl:
                  process.env.LOGO_URL || "https://quotecheckit.com/logo.png",
                currentYear: new Date().getFullYear(),
              },
            });
            this.logger.log(`Bid approval admin email sent to ${admin.email}`);
          } catch (emailError) {
            this.logger.error(
              `Failed to send bid approval email to admin ${admin.email}: ${emailError.message}`,
            );
          }
        }
      } catch (error) {
        this.logger.error(
          `Failed to send admin email notifications for bid approval: ${error.message}`,
          error.stack,
        );
      }

      // Clear vendor dashboard metrics cache to reflect updated counts
      try {
        const vendorUserId = savedBidSubmission.vendor_user_id.toString();
        this.vendorService.clearMetricsCache(vendorUserId);
        this.logger.log(
          `Cleared dashboard metrics cache for vendor user ${vendorUserId} after bid approval. Cache key: vendor_metrics_${vendorUserId}`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to clear vendor dashboard metrics cache: ${error.message}`,
          error.stack,
        );
        // Don't throw - cache clearing failure shouldn't break the approval flow
      }

      return savedBidSubmission;
    } catch (error) {
      this.logger.error(`Error approving bid: ${error.message}`, error.stack);
      throw error;
    }
  }

  private extractPaymentErrorInfo(error: any): {
    code?: string;
    message?: string;
  } {
    try {
      const raw: any = (error && (error as any).raw) || error || {};
      const code: string | undefined =
        raw.code || raw.decline_code || raw.error?.code;
      const message: string | undefined =
        raw.message || raw.error?.message || error?.message;
      return { code, message };
    } catch {
      return { code: undefined, message: undefined };
    }
  }

  private async sendCustomerPaymentFailureEmail(
    customer: any,
    errorMessage: string,
  ): Promise<void> {
    try {
      await this.emailService.sendCustomerBidApprovalPaymentFailedEmail({
        email: customer.email,
        firstName: customer.first_name || "",
        lastName: customer.last_name || "",
        payment_error_message: errorMessage,
      });
    } catch (err) {
      this.logger.error(
        `Failed to send customer payment failure email: ${(err as any)?.message}`,
        (err as any)?.stack,
      );
    }
  }

  private async sendVendorPaymentFailureEmail(
    vendorUser: any,
    errorMessage: string,
  ): Promise<void> {
    try {
      await this.emailService.sendVendorBidApprovalPaymentFailedEmail({
        email: vendorUser.email,
        firstName: vendorUser.first_name || "",
        lastName: vendorUser.last_name || "",
        payment_error_message: errorMessage,
      });
    } catch (err) {
      this.logger.error(
        `Failed to send vendor payment failure email: ${(err as any)?.message}`,
        (err as any)?.stack,
      );
    }
  }

  private async safeCancelPaymentIntent(
    paymentIntentId: string,
  ): Promise<void> {
    try {
      await this.stripeService.cancelPaymentIntent(
        paymentIntentId,
        "abandoned",
      );
    } catch (error) {
      this.logger.error(
        `Failed to cancel PaymentIntent ${paymentIntentId}: ${error.message}`,
      );
    }
  }

  private async safeRefundPaymentIntent(
    paymentIntentId: string,
  ): Promise<void> {
    try {
      await this.stripeService.refundPaymentIntent(
        paymentIntentId,
        "requested_by_customer",
      );
    } catch (error) {
      this.logger.error(
        `Failed to refund PaymentIntent ${paymentIntentId}: ${error.message}`,
      );
    }
  }

  /**
   * Reject a vendor bid (customer side)
   */
  async rejectBid(
    customerId: string,
    rejectDto: RejectBidDto,
  ): Promise<VendorBidSubmissionDocument> {
    try {
      const bidSubmissionId = new Types.ObjectId(
        rejectDto.vendor_bid_submission_id,
      );

      // Get bid submission
      const bidSubmission = await this.vendorBidSubmissionModel
        .findById(bidSubmissionId)
        .exec();

      if (!bidSubmission) {
        throw new NotFoundException("Bid submission not found");
      }

      // Verify customer owns this bid
      if (bidSubmission.customer_id.toString() !== customerId) {
        throw new BadRequestException(
          "You are not authorized to reject this bid",
        );
      }

      // Check if bid is already approved
      if (bidSubmission.status === VendorBidStatus.APPROVED) {
        throw new BadRequestException("Cannot reject an approved bid");
      }

      if (bidSubmission.status === VendorBidStatus.REJECTED) {
        throw new BadRequestException("Bid is already rejected");
      }

      // Reject the bid
      bidSubmission.status = VendorBidStatus.REJECTED;
      if (!bidSubmission.customer_viewed) {
        bidSubmission.customer_viewed = true;
        bidSubmission.customer_viewed_at = new Date();
      }
      await bidSubmission.save();

      // Get vendor information for notification
      const vendorUser = await this.userModel
        .findById(bidSubmission.vendor_user_id)
        .lean()
        .exec();

      // Send notification to vendor about rejection
      if (vendorUser) {
        await this.notificationService
          .createNotification({
            notification_type: NotificationType.VENDOR_REJECTED,
            related_entity_id: bidSubmission.invite_bid_id.toString(),
            related_entity_type: "InviteBid",
            recipient_id: bidSubmission.vendor_user_id.toString(),
            message: `Your bid has been rejected for ${bidSubmission.service_category} in ${bidSubmission.zip_code}`,
            priority_level: NotificationPriority.MEDIUM,
            link_to_action: `/vendor/invite-bids/${bidSubmission.invite_bid_id}`,
            metadata: {
              invite_bid_id: bidSubmission.invite_bid_id.toString(),
              vendor_bid_submission_id: bidSubmission._id.toString(),
              service_category: bidSubmission.service_category,
              zip_code: bidSubmission.zip_code,
              rejection_status: "rejected",
            },
          })
          .catch((error) => {
            this.logger.error(
              `Failed to send notification to vendor: ${error.message}`,
            );
          });
      }

      this.logger.log(
        `Customer ${customerId} rejected bid ${bidSubmission._id} for invite bid ${bidSubmission.invite_bid_id}`,
      );

      // Clear vendor dashboard metrics cache to reflect updated counts
      try {
        const vendorUserId = bidSubmission.vendor_user_id.toString();
        this.vendorService.clearMetricsCache(vendorUserId);
        this.logger.log(
          `Cleared dashboard metrics cache for vendor user ${vendorUserId} after bid rejection`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to clear vendor dashboard metrics cache: ${error.message}`,
          error.stack,
        );
        // Don't throw - cache clearing failure shouldn't break the rejection flow
      }

      return bidSubmission;
    } catch (error) {
      this.logger.error(`Error rejecting bid: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * Cancel an invite bid (customer side)
   * This will close all pending bids and mark the invite bid as cancelled
   */
  async cancelInviteBid(
    customerId: string,
    cancelDto: CancelInviteBidDto,
  ): Promise<InviteBidDocument> {
    try {
      const inviteBidId = new Types.ObjectId(cancelDto.invite_bid_id);

      // Get invite bid
      const inviteBid = await this.inviteBidModel.findById(inviteBidId).exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      // Verify customer owns this invite bid
      if (inviteBid.customer_id.toString() !== customerId) {
        throw new BadRequestException(
          "You are not authorized to cancel this invite bid",
        );
      }

      // Check if already cancelled
      if (inviteBid.status === InviteBidStatus.CANCELLED) {
        throw new BadRequestException("Invite bid is already cancelled");
      }

      // Cancel the invite bid
      inviteBid.status = InviteBidStatus.CANCELLED;
      await inviteBid.save();

      // Close all pending bids for this invite bid
      await this.vendorBidSubmissionModel.updateMany(
        {
          invite_bid_id: inviteBidId,
          status: VendorBidStatus.PENDING,
        },
        {
          $set: {
            status: VendorBidStatus.CLOSED,
          },
        },
      );

      this.logger.log(
        `Customer ${customerId} cancelled invite bid ${inviteBidId}`,
      );

      return inviteBid;
    } catch (error) {
      this.logger.error(
        `Error cancelling invite bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Cancel invite bid by vendor (remove from tracking)
   * Vendor can cancel the invite bid they received:
   * - If they haven't submitted a bid yet: Just marks the invite as cancelled
   * - If they have submitted a bid: Cancels both the invite and the submitted bid
   *   (only if the bid is still pending - cannot cancel if customer approved/rejected)
   */
  async cancelVendorInviteBid(
    vendorUserId: string,
    inviteBidId: string,
  ): Promise<void> {
    try {
      const inviteBidObjectId = new Types.ObjectId(inviteBidId);
      const vendorUserObjectId = new Types.ObjectId(vendorUserId);

      // Get invite bid
      const inviteBid = await this.inviteBidModel
        .findById(inviteBidObjectId)
        .lean()
        .exec();

      if (!inviteBid) {
        throw new NotFoundException("Invite bid not found");
      }

      // Get vendor tracking
      const vendorTracking = await this.vendorInviteTrackingModel
        .findOne({
          invite_bid_id: inviteBidObjectId,
          vendor_user_id: vendorUserObjectId,
        })
        .exec();

      if (!vendorTracking) {
        throw new NotFoundException("Vendor invite not found");
      }

      // Check if vendor has submitted a bid
      const bidSubmission = await this.vendorBidSubmissionModel
        .findOne({
          invite_bid_id: inviteBidObjectId,
          vendor_user_id: vendorUserObjectId,
        })
        .lean()
        .exec();

      // If vendor has submitted a bid, check if it can be cancelled
      if (bidSubmission) {
        // Cannot cancel if customer has approved or rejected
        if (
          bidSubmission.status === VendorBidStatus.APPROVED ||
          bidSubmission.status === VendorBidStatus.REJECTED
        ) {
          throw new BadRequestException(
            "Cannot cancel invite bid. Your submitted bid has been approved or rejected by the customer.",
          );
        }

        // Cancel the submitted bid
        await this.vendorBidSubmissionModel.findByIdAndUpdate(
          bidSubmission._id,
          {
            status: VendorBidStatus.CANCELLED,
          },
        );
      }

      // Reset viewed and responded details when vendor cancels (treat as empty)
      const hadViewed = !!vendorTracking.viewed;
      const hadResponded = !!vendorTracking.responded;

      vendorTracking.cancelled_by_vendor = true;
      vendorTracking.cancelled_at = new Date();
      vendorTracking.viewed = false;
      vendorTracking.viewed_at = null;
      vendorTracking.responded = false;
      vendorTracking.responded_at = null;
      await vendorTracking.save();

      // Update invite bid counts if vendor had viewed/responded
      const inviteBidDoc = await this.inviteBidModel
        .findById(inviteBidObjectId)
        .exec();
      if (inviteBidDoc) {
        let needsSave = false;
        if (hadViewed && (inviteBidDoc.total_vendors_viewed || 0) > 0) {
          inviteBidDoc.total_vendors_viewed = Math.max(
            0,
            (inviteBidDoc.total_vendors_viewed || 0) - 1,
          );
          needsSave = true;
        }
        if (hadResponded && (inviteBidDoc.total_vendors_responded || 0) > 0) {
          inviteBidDoc.total_vendors_responded = Math.max(
            0,
            (inviteBidDoc.total_vendors_responded || 0) - 1,
          );
          needsSave = true;
        }
        if (needsSave) {
          await inviteBidDoc.save();
        }
      }

      this.logger.log(
        `Vendor ${vendorUserId} cancelled invite bid ${inviteBidId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error cancelling vendor invite bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Cancel submitted bid by vendor
   * Vendor can only cancel if status is PENDING and not approved/rejected
   */
  async cancelVendorSubmittedBid(
    vendorUserId: string,
    vendorBidSubmissionId: string,
  ): Promise<VendorBidSubmissionDocument> {
    try {
      const bidSubmissionId = new Types.ObjectId(vendorBidSubmissionId);

      // Get bid submission
      const bidSubmission = await this.vendorBidSubmissionModel
        .findById(bidSubmissionId)
        .exec();

      if (!bidSubmission) {
        throw new NotFoundException("Bid submission not found");
      }

      // Verify vendor owns this bid
      if (bidSubmission.vendor_user_id.toString() !== vendorUserId) {
        throw new BadRequestException(
          "You are not authorized to cancel this bid",
        );
      }

      // Check if bid can be cancelled
      if (bidSubmission.status === VendorBidStatus.APPROVED) {
        throw new BadRequestException(
          "Cannot cancel bid. Your bid has been approved by the customer.",
        );
      }

      if (bidSubmission.status === VendorBidStatus.REJECTED) {
        throw new BadRequestException(
          "Cannot cancel bid. Your bid has been rejected by the customer.",
        );
      }

      if (bidSubmission.status === VendorBidStatus.CANCELLED) {
        throw new BadRequestException("Bid is already cancelled");
      }

      // Cancel the bid
      bidSubmission.status = VendorBidStatus.CANCELLED;
      await bidSubmission.save();

      // Decrement vendor quote submissions used count (since bid is cancelled)
      try {
        await this.quoteUploadService.decrementQuoteUploadCount(
          vendorUserId,
          RoleEnum.VENDOR,
        );
        this.logger.log(
          `Decremented vendor_quote_submissions_used for vendor user ${vendorUserId} after bid cancellation`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to decrement vendor_quote_submissions_used: ${error.message}`,
          error.stack,
        );
        // Don't throw - counter decrement failure shouldn't break the cancellation flow
      }

      // Also mark vendor tracking as cancelled
      const vendorTracking = await this.vendorInviteTrackingModel
        .findOne({
          invite_bid_id: bidSubmission.invite_bid_id,
          vendor_user_id: new Types.ObjectId(vendorUserId),
        })
        .exec();

      if (vendorTracking) {
        vendorTracking.cancelled_by_vendor = true;
        vendorTracking.cancelled_at = new Date();
        await vendorTracking.save();
      }

      this.logger.log(
        `Vendor ${vendorUserId} cancelled submitted bid ${vendorBidSubmissionId}`,
      );

      // Clear vendor dashboard metrics cache to reflect updated counts
      this.vendorService.clearMetricsCache(vendorUserId);

      return bidSubmission;
    } catch (error) {
      this.logger.error(
        `Error cancelling vendor submitted bid: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get all submitted bids for a vendor
   */
  async getVendorSubmittedBids(
    vendorUserId: string,
    query: VendorSubmittedBidsListDto,
  ): Promise<{
    bids: any[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
    statistics: {
      total_bids: number;
      pending_bids: number;
      approved_bids: number;
      rejected_bids: number;
      closed_bids: number;
    };
  }> {
    try {
      const {
        page = 1,
        limit = 10,
        status,
        service_category,
        zip_code,
        sort_by = "created_at",
        sort_order = "desc",
      } = query;

      // Build filter for vendor bid submissions
      const filter: any = {
        vendor_user_id: new Types.ObjectId(vendorUserId),
      };

      if (status) {
        filter.status = status;
      }

      if (service_category) {
        filter.service_category = service_category.toUpperCase();
      }

      if (zip_code) {
        filter.zip_code = zip_code;
      }

      // Calculate pagination
      const skip = (page - 1) * limit;
      const sort: any = {};
      sort[sort_by] = sort_order === "asc" ? 1 : -1;

      // Get total count for statistics (before pagination)
      const totalCount = await this.vendorBidSubmissionModel
        .countDocuments({ vendor_user_id: new Types.ObjectId(vendorUserId) })
        .exec();

      // Get status counts for statistics
      const statusCounts = await this.vendorBidSubmissionModel.aggregate([
        {
          $match: {
            vendor_user_id: new Types.ObjectId(vendorUserId),
          },
        },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]);

      const statistics = {
        total_bids: totalCount,
        pending_bids:
          statusCounts.find((s) => s._id === VendorBidStatus.PENDING)?.count ||
          0,
        approved_bids:
          statusCounts.find((s) => s._id === VendorBidStatus.APPROVED)?.count ||
          0,
        rejected_bids:
          statusCounts.find((s) => s._id === VendorBidStatus.REJECTED)?.count ||
          0,
        closed_bids:
          statusCounts.find((s) => s._id === VendorBidStatus.CLOSED)?.count ||
          0,
        cancelled_bids:
          statusCounts.find((s) => s._id === VendorBidStatus.CANCELLED)
            ?.count || 0,
      };

      // Execute query with population
      const [bidSubmissions, total] = await Promise.all([
        this.vendorBidSubmissionModel
          .find(filter)
          .populate(
            "invite_bid_id",
            "service_category zip_code status created_at",
          )
          .populate("customer_id", "first_name last_name email phone")
          .populate("quote_upload_id", "file_name file_url file_size mime_type")
          .populate("processed_quote_id")
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        this.vendorBidSubmissionModel.countDocuments(filter).exec(),
      ]);

      // Format response
      const formattedBids = bidSubmissions.map((bid: any) => {
        const inviteBid = bid.invite_bid_id as any;
        const customer = bid.customer_id as any;
        const quoteUpload = bid.quote_upload_id as any;
        const processedQuote = bid.processed_quote_id as any;

        // Include customer details only if bid is approved
        const customerDetails =
          bid.status === VendorBidStatus.APPROVED && customer
            ? {
                customer_id: customer._id.toString(),
                customer_name: `${customer.first_name} ${customer.last_name}`,
                customer_email: customer.email,
                customer_phone: customer.phone || null,
              }
            : null;

        const inviteBidDetails = inviteBid
          ? {
              service_category:
                inviteBid.service_category || bid.service_category,
              zip_code: inviteBid.zip_code || bid.zip_code,
              status: inviteBid.status || "unknown",
              created_at: inviteBid.created_at,
            }
          : null;

        const inviteBidIdValue =
          inviteBid && inviteBid._id ? inviteBid._id : bid.invite_bid_id;

        // Check if vendor payment failed for this bid (customer tried to approve but vendor payment failed)
        const hasVendorPaymentFailure =
          bid.vendor_payment_status === "failed" &&
          (bid.status === VendorBidStatus.PENDING ||
            bid.status === VendorBidStatus.REJECTED ||
            bid.status === VendorBidStatus.CLOSED);

        // Check if payment issue was resolved
        const isPaymentIssueResolved =
          hasVendorPaymentFailure && bid.vendor_payment_issue_resolved_at;

        const bidObject: any = {
          id: bid._id.toString(),
          invite_bid_id:
            inviteBidIdValue && typeof inviteBidIdValue.toString === "function"
              ? inviteBidIdValue.toString()
              : "",
          invite_bid: inviteBidDetails,
          customer_details: customerDetails,
          quote_upload: quoteUpload
            ? {
                id: quoteUpload._id.toString(),
                file_name: quoteUpload.file_name || "",
                file_url: quoteUpload.file_url || "",
                file_size: quoteUpload.file_size || 0,
                mime_type: quoteUpload.mime_type || "",
              }
            : null,
          processed_quote_id:
            processedQuote?._id?.toString() ||
            bid.processed_quote_id?.toString(),
          processing_status: processedQuote?.processing_status || null,
          message_to_customer: bid.message_to_customer,
          status: bid.status,
          service_category: bid.service_category,
          zip_code: bid.zip_code,
          labor_item_prices: bid.labor_item_prices || [],
          fee_item_prices: bid.fee_item_prices || [],
          additional_fees_and_taxes_items:
            bid.additional_fees_and_taxes_items || [],
          created_at: bid.created_at,
          updated_at: bid.updated_at,
          // Payment status fields
          vendor_payment_status: bid.vendor_payment_status || null,
          vendor_payment_issue_resolved_at:
            bid.vendor_payment_issue_resolved_at || null,
        };

        // Add payment_status if vendor payment failed or was resolved
        if (hasVendorPaymentFailure) {
          if (isPaymentIssueResolved) {
            bidObject.payment_status = {
              has_payment_issue: false,
              is_resolved: true,
              message:
                "Your payment issue has been resolved. The customer can now approve your bid.",
              resolved_at: bid.vendor_payment_issue_resolved_at,
            };
          } else {
            bidObject.payment_status = {
              has_payment_issue: true,
              message:
                "A customer tried to approve your bid, but there is an issue with your payment method. Please update your payment method to complete the transaction and receive payment.",
            };
          }
        }

        return bidObject;
      });

      const total_pages = Math.ceil(total / limit);

      return {
        bids: formattedBids,
        total,
        page,
        limit,
        total_pages,
        statistics,
      };
    } catch (error) {
      this.logger.error(
        `Error getting vendor submitted bids: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Resolve invite bid for customer from any provided identifier
   */
  private async findInviteBidForCustomer(
    customerId: string,
    filters: {
      quote_upload_id?: string;
      processed_quote_id?: string;
    },
  ): Promise<any> {
    const { quote_upload_id, processed_quote_id } = filters || {};

    if (!quote_upload_id && !processed_quote_id) {
      throw new BadRequestException(
        "Provide quote_upload_id or processed_quote_id.",
      );
    }

    if (quote_upload_id && processed_quote_id) {
      throw new BadRequestException(
        "Please provide only one identifier (quote_upload_id or processed_quote_id).",
      );
    }

    const query: any = {
      customer_id: new Types.ObjectId(customerId),
    };

    if (quote_upload_id) {
      if (!Types.ObjectId.isValid(quote_upload_id)) {
        throw new BadRequestException("Invalid quote_upload_id format");
      }
      query.quote_upload_id = new Types.ObjectId(quote_upload_id);
    } else if (processed_quote_id) {
      if (!Types.ObjectId.isValid(processed_quote_id)) {
        throw new BadRequestException("Invalid processed_quote_id format");
      }
      query.processed_quote_id = new Types.ObjectId(processed_quote_id);
    }

    const latestNonCancelledInvite = await this.inviteBidModel
      .findOne({
        ...query,
        status: { $ne: InviteBidStatus.CANCELLED },
      })
      .sort({ created_at: -1 })
      .populate("quote_upload_id")
      .populate("processed_quote_id")
      .lean()
      .exec();

    if (latestNonCancelledInvite) {
      return latestNonCancelledInvite;
    }

    return this.inviteBidModel
      .findOne(query)
      .sort({ created_at: -1 })
      .populate("quote_upload_id")
      .populate("processed_quote_id")
      .lean()
      .exec();
  }

  /**
   * Resolve processed quote for a given quote upload if processing completed
   */
  private async getCompletedProcessedQuoteForUpload(
    quoteUpload: any,
  ): Promise<any> {
    const quoteUploadId = this.normalizeObjectId(quoteUpload);

    if (!quoteUploadId || !Types.ObjectId.isValid(quoteUploadId)) {
      return null;
    }

    return this.processedQuoteModel
      .findOne({
        quote_upload_id: new Types.ObjectId(quoteUploadId),
        processing_status: "completed",
      })
      .lean()
      .exec();
  }

  /**
   * Standardized quote upload response
   */
  private buildQuoteUploadResponse(upload: any): any {
    if (!upload) {
      return null;
    }

    return {
      id: this.normalizeObjectId(upload),
      file_name: upload?.file_name || "",
      file_url: upload?.file_url || "",
      file_size: upload?.file_size || 0,
      mime_type: upload?.mime_type || "",
      file_path: upload?.file_path || "",
      service_type: upload?.service_type || "",
      zip_code: upload?.zip_code || "",
      contractor_name: upload?.contractor_name || "",
      uploaded_at: upload?.created_at || null,
    };
  }

  /**
   * Standardized processed quote response
   */
  private buildProcessedQuoteResponse(processedQuote: any): any {
    if (!processedQuote) {
      return null;
    }

    return {
      id: this.normalizeObjectId(processedQuote),
      quote_upload_id: this.normalizeObjectId(
        processedQuote?.quote_upload_id || "",
      ),
      uploader_id: this.normalizeObjectId(processedQuote?.uploader_id || ""),
      uploader_role: processedQuote?.uploader_role || null,
      processing_status: processedQuote?.processing_status || null,
      processing_error: processedQuote?.processing_error || null,
      vendor_info: processedQuote?.vendor_info || null,
      line_items: processedQuote?.line_items || [],
      quote_totals: processedQuote?.quote_totals || null,
      transparency_issues: processedQuote?.transparency_issues || null,
      fairness_analysis: processedQuote?.fairness_analysis || null,
      transparency_analysis: processedQuote?.transparency_analysis || null,
      report_summary: processedQuote?.report_summary || null,
      terms_and_conditions: processedQuote?.terms_and_conditions || null,
      notes_and_conditions: processedQuote?.notes_and_conditions || null,
      created_at: processedQuote?.created_at || null,
      updated_at: processedQuote?.updated_at || null,
    };
  }

  /**
   * Update vendor bid submission with processed quote ID
   */
  private async updateVendorBidWithProcessedQuote(
    vendorBidSubmissionId: string,
    processedQuoteId: string,
  ): Promise<void> {
    try {
      await this.vendorBidSubmissionModel.findByIdAndUpdate(
        vendorBidSubmissionId,
        {
          processed_quote_id: new Types.ObjectId(processedQuoteId),
        },
      );
      this.logger.log(
        `Updated vendor bid ${vendorBidSubmissionId} with processed quote ${processedQuoteId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error updating vendor bid with processed quote: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Trigger AI processing for a vendor bid and link the processed quote when ready
   */
  private triggerQuoteProcessingForVendorBid(
    vendorBidSubmissionId: string,
    quoteUploadId: string,
  ): void {
    this.fileProcessingService
      .processQuoteFile(quoteUploadId)
      .then(async (result) => {
        this.logger.log(
          `Quote processing started for vendor bid ${vendorBidSubmissionId}, processed_quote_id: ${result.processed_quote_id}`,
        );

        if (result.processing_status === "completed") {
          await this.updateVendorBidWithProcessedQuote(
            vendorBidSubmissionId,
            result.processed_quote_id,
          );
        } else {
          this.checkAndUpdateProcessedQuote(
            vendorBidSubmissionId,
            quoteUploadId,
          ).catch((error) => {
            this.logger.error(
              `Error checking processed quote for bid ${vendorBidSubmissionId}: ${error.message}`,
            );
          });
        }
      })
      .catch((error) => {
        this.logger.error(
          `Failed to start quote processing for bid ${vendorBidSubmissionId}: ${error.message}`,
          error.stack,
        );
      });
  }

  /**
   * Normalize different mongoose id representations to string
   */
  private normalizeObjectId(value: any): string {
    if (!value) {
      return "";
    }

    if (value instanceof Types.ObjectId) {
      return value.toString();
    }

    if (typeof value === "string") {
      return value;
    }

    if (value._id) {
      return this.normalizeObjectId(value._id);
    }

    if (typeof value.toString === "function") {
      const converted = value.toString();
      return converted === "[object Object]" ? "" : converted;
    }

    return "";
  }

  /**
   * Check for processed quote and update vendor bid submission
   * This runs in the background to link processed quotes to bid submissions
   */
  private async checkAndUpdateProcessedQuote(
    vendorBidSubmissionId: string,
    quoteUploadId: string,
    maxAttempts: number = 30,
    intervalMs: number = 5000,
  ): Promise<void> {
    let attempts = 0;

    while (attempts < maxAttempts) {
      try {
        // Wait before checking
        await new Promise((resolve) => setTimeout(resolve, intervalMs));

        // Check if processed quote exists and is completed
        const processedQuote = await this.processedQuoteModel
          .findOne({
            quote_upload_id: new Types.ObjectId(quoteUploadId),
            processing_status: "completed",
          })
          .lean()
          .exec();

        if (processedQuote) {
          // Update vendor bid submission with processed quote ID
          await this.updateVendorBidWithProcessedQuote(
            vendorBidSubmissionId,
            processedQuote._id.toString(),
          );
          this.logger.log(
            `Successfully linked processed quote ${processedQuote._id} to vendor bid ${vendorBidSubmissionId}`,
          );
          return;
        }

        attempts++;

        // Check if processing failed
        const failedQuote = await this.processedQuoteModel
          .findOne({
            quote_upload_id: new Types.ObjectId(quoteUploadId),
            processing_status: "failed",
          })
          .lean()
          .exec();

        if (failedQuote) {
          this.logger.warn(
            `Quote processing failed for bid ${vendorBidSubmissionId}: ${failedQuote.processing_error}`,
          );
          return;
        }
      } catch (error) {
        this.logger.error(
          `Error checking processed quote (attempt ${attempts}/${maxAttempts}): ${error.message}`,
        );
        attempts++;
      }
    }

    this.logger.warn(
      `Timeout waiting for processed quote for bid ${vendorBidSubmissionId} after ${maxAttempts} attempts`,
    );
  }

  /**
   * Admin: update invite bid / job service category assignment.
   */
  async adminUpdateInviteBidCategory(
    userRole: string,
    inviteBidId: string,
    updateDto: AdminUpdateInviteBidCategoryDto,
  ): Promise<AdminUpdateInviteBidCategoryResponseDto> {
    if (userRole !== RoleEnum.ADMIN && userRole !== RoleEnum.SUB_ADMIN) {
      throw new ForbiddenException("Access denied. Admin privileges required.");
    }

    const resolvedCategory = resolveJobCategoryForMatching(
      updateDto.service_category,
    );
    if (!resolvedCategory) {
      throw new BadRequestException("Service category is required");
    }
    const normalizedCategory = resolvedCategory.category;

    const inviteBid = await this.inviteBidModel.findById(inviteBidId).exec();
    if (!inviteBid) {
      throw new NotFoundException(`Invite bid with ID ${inviteBidId} not found`);
    }

    let otherServiceDescription: string | undefined;
    if (normalizedCategory === ServiceCategoryEnum.OTHER) {
      if (updateDto.other_service_description?.trim()) {
        otherServiceDescription = updateDto.other_service_description.trim();
      } else if (resolvedCategory.freeTextDescription) {
        otherServiceDescription = resolvedCategory.freeTextDescription;
      } else if (inviteBid.processed_quote_id) {
        const [processedQuote, quoteUpload] = await Promise.all([
          this.processedQuoteModel
            .findById(inviteBid.processed_quote_id)
            .lean()
            .exec(),
          inviteBid.quote_upload_id
            ? this.quoteUploadModel
                .findById(inviteBid.quote_upload_id)
                .lean()
                .exec()
            : Promise.resolve(null),
        ]);
        const keywords = buildOtherJobKeywords(
          processedQuote,
          quoteUpload,
          resolvedCategory.freeTextDescription,
        );
        otherServiceDescription = buildOtherJobMatchSummary(keywords);
      }

      if (!otherServiceDescription) {
        throw new BadRequestException(
          "Unable to derive Other job keywords from the quote. Provide other_service_description or ensure the quote has line items / service details.",
        );
      }
    }

    inviteBid.service_category = normalizedCategory;
    inviteBid.other_service_description = otherServiceDescription;
    await inviteBid.save();

    let processedQuoteUpdated = false;
    const shouldSyncProcessedQuote = updateDto.sync_processed_quote !== false;

    if (shouldSyncProcessedQuote && inviteBid.processed_quote_id) {
      const processedQuote = await this.processedQuoteModel
        .findById(inviteBid.processed_quote_id)
        .exec();

      if (processedQuote) {
        processedQuote.vendor_info = {
          ...(processedQuote.vendor_info || {}),
          service_category: normalizedCategory,
        };
        await processedQuote.save();
        processedQuoteUpdated = true;
      }
    }

    if (inviteBid.quote_upload_id) {
      await this.quoteUploadModel
        .findByIdAndUpdate(inviteBid.quote_upload_id, {
          service_type: normalizedCategory,
        })
        .exec();
    }

    this.logger.log(
      `Admin updated invite bid ${inviteBidId} category to ${normalizedCategory}`,
    );

    return {
      message: "Invite bid category updated successfully",
      invite_bid: {
        id: inviteBid._id.toString(),
        service_category: inviteBid.service_category,
        other_service_description: inviteBid.other_service_description,
        processed_quote_updated: processedQuoteUpdated,
      },
    };
  }

  /**
   * Get vendor submitted quotes for a customer quote upload ID (Admin only)
   */
  async getVendorSubmittedQuotesByCustomerQuote(
    userId: string,
    userRole: string,
    query: AdminVendorSubmittedQuotesQueryDto,
  ): Promise<AdminVendorSubmittedQuotesListResponseDto> {
    try {
      // Verify admin access
      if (userRole !== RoleEnum.ADMIN && userRole !== RoleEnum.SUB_ADMIN) {
        throw new ForbiddenException(
          "Access denied. Admin privileges required.",
        );
      }

      const { quote_upload_id, page = 1, limit = 10 } = query;
      const skip = (page - 1) * limit;

      // Validate customer quote upload exists
      const customerQuoteUpload = await this.quoteUploadModel
        .findById(quote_upload_id)
        .lean()
        .exec();

      if (!customerQuoteUpload) {
        throw new NotFoundException("Customer quote upload not found");
      }

      // Find invite bids for this customer quote upload
      const inviteBids = await this.inviteBidModel
        .find({
          quote_upload_id: new Types.ObjectId(quote_upload_id),
        })
        .select("_id")
        .lean()
        .exec();

      if (inviteBids.length === 0) {
        return {
          vendor_submitted_quotes: [],
          total: 0,
          page,
          limit,
          total_pages: 0,
          has_next: false,
          has_prev: false,
          message: "No vendor submitted quotes found for this customer quote",
        };
      }

      const inviteBidIds = inviteBids.map((bid) => bid._id);

      // Build filter for vendor bid submissions
      const filter: any = {
        invite_bid_id: { $in: inviteBidIds },
      };

      // Apply filters
      if (query.status) {
        filter.status = query.status;
      }

      if (query.service_category) {
        filter.service_category = {
          $regex: query.service_category,
          $options: "i",
        };
      }

      if (query.zip_code) {
        filter.zip_code = query.zip_code;
      }

      if (query.date_from || query.date_to) {
        filter.created_at = {};
        if (query.date_from) {
          filter.created_at.$gte = new Date(query.date_from);
        }
        if (query.date_to) {
          filter.created_at.$lte = new Date(query.date_to);
        }
      }

      // Build sort
      const sortField = query.sort_by || "created_at";
      const sortOrder = query.sort_order === "asc" ? 1 : -1;
      const sort: any = { [sortField]: sortOrder };

      // Get total count
      let total = await this.vendorBidSubmissionModel.countDocuments(filter);

      // Apply search if provided
      if (query.search) {
        const searchRegex = { $regex: query.search, $options: "i" };
        const searchFilter = {
          ...filter,
          $or: [{ service_category: searchRegex }, { zip_code: searchRegex }],
        };

        // Get vendor IDs matching search
        const vendors = await this.vendorModel
          .find({
            business_name: searchRegex,
          })
          .select("_id")
          .lean()
          .exec();

        const vendorIds = vendors.map((v) => v._id);

        // Get customer IDs matching search
        const customers = await this.userModel
          .find({
            $or: [
              { first_name: searchRegex },
              { last_name: searchRegex },
              { email: searchRegex },
            ],
          })
          .select("_id")
          .lean()
          .exec();

        const customerIds = customers.map((c) => c._id);

        if (vendorIds.length > 0 || customerIds.length > 0) {
          searchFilter.$or = [
            { service_category: searchRegex },
            { zip_code: searchRegex },
            ...(vendorIds.length > 0
              ? [{ vendor_id: { $in: vendorIds } }]
              : []),
            ...(customerIds.length > 0
              ? [{ customer_id: { $in: customerIds } }]
              : []),
          ];
        }

        total =
          await this.vendorBidSubmissionModel.countDocuments(searchFilter);
        filter.$or = searchFilter.$or;
      }

      // Get vendor bid submissions with populated data
      const vendorBidSubmissions = await this.vendorBidSubmissionModel
        .find(query.search ? filter : filter)
        .populate(
          "vendor_id",
          "business_name business_license_number service_categories",
        )
        .populate("vendor_user_id", "first_name last_name email phone_number")
        .populate("customer_id", "first_name last_name email phone_number")
        .populate(
          "quote_upload_id",
          "file_name file_url file_size mime_type contractor_name service_type location zip_code",
        )
        .populate("processed_quote_id", "-__v")
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec();

      // Format response with merged quote and vendor data
      const vendorSubmittedQuotes = await Promise.all(
        vendorBidSubmissions.map(async (submission: any) => {
          // Merge quote and vendor prices for each submission
          const mergedQuoteAndVendor = await this.mergeQuoteAndVendor(
            submission,
            submission.processed_quote_id || undefined,
          );

          return {
            _id: submission._id.toString(),
            vendor_bid_submission_id: submission._id.toString(),
            invite_bid_id: submission.invite_bid_id.toString(),
            vendor_id:
              submission.vendor_id?._id?.toString() ||
              submission.vendor_id?.toString(),
            vendor_user_id:
              submission.vendor_user_id?._id?.toString() ||
              submission.vendor_user_id?.toString(),
            customer_id:
              submission.customer_id?._id?.toString() ||
              submission.customer_id?.toString(),
            quote_upload_id:
              submission.quote_upload_id?._id?.toString() ||
              submission.quote_upload_id?.toString(),
            processed_quote_id:
              submission.processed_quote_id?._id?.toString() ||
              submission.processed_quote_id?.toString() ||
              undefined,
            message_to_customer: submission.message_to_customer,
            status: submission.status,
            customer_viewed: submission.customer_viewed || false,
            customer_viewed_at: submission.customer_viewed_at,
            service_category: submission.service_category,
            zip_code: submission.zip_code,
            labor_item_prices: submission.labor_item_prices || [],
            fee_item_prices: submission.fee_item_prices || [],
            additional_fees_and_taxes_items:
              submission.additional_fees_and_taxes_items || [],
            // Payment status fields
            vendor_payment_status: submission.vendor_payment_status || null,
            vendor_payment_issue_resolved_at:
              submission.vendor_payment_issue_resolved_at || null,
            customer_payment_status: submission.customer_payment_status || null,
            vendor: submission.vendor_id,
            customer: submission.customer_id,
            vendor_quote_upload: submission.quote_upload_id,
            processed_quote: submission.processed_quote_id || undefined,
            mergedQuoteAndVendor: mergedQuoteAndVendor,
            created_at: submission.created_at,
            updated_at: submission.updated_at,
          };
        }),
      );

      // Calculate pagination
      const total_pages = Math.ceil(total / limit);
      const has_next = page < total_pages;
      const has_prev = page > 1;

      this.logger.log(
        `Admin retrieved vendor submitted quotes: ${vendorSubmittedQuotes.length} quotes, page ${page}/${total_pages}, customer quote: ${quote_upload_id}`,
      );

      return {
        vendor_submitted_quotes: vendorSubmittedQuotes,
        total,
        page,
        limit,
        total_pages,
        has_next,
        has_prev,
        message: "Vendor submitted quotes retrieved successfully",
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      this.logger.error("Error retrieving vendor submitted quotes:", error);
      throw new BadRequestException(
        "Failed to retrieve vendor submitted quotes",
      );
    }
  }

  /**
   * Get vendor submitted quote details by ID (Admin only)
   */
  async getVendorSubmittedQuoteDetails(
    userId: string,
    userRole: string,
    vendorBidSubmissionId: string,
  ): Promise<AdminVendorSubmittedQuoteDetailsResponseDto> {
    try {
      // Verify admin access
      if (userRole !== RoleEnum.ADMIN && userRole !== RoleEnum.SUB_ADMIN) {
        throw new ForbiddenException(
          "Access denied. Admin privileges required.",
        );
      }

      // Validate ObjectId
      const submissionId = new Types.ObjectId(vendorBidSubmissionId);

      // Get vendor bid submission with all populated data
      const vendorBidSubmission = await this.vendorBidSubmissionModel
        .findById(submissionId)
        .populate("vendor_id", "-__v")
        .populate("vendor_user_id", "-__v")
        .populate("customer_id", "-__v")
        .populate("quote_upload_id", "-__v")
        .populate("processed_quote_id", "-__v")
        .populate("invite_bid_id", "-__v")
        .lean()
        .exec();

      if (!vendorBidSubmission) {
        throw new NotFoundException("Vendor submitted quote not found");
      }

      // Get the invite bid to access customer's processed quote
      const inviteBid = vendorBidSubmission.invite_bid_id as any;
      const inviteBidId = inviteBid?._id || inviteBid;

      // Get customer's processed quote from the invite bid (not vendor's processed quote)
      // This is the quote that vendors are bidding against
      let processedQuote = undefined;
      if (inviteBid?.processed_quote_id) {
        // If invite bid is populated and has processed_quote_id, fetch it
        const processedQuoteId =
          inviteBid.processed_quote_id?._id || inviteBid.processed_quote_id;
        if (processedQuoteId) {
          processedQuote = await this.processedQuoteModel
            .findById(processedQuoteId)
            .lean()
            .exec();
        }
      } else if (inviteBidId) {
        // If invite bid is not fully populated, fetch it to get processed_quote_id
        const fullInviteBid = await this.inviteBidModel
          .findById(inviteBidId)
          .select("processed_quote_id")
          .lean()
          .exec();
        if (fullInviteBid?.processed_quote_id) {
          processedQuote = await this.processedQuoteModel
            .findById(fullInviteBid.processed_quote_id)
            .lean()
            .exec();
        }
      }

      // Merge quote and vendor prices (similar to getInviteBidById)
      // This merges customer's line items with vendor's item_prices
      const mergedQuoteAndVendor = await this.mergeQuoteAndVendor(
        vendorBidSubmission,
        processedQuote,
      );

      // Format response
      const formattedSubmission: any = {
        _id: vendorBidSubmission._id.toString(),
        invite_bid_id:
          vendorBidSubmission.invite_bid_id?._id?.toString() ||
          vendorBidSubmission.invite_bid_id?.toString(),
        vendor_id:
          vendorBidSubmission.vendor_id?._id?.toString() ||
          vendorBidSubmission.vendor_id?.toString(),
        vendor_user_id:
          vendorBidSubmission.vendor_user_id?._id?.toString() ||
          vendorBidSubmission.vendor_user_id?.toString(),
        customer_id:
          vendorBidSubmission.customer_id?._id?.toString() ||
          vendorBidSubmission.customer_id?.toString(),
        quote_upload_id:
          vendorBidSubmission.quote_upload_id?._id?.toString() ||
          vendorBidSubmission.quote_upload_id?.toString(),
        processed_quote_id:
          vendorBidSubmission.processed_quote_id?._id?.toString() ||
          vendorBidSubmission.processed_quote_id?.toString() ||
          undefined,
        message_to_customer: vendorBidSubmission.message_to_customer,
        status: vendorBidSubmission.status,
        customer_viewed: vendorBidSubmission.customer_viewed || false,
        customer_viewed_at: vendorBidSubmission.customer_viewed_at,
        service_category: vendorBidSubmission.service_category,
        zip_code: vendorBidSubmission.zip_code,
        // Payment status fields
        vendor_payment_status:
          vendorBidSubmission.vendor_payment_status || null,
        vendor_payment_issue_resolved_at:
          vendorBidSubmission.vendor_payment_issue_resolved_at || null,
        customer_payment_status:
          vendorBidSubmission.customer_payment_status || null,
        labor_items: processedQuote?.labor_items || [],
        labor_item_prices: vendorBidSubmission.labor_item_prices || [],
        fees_and_taxes_items: this.formatFeesAndTaxesItems(
          processedQuote?.fees_and_taxes_items || [],
          processedQuote,
        ),
        fee_item_prices: vendorBidSubmission.fee_item_prices || [],
        additional_fees_and_taxes_items:
          vendorBidSubmission.additional_fees_and_taxes_items || [],
        vendor: vendorBidSubmission.vendor_id,
        customer: vendorBidSubmission.customer_id,
        vendor_quote_upload: vendorBidSubmission.quote_upload_id,
        processed_quote: vendorBidSubmission.processed_quote_id || undefined,
        invite_bid: vendorBidSubmission.invite_bid_id,
        mergedQuoteAndVendor: mergedQuoteAndVendor,
        created_at: vendorBidSubmission.created_at,
        updated_at: vendorBidSubmission.updated_at,
      };

      this.logger.log(
        `Admin retrieved vendor submitted quote details: ${vendorBidSubmissionId}`,
      );

      return {
        vendor_submitted_quote: formattedSubmission,
        message: "Vendor submitted quote details retrieved successfully",
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      this.logger.error(
        "Error retrieving vendor submitted quote details:",
        error,
      );
      throw new BadRequestException(
        "Failed to retrieve vendor submitted quote details",
      );
    }
  }

  /**
   * Get approved vendor bid details for a customer quote upload (Admin only)
   */
  async getApprovedVendorBidsByQuoteUpload(
    userId: string,
    userRole: string,
    query: AdminApprovedVendorBidsQueryDto,
  ): Promise<AdminApprovedVendorBidsResponseDto> {
    try {
      // Verify admin access
      if (userRole !== RoleEnum.ADMIN && userRole !== RoleEnum.SUB_ADMIN) {
        throw new ForbiddenException(
          "Access denied. Admin privileges required.",
        );
      }

      const { quote_upload_id } = query;

      // Validate customer quote upload exists
      const customerQuoteUpload = await this.quoteUploadModel
        .findById(quote_upload_id)
        .lean()
        .exec();

      if (!customerQuoteUpload) {
        throw new NotFoundException("Customer quote upload not found");
      }

      // Find invite bids for this customer quote upload
      const inviteBids = await this.inviteBidModel
        .find({
          quote_upload_id: new Types.ObjectId(quote_upload_id),
        })
        .select("_id processed_quote_id")
        .lean()
        .exec();

      if (inviteBids.length === 0) {
        return {
          quote_upload: customerQuoteUpload,
          processed_quote: null,
          approved_vendor_bids: [],
          total_approved: 0,
          message: "No invite bids found for this quote upload",
        };
      }

      const inviteBidIds = inviteBids.map((bid) => bid._id);

      // Find approved vendor bid submissions for this quote upload
      const approvedBids = await this.vendorBidSubmissionModel
        .find({
          invite_bid_id: { $in: inviteBidIds },
          status: VendorBidStatus.APPROVED,
        })
        .populate("vendor_id", "-__v")
        .populate("vendor_user_id", "-__v")
        .populate("customer_id", "-__v")
        .populate("quote_upload_id", "-__v")
        .populate("processed_quote_id", "-__v")
        .populate("invite_bid_id", "-__v")
        .sort({ created_at: -1 })
        .lean()
        .exec();

      // Get customer's processed quote (from the first invite bid)
      let processedQuote = null;
      const firstInviteBid = inviteBids[0];
      if (firstInviteBid?.processed_quote_id) {
        const processedQuoteId =
          firstInviteBid.processed_quote_id?._id ||
          firstInviteBid.processed_quote_id;
        if (processedQuoteId) {
          processedQuote = await this.processedQuoteModel
            .findById(processedQuoteId)
            .lean()
            .exec();
        }
      }

      // Format approved vendor bids with merged quote and vendor data
      const formattedApprovedBids = await Promise.all(
        approvedBids.map(async (submission: any) => {
          // Get the invite bid to access customer's processed quote
          const inviteBid = submission.invite_bid_id as any;
          const inviteBidId = inviteBid?._id || inviteBid;

          // Get customer's processed quote from the invite bid
          let customerProcessedQuote = processedQuote;
          if (!customerProcessedQuote && inviteBid?.processed_quote_id) {
            const processedQuoteId =
              inviteBid.processed_quote_id?._id || inviteBid.processed_quote_id;
            if (processedQuoteId) {
              customerProcessedQuote = await this.processedQuoteModel
                .findById(processedQuoteId)
                .lean()
                .exec();
            }
          } else if (!customerProcessedQuote && inviteBidId) {
            const fullInviteBid = await this.inviteBidModel
              .findById(inviteBidId)
              .select("processed_quote_id")
              .lean()
              .exec();
            if (fullInviteBid?.processed_quote_id) {
              customerProcessedQuote = await this.processedQuoteModel
                .findById(fullInviteBid.processed_quote_id)
                .lean()
                .exec();
            }
          }

          // Merge quote and vendor prices
          const mergedQuoteAndVendor = await this.mergeQuoteAndVendor(
            submission,
            customerProcessedQuote,
          );

          return {
            _id: submission._id.toString(),
            vendor_bid_submission_id: submission._id.toString(),
            invite_bid_id: submission.invite_bid_id?._id
              ? submission.invite_bid_id._id.toString()
              : submission.invite_bid_id.toString(),
            vendor_id: submission.vendor_id?._id
              ? submission.vendor_id._id.toString()
              : submission.vendor_id.toString(),
            vendor_user_id: submission.vendor_user_id?._id
              ? submission.vendor_user_id._id.toString()
              : submission.vendor_user_id.toString(),
            customer_id: submission.customer_id?._id
              ? submission.customer_id._id.toString()
              : submission.customer_id.toString(),
            quote_upload_id: submission.quote_upload_id?._id
              ? submission.quote_upload_id._id.toString()
              : submission.quote_upload_id?.toString() || null,
            processed_quote_id: submission.processed_quote_id?._id
              ? submission.processed_quote_id._id.toString()
              : submission.processed_quote_id?.toString() || null,
            message_to_customer: submission.message_to_customer || null,
            status: submission.status,
            customer_viewed: submission.customer_viewed || false,
            customer_viewed_at: submission.customer_viewed_at || null,
            service_category: submission.service_category,
            zip_code: submission.zip_code,
            item_prices: submission.item_prices || [],
            labor_item_prices: submission.labor_item_prices || [],
            fee_item_prices: submission.fee_item_prices || [],
            additional_fees_and_taxes_items:
              submission.additional_fees_and_taxes_items || [],
            vendor: submission.vendor_id || null,
            customer: submission.customer_id || null,
            vendor_quote_upload: submission.quote_upload_id || null,
            processed_quote: submission.processed_quote_id || null,
            mergedQuoteAndVendor: mergedQuoteAndVendor,
            created_at: submission.created_at,
            updated_at: submission.updated_at,
          };
        }),
      );

      this.logger.log(
        `Admin retrieved approved vendor bids for quote upload: ${quote_upload_id}`,
      );

      return {
        quote_upload: {
          _id: customerQuoteUpload._id.toString(),
          file_name: customerQuoteUpload.file_name,
          file_url: customerQuoteUpload.file_url,
          file_size: customerQuoteUpload.file_size,
          mime_type: customerQuoteUpload.mime_type,
          contractor_name: customerQuoteUpload.contractor_name,
          service_type: customerQuoteUpload.service_type,
          location: customerQuoteUpload.location,
          zip_code: customerQuoteUpload.zip_code,
          created_at: customerQuoteUpload.created_at,
          updated_at: customerQuoteUpload.updated_at,
        },
        processed_quote: processedQuote,
        approved_vendor_bids: formattedApprovedBids,
        total_approved: formattedApprovedBids.length,
        message: "Approved vendor bid details retrieved successfully",
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      this.logger.error("Error retrieving approved vendor bid details:", error);
      throw new BadRequestException(
        "Failed to retrieve approved vendor bid details",
      );
    }
  }

  /**
   * Get payment history for vendor and customer from Stripe (Admin only)
   * Only returns captured payments
   */
  async getPaymentHistory(
    userId: string,
    userRole: string,
    query: PaymentHistoryQueryDto,
  ): Promise<PaymentHistoryResponseDto> {
    try {
      // Verify admin access
      if (userRole !== RoleEnum.ADMIN && userRole !== RoleEnum.SUB_ADMIN) {
        throw new ForbiddenException(
          "Access denied. Admin privileges required.",
        );
      }

      const { quote_upload_id } = query;

      // Validate customer quote upload exists
      const customerQuoteUpload = await this.quoteUploadModel
        .findById(quote_upload_id)
        .lean()
        .exec();

      if (!customerQuoteUpload) {
        throw new NotFoundException("Customer quote upload not found");
      }

      // Find invite bids for this customer quote upload
      const inviteBids = await this.inviteBidModel
        .find({
          quote_upload_id: new Types.ObjectId(quote_upload_id),
        })
        .select("_id")
        .lean()
        .exec();

      if (inviteBids.length === 0) {
        return {
          quote_upload_id,
          quote_upload: {
            _id: customerQuoteUpload._id.toString(),
            file_name: customerQuoteUpload.file_name,
            file_url: customerQuoteUpload.file_url,
            created_at: customerQuoteUpload.created_at,
          },
          payment_history: [],
          total: 0,
          total_with_issues: 0,
          message: "No invite bids found for this quote upload",
        };
      }

      const inviteBidIds = inviteBids.map((bid) => bid._id);

      // Find all vendor bid submissions for this quote upload
      const vendorBidSubmissions = await this.vendorBidSubmissionModel
        .find({
          invite_bid_id: { $in: inviteBidIds },
        })
        .populate("vendor_id", "-__v")
        .populate("vendor_user_id", "-__v")
        .populate("customer_id", "-__v")
        .sort({ created_at: -1 })
        .lean()
        .exec();

      // Process each submission and get payment details from Stripe
      const paymentHistory: VendorBidPaymentHistoryDto[] = [];
      let totalWithIssues = 0;

      for (const submission of vendorBidSubmissions) {
        const submissionAny = submission as any;

        // Get customer payment details (only if captured)
        let customerPayment: CustomerPaymentDetailsDto = {
          status: submissionAny.customer_payment_status || "not_required",
          payment_intent_id: submissionAny.customer_payment_intent_id || null,
          has_issue: false,
        };

        // Only fetch from Stripe if payment is captured
        if (
          submissionAny.customer_payment_status === "captured" &&
          submissionAny.customer_payment_intent_id
        ) {
          try {
            const customerPaymentIntent =
              await this.stripeService.retrievePaymentIntent(
                submissionAny.customer_payment_intent_id,
              );

            if (customerPaymentIntent) {
              // Get charges data (expanded from Stripe)
              const paymentIntentAny = customerPaymentIntent as any;
              let charges =
                paymentIntentAny.charges &&
                typeof paymentIntentAny.charges === "object" &&
                "data" in paymentIntentAny.charges
                  ? paymentIntentAny.charges.data
                  : [];

              // If charges are empty, try to fetch them directly
              if (!charges || charges.length === 0) {
                try {
                  charges = await this.stripeService.getChargesByPaymentIntent(
                    submissionAny.customer_payment_intent_id,
                  );
                } catch (error) {
                  this.logger.warn(
                    `Failed to fetch charges for payment intent ${submissionAny.customer_payment_intent_id}: ${error.message}`,
                  );
                }
              }

              // Calculate amount captured and refunded from charges
              let amountCaptured = 0;
              let amountRefunded = 0;
              if (charges && charges.length > 0) {
                amountCaptured = charges.reduce(
                  (sum, charge: any) => sum + (charge.amount_captured || 0),
                  0,
                );
                amountRefunded = charges.reduce(
                  (sum, charge: any) => sum + (charge.amount_refunded || 0),
                  0,
                );
              }

              customerPayment.payment_intent_details = {
                payment_intent_id: customerPaymentIntent.id,
                status: customerPaymentIntent.status,
                amount: customerPaymentIntent.amount,
                currency: customerPaymentIntent.currency,
                amount_captured: amountCaptured,
                amount_refunded: amountRefunded,
                payment_method:
                  typeof customerPaymentIntent.payment_method === "string"
                    ? customerPaymentIntent.payment_method
                    : customerPaymentIntent.payment_method?.toString() || null,
                customer:
                  typeof customerPaymentIntent.customer === "string"
                    ? customerPaymentIntent.customer
                    : customerPaymentIntent.customer?.toString() || null,
                description: customerPaymentIntent.description || null,
                metadata: customerPaymentIntent.metadata || {},
                created: new Date(customerPaymentIntent.created * 1000),
                last_payment_error: customerPaymentIntent.last_payment_error
                  ? {
                      type: customerPaymentIntent.last_payment_error.type,
                      code: customerPaymentIntent.last_payment_error.code,
                      message: customerPaymentIntent.last_payment_error.message,
                      param: customerPaymentIntent.last_payment_error.param,
                      decline_code:
                        customerPaymentIntent.last_payment_error.decline_code,
                    }
                  : null,
                charges: charges || [],
              };

              // Try to get invoice associated with this payment intent
              try {
                const invoice =
                  await this.stripeService.getInvoiceByPaymentIntent(
                    submissionAny.customer_payment_intent_id,
                  );

                // If invoice exists, get the PDF
                if (invoice) {
                  // Retrieve the invoice to get the latest data including invoice_pdf
                  const fullInvoice = await this.stripeService.getInvoice(
                    invoice.id,
                  );

                  customerPayment.invoice_details = {
                    invoice_id: fullInvoice.id,
                    invoice_number: fullInvoice.number || null,
                    status: fullInvoice.status,
                    amount_due: fullInvoice.amount_due,
                    amount_paid: fullInvoice.amount_paid,
                    currency: fullInvoice.currency,
                    hosted_invoice_url: fullInvoice.hosted_invoice_url || null,
                    invoice_pdf: fullInvoice.invoice_pdf || null, // Direct PDF URL from invoice
                    created: new Date(fullInvoice.created * 1000),
                    due_date: fullInvoice.due_date
                      ? new Date(fullInvoice.due_date * 1000)
                      : null,
                  };
                  customerPayment.payment_intent_details.invoice_id =
                    fullInvoice.id;
                }
              } catch (error) {
                this.logger.warn(
                  `Failed to retrieve invoice for customer payment intent ${submissionAny.customer_payment_intent_id}: ${error.message}`,
                );
                // Try to get receipt PDF URL from charges as fallback
                if (charges && charges.length > 0) {
                  const charge = charges[0] as any;
                  // Try to get receipt PDF URL (direct PDF download)
                  let receiptPdfUrl = null;

                  // Check if charge has receipt_pdf field (direct PDF URL)
                  if (charge.receipt_pdf) {
                    receiptPdfUrl = charge.receipt_pdf;
                  }
                  // If receipt_url exists, convert to PDF URL by appending /pdf
                  else if (charge.receipt_url) {
                    // Convert receipt URL to PDF URL
                    // Format: pay.stripe.com/receipts/... -> pay.stripe.com/receipts/.../pdf
                    receiptPdfUrl = charge.receipt_url.endsWith("/pdf")
                      ? charge.receipt_url
                      : `${charge.receipt_url}/pdf`;
                  }

                  if (receiptPdfUrl) {
                    customerPayment.invoice_details = {
                      invoice_id: null,
                      invoice_number: null,
                      status: "paid",
                      amount_due: customerPaymentIntent.amount,
                      amount_paid: customerPaymentIntent.amount,
                      currency: customerPaymentIntent.currency,
                      hosted_invoice_url: null,
                      invoice_pdf: receiptPdfUrl, // Direct PDF URL
                      receipt_pdf: receiptPdfUrl,
                      created: new Date(customerPaymentIntent.created * 1000),
                      due_date: null,
                    };
                  }
                }
              }
            }
          } catch (error) {
            this.logger.error(
              `Failed to retrieve customer payment intent ${submissionAny.customer_payment_intent_id}: ${error.message}`,
            );
          }

          if (submissionAny.customer_payment_error_code) {
            customerPayment.error_code =
              submissionAny.customer_payment_error_code;
            customerPayment.error_message =
              submissionAny.customer_payment_error_message;
            customerPayment.has_issue = true;
            totalWithIssues++;
          }
        } else if (submissionAny.customer_payment_status === "failed") {
          customerPayment.error_code =
            submissionAny.customer_payment_error_code;
          customerPayment.error_message =
            submissionAny.customer_payment_error_message;
          customerPayment.has_issue = true;
          totalWithIssues++;
        }

        // Get vendor payment details (only if captured)
        let vendorPayment: VendorPaymentDetailsDto = {
          status: submissionAny.vendor_payment_status || "not_required",
          payment_intent_id: submissionAny.vendor_payment_intent_id || null,
          has_issue: false,
        };

        // Only fetch from Stripe if payment is captured
        if (
          submissionAny.vendor_payment_status === "captured" &&
          submissionAny.vendor_payment_intent_id
        ) {
          try {
            const vendorPaymentIntent =
              await this.stripeService.retrievePaymentIntent(
                submissionAny.vendor_payment_intent_id,
              );

            if (vendorPaymentIntent) {
              // Get charges data (expanded from Stripe)
              const paymentIntentAny = vendorPaymentIntent as any;
              let charges =
                paymentIntentAny.charges &&
                typeof paymentIntentAny.charges === "object" &&
                "data" in paymentIntentAny.charges
                  ? paymentIntentAny.charges.data
                  : [];

              // If charges are empty, try to fetch them directly
              if (!charges || charges.length === 0) {
                try {
                  charges = await this.stripeService.getChargesByPaymentIntent(
                    submissionAny.vendor_payment_intent_id,
                  );
                } catch (error) {
                  this.logger.warn(
                    `Failed to fetch charges for payment intent ${submissionAny.vendor_payment_intent_id}: ${error.message}`,
                  );
                }
              }

              // Calculate amount captured and refunded from charges
              let amountCaptured = 0;
              let amountRefunded = 0;
              if (charges && charges.length > 0) {
                amountCaptured = charges.reduce(
                  (sum, charge: any) => sum + (charge.amount_captured || 0),
                  0,
                );
                amountRefunded = charges.reduce(
                  (sum, charge: any) => sum + (charge.amount_refunded || 0),
                  0,
                );
              }

              vendorPayment.payment_intent_details = {
                payment_intent_id: vendorPaymentIntent.id,
                status: vendorPaymentIntent.status,
                amount: vendorPaymentIntent.amount,
                currency: vendorPaymentIntent.currency,
                amount_captured: amountCaptured,
                amount_refunded: amountRefunded,
                payment_method:
                  typeof vendorPaymentIntent.payment_method === "string"
                    ? vendorPaymentIntent.payment_method
                    : vendorPaymentIntent.payment_method?.toString() || null,
                customer:
                  typeof vendorPaymentIntent.customer === "string"
                    ? vendorPaymentIntent.customer
                    : vendorPaymentIntent.customer?.toString() || null,
                description: vendorPaymentIntent.description || null,
                metadata: vendorPaymentIntent.metadata || {},
                created: new Date(vendorPaymentIntent.created * 1000),
                last_payment_error: vendorPaymentIntent.last_payment_error
                  ? {
                      type: vendorPaymentIntent.last_payment_error.type,
                      code: vendorPaymentIntent.last_payment_error.code,
                      message: vendorPaymentIntent.last_payment_error.message,
                      param: vendorPaymentIntent.last_payment_error.param,
                      decline_code:
                        vendorPaymentIntent.last_payment_error.decline_code,
                    }
                  : null,
                charges: charges || [],
              };

              // Try to get invoice associated with this payment intent
              try {
                const invoice =
                  await this.stripeService.getInvoiceByPaymentIntent(
                    submissionAny.vendor_payment_intent_id,
                  );

                // If invoice exists, get the PDF
                if (invoice) {
                  // Retrieve the invoice to get the latest data including invoice_pdf
                  const fullInvoice = await this.stripeService.getInvoice(
                    invoice.id,
                  );

                  vendorPayment.invoice_details = {
                    invoice_id: fullInvoice.id,
                    invoice_number: fullInvoice.number || null,
                    status: fullInvoice.status,
                    amount_due: fullInvoice.amount_due,
                    amount_paid: fullInvoice.amount_paid,
                    currency: fullInvoice.currency,
                    hosted_invoice_url: fullInvoice.hosted_invoice_url || null,
                    invoice_pdf: fullInvoice.invoice_pdf || null, // Direct PDF URL from invoice
                    created: new Date(fullInvoice.created * 1000),
                    due_date: fullInvoice.due_date
                      ? new Date(fullInvoice.due_date * 1000)
                      : null,
                  };
                  vendorPayment.payment_intent_details.invoice_id =
                    fullInvoice.id;
                }
              } catch (error) {
                this.logger.warn(
                  `Failed to retrieve invoice for vendor payment intent ${submissionAny.vendor_payment_intent_id}: ${error.message}`,
                );
                // Try to get receipt PDF URL from charges as fallback
                if (charges && charges.length > 0) {
                  const charge = charges[0] as any;
                  // Try to get receipt PDF URL (direct PDF download)
                  let receiptPdfUrl = null;

                  // Check if charge has receipt_pdf field (direct PDF URL)
                  if (charge.receipt_pdf) {
                    receiptPdfUrl = charge.receipt_pdf;
                  }
                  // If receipt_url exists, convert to PDF URL by appending /pdf
                  else if (charge.receipt_url) {
                    // Convert receipt URL to PDF URL
                    receiptPdfUrl = charge.receipt_url.endsWith("/pdf")
                      ? charge.receipt_url
                      : `${charge.receipt_url}/pdf`;
                  }

                  // Note: receipt URLs don't have PDF endpoints, so we skip this
                  // The invoice creation above should handle PDF generation
                }
              }
            }
          } catch (error) {
            this.logger.error(
              `Failed to retrieve vendor payment intent ${submissionAny.vendor_payment_intent_id}: ${error.message}`,
            );
          }

          if (submissionAny.vendor_payment_error_code) {
            vendorPayment.error_code = submissionAny.vendor_payment_error_code;
            vendorPayment.error_message =
              submissionAny.vendor_payment_error_message;
            vendorPayment.has_issue = true;
            totalWithIssues++;
          }
        } else if (submissionAny.vendor_payment_status === "failed") {
          vendorPayment.error_code = submissionAny.vendor_payment_error_code;
          vendorPayment.error_message =
            submissionAny.vendor_payment_error_message;
          vendorPayment.has_issue = true;
          vendorPayment.issue_resolved_at =
            submissionAny.vendor_payment_issue_resolved_at || null;
          totalWithIssues++;
        }

        // Only include if at least one payment is captured
        if (
          customerPayment.status === "captured" ||
          vendorPayment.status === "captured"
        ) {
          paymentHistory.push({
            vendor_bid_submission_id: submissionAny._id.toString(),
            vendor_id: submissionAny.vendor_id?._id
              ? submissionAny.vendor_id._id.toString()
              : submissionAny.vendor_id.toString(),
            vendor: submissionAny.vendor_id || null,
            customer_id: submissionAny.customer_id?._id
              ? submissionAny.customer_id._id.toString()
              : submissionAny.customer_id.toString(),
            customer: submissionAny.customer_id || null,
            bid_status: submissionAny.status,
            customer_payment: customerPayment,
            vendor_payment: vendorPayment,
            payment_summary: submissionAny.payment_summary || null,
            created_at: submissionAny.created_at,
            updated_at: submissionAny.updated_at,
          });
        }
      }

      this.logger.log(
        `Admin retrieved payment history for quote upload: ${quote_upload_id}`,
      );

      return {
        quote_upload_id,
        quote_upload: {
          _id: customerQuoteUpload._id.toString(),
          file_name: customerQuoteUpload.file_name,
          file_url: customerQuoteUpload.file_url,
          file_size: customerQuoteUpload.file_size,
          mime_type: customerQuoteUpload.mime_type,
          contractor_name: customerQuoteUpload.contractor_name,
          service_type: customerQuoteUpload.service_type,
          location: customerQuoteUpload.location,
          zip_code: customerQuoteUpload.zip_code,
          created_at: customerQuoteUpload.created_at,
          updated_at: customerQuoteUpload.updated_at,
        },
        payment_history: paymentHistory,
        total: paymentHistory.length,
        total_with_issues: totalWithIssues,
        message: "Payment history retrieved successfully",
      };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      this.logger.error("Error retrieving payment history:", error);
      throw new BadRequestException("Failed to retrieve payment history");
    }
  }

  /**
   * Merge function
   * - matches vendor unit price by item_index -> assumes line_items array order corresponds to item_index (0..n-1)
   * - returns array of objects with both prices + totals + diff + percentDiff
   */
  async mergeQuoteAndVendor(inviteBid: any, processedQuote: any) {
    // map vendor prices by item_index
    const vendorPriceMap = new Map();
    // If vendorBidSubmission is not found, vendor unit prices will be null
    if (inviteBid?.item_prices) {
      (inviteBid.item_prices || []).forEach((p) =>
        vendorPriceMap.set(Number(p.item_index), Number(p.unit_price)),
      );
    }

    // Handle case where processedQuote is null/undefined
    if (!processedQuote || !processedQuote.line_items) {
      return [];
    }

    const merged = (processedQuote.line_items || []).map((li, idx) => {
      const customerUnit = Number(li.unit_price || 0);
      const vendorUnit = vendorPriceMap.has(idx)
        ? Number(vendorPriceMap.get(idx))
        : null;

      const customerTotal = customerUnit * Number(li.quantity || 1);
      const vendorTotal =
        vendorUnit !== null ? vendorUnit * Number(li.quantity || 1) : null;

      // difference: vendor - customer (could be negative)
      const diff = vendorUnit !== null ? vendorUnit - customerUnit : null;
      // percent difference relative to customer: ((vendor - customer) / customer) * 100
      const percentDiff =
        vendorUnit !== null && customerUnit !== 0
          ? ((vendorUnit - customerUnit) / customerUnit) * 100
          : null;

      return {
        item_index: idx,
        item_name: li.item_name,
        quantity: Number(li.quantity || 1),
        unit_price: customerUnit,
        vendor_unit_price: vendorUnit,
        // customer_total_price: customerTotal,
        description: li.description,
        classification_tag: li.classification_tag,
        verdict: li.verdict,
        benchmark_price_range: li.benchmark_price_range,
        price_deviation_percentage: li.price_deviation_percentage,
        model_number: li.model_number,
        brand: li.brand,
        warranty_info: li.warranty_info,
        notes: li.notes,
        fairness_score: li.fairness_score,
        // vendor_total_price: vendorTotal,/
        difference: diff,
        percent_difference: percentDiff, // positive => vendor more expensive, negative => vendor cheaper
      };
    });

    return merged;
  }
}
