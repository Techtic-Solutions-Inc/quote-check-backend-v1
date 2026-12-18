import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { ConfigService } from "@nestjs/config";
import {
  VendorSuggestion,
  VendorSuggestionDocument,
  VendorSourceEnum,
} from "../../database/schemas/vendor-suggestion.schema";
import { ProcessedQuote } from "../../database/schemas/processed-quote.schema";
import { User } from "../../database/schemas/user.schema";
import { Vendor } from "../../database/schemas/vendor.schema";
import { Subscription } from "../../database/schemas/subscription.schema";
import { GoogleMapsService } from "../../common/services/google-maps.service";
import {
  normalizeServiceCategory,
  ServiceCategoryEnum,
} from "../../common/constants/service-categories.constant";
import {
  buildOtherJobKeywords,
  buildServiceCategoryMongoFilter,
  resolveJobCategoryForMatching,
  vendorMatchesJobCategory,
} from "../../common/utils/service-category-matching.util";
import { VendorStatusEnum } from "../../common/constants/vendor-status.constant";
import {
  QuoteUpload,
  QuoteUploadDocument,
} from "@/database/schemas/quote-upload.schema";

@Injectable()
export class VendorSuggestionService {
  private readonly logger = new Logger(VendorSuggestionService.name);
  private readonly minFairnessScore: number;
  private readonly maxFairnessScore: number;
  private readonly paidPlanVendorLimit: number;

  constructor(
    @InjectModel(VendorSuggestion.name)
    private vendorSuggestionModel: Model<VendorSuggestionDocument>,
    @InjectModel(ProcessedQuote.name)
    private processedQuoteModel: Model<ProcessedQuote>,
    @InjectModel(QuoteUpload.name)
    private quoteUploadModel: Model<QuoteUploadDocument>,
    @InjectModel(User.name)
    private userModel: Model<User>,
    @InjectModel(Vendor.name)
    private vendorModel: Model<Vendor>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<Subscription>,
    private googleMapsService: GoogleMapsService,
    private configService: ConfigService
  ) {
    // Get minimum fairness score from environment variables (default: 50)
    this.minFairnessScore =
      parseInt(this.configService.get<string>("MIN_FAIRNESS_SCORE")) || 50;

    // Get maximum fairness score from environment variables (default: 70)
    this.maxFairnessScore =
      parseInt(
        this.configService.get<string>("MAX_FAIRNESS_SCORE_VENDORS_SUGGETION")
      ) || 70;

    // Get vendor limit for paid plans from environment variables (default: 3)
    this.paidPlanVendorLimit =
      parseInt(this.configService.get<string>("PAID_PLAN_VENDOR_LIMIT")) || 3;
  }

  /**
   * Get vendor suggestions for a processed quote
   * If suggestions already exist in DB, return them
   * Otherwise, find and store new suggestions
   */
  async getVendorSuggestions(
    processedQuoteId: string,
    customerId: string,
    fetch_all = false
  ) {
    try {
      // Validate processed quote ID
      if (!Types.ObjectId.isValid(processedQuoteId)) {
        throw new BadRequestException("Invalid processed quote ID");
      }

      // Check if suggestions already exist
      const existingSuggestions = await this.vendorSuggestionModel
        .find({
          processed_quote_id: new Types.ObjectId(processedQuoteId),
          customer_id: new Types.ObjectId(customerId),
        })
        .sort({ "vendor_details.location.distance": 1 })
        .exec();

      if (!fetch_all && existingSuggestions && existingSuggestions.length > 0) {
        this.logger.log(
          `Found ${existingSuggestions.length} existing suggestions for processed quote ${processedQuoteId}`
        );

        const subscription = await this.subscriptionModel
          .findOne({
            user_id: new Types.ObjectId(customerId),
            status: "active",
          })
          .exec();

        // const subscriptionType = subscription?.type || "customer_trial";
        // const isTrialSubscription = subscriptionType === "customer_trial";

        const subscriptionType = subscription?.type || "customer";
        const isTrialSubscription =
          subscriptionType === "customer" &&
          Number(subscription?.price || "0") === 0;
        const vendorLimit = isTrialSubscription ? 1 : this.paidPlanVendorLimit;

        return {
          suggestions: existingSuggestions,
          source_type: "existing",
          message: "Returning previously found vendor suggestions",
          customer_plan: {
            subscription_type: subscriptionType,
            plan_type: isTrialSubscription ? "free" : "paid",
            vendor_limit: vendorLimit,
            max_vendors_allowed: isTrialSubscription
              ? 1
              : this.paidPlanVendorLimit,
          },
        };
      }

      // No existing suggestions, find new ones
      this.logger.log(
        `Finding new vendor suggestions for processed quote ${processedQuoteId}`
      );
      return await this.findAndStoreVendorSuggestions(
        processedQuoteId,
        customerId,
        fetch_all
      );
    } catch (error) {
      this.logger.error(
        `Error getting vendor suggestions: ${error.message}`,
        error.stack
      );
      throw new BadRequestException(
        "No vendor suggestions found for your quote. Please try again later."
      );
    }
  }

  /**
   * Refetch and regenerate vendor suggestions for a processed quote
   * This will delete existing suggestions and find new ones
   */
  async refetchVendorSuggestions(
    processedQuoteId: string,
    customerId: string,
    fetch_all = false
  ) {
    try {
      // Validate processed quote ID
      if (!Types.ObjectId.isValid(processedQuoteId)) {
        throw new BadRequestException("Invalid processed quote ID");
      }

      // Delete existing suggestions for this processed quote and customer
      const deleteResult = await this.vendorSuggestionModel
        .deleteMany({
          processed_quote_id: new Types.ObjectId(processedQuoteId),
          customer_id: new Types.ObjectId(customerId),
        })
        .exec();

      this.logger.log(
        `Deleted ${deleteResult.deletedCount} existing suggestions for processed quote ${processedQuoteId}`
      );

      // Find and store new suggestions
      return await this.findAndStoreVendorSuggestions(
        processedQuoteId,
        customerId,
        fetch_all
      );
    } catch (error) {
      this.logger.error(
        `No vendor suggestions found for your quote. Please try again later.`,
        error.stack
      );
      throw new BadRequestException(
        "No vendor suggestions found for your quote. Please try again later."
      );
    }
  }

  /**
   * Find and store vendor suggestions based on processed quote and customer info
   */
  private async findAndStoreVendorSuggestions(
    processedQuoteId: string,
    customerId: string,
    fetch_all = false
  ) {
    // Get processed quote
    const processedQuote = await this.processedQuoteModel
      .findById(processedQuoteId)
      .exec();

    if (!processedQuote) {
      throw new NotFoundException(
        `Processed quote with ID ${processedQuoteId} not found`
      );
    }

    // Validate processing status
    if (processedQuote.processing_status !== "completed") {
      throw new BadRequestException(
        "Quote processing is not completed yet. Please wait for processing to complete."
      );
    }

    // Get fairness score
    const fairnessScore = processedQuote.fairness_analysis?.fairness_score || 0;

    // Check if fairness score is too high (above maximum threshold)
    if (fairnessScore > this.maxFairnessScore) {
      throw new HttpException(
        {
          statusCode: HttpStatus.OK,
          message: `Quote fairness score (${fairnessScore}) is above the maximum threshold (${this.maxFairnessScore}). The quote is fair enough and vendor suggestions are not needed.`,
          data: {
            fairness_score: fairnessScore,
            max_fairness_threshold: this.maxFairnessScore,
            suggestions_needed: false,
            reason: "score_too_high",
          },
        },
        HttpStatus.OK
      );
    }

    // Check if fairness score is below minimum threshold (quote is unfair, needs suggestions)
    // if (fairnessScore >= this.minFairnessScore) {
    //   throw new HttpException(
    //     {
    //       statusCode: HttpStatus.OK,
    //       message: `Quote fairness score (${fairnessScore}) is within acceptable range (${this.minFairnessScore}-${this.maxFairnessScore}). Vendor suggestions are not needed.`,
    //       data: {
    //         fairness_score: fairnessScore,
    //         min_fairness_threshold: this.minFairnessScore,
    //         max_fairness_threshold: this.maxFairnessScore,
    //         suggestions_needed: false,
    //         reason: "score_acceptable",
    //       },
    //     },
    //     HttpStatus.OK
    //   );
    // }

    // Get service category and customer zip code
    const serviceCategory = processedQuote.vendor_info?.service_category;
    if (!serviceCategory) {
      throw new BadRequestException(
        "Service category not found in the processed quote"
      );
    }

    // Get customer information
    const customer = await this.userModel.findById(customerId).exec();
    if (!customer) {
      throw new NotFoundException(`Customer with ID ${customerId} not found`);
    }

    const uplaodedQuote = await this.quoteUploadModel
      .findById(processedQuote.quote_upload_id)
      .exec();

    const customerZipCode =
      uplaodedQuote?.zip_code ||
      processedQuote?.vendor_info?.zip_code ||
      customer?.zip_code;

    if (!customerZipCode) {
      throw new BadRequestException(
        "Customer zip code not found. Please update your profile with a valid zip code."
      );
    }

    // Get customer's subscription
    const subscription = await this.subscriptionModel
      .findOne({ user_id: new Types.ObjectId(customerId), status: "active" })
      .exec();

    // const subscriptionType = subscription?.type || "customer_trial";
    // const isTrialSubscription = subscriptionType === "customer_trial";

    const subscriptionType = subscription?.type || "customer";
    const isTrialSubscription =
      subscriptionType === "customer" &&
      Number(subscription?.price || "0") === 0;

    // Determine how many vendors to return based on subscription type
    // Free plan: 1 vendor, Paid plans: configurable limit (default 3)
    const vendorLimit = isTrialSubscription ? 1 : this.paidPlanVendorLimit;
    const effectiveLimit = fetch_all ? Number.MAX_SAFE_INTEGER : vendorLimit;

    this.logger.log(
      `Finding ${
        fetch_all ? "all available" : vendorLimit
      } vendors for ${serviceCategory} near ${customerZipCode} (Subscription: ${subscriptionType})`
    );

    // First, try to find vendors in our database (platform vendors are prioritized)
    let vendorsToSuggest = await this.findVendorsInDatabase(
      serviceCategory,
      processedQuote,
      uplaodedQuote,
      customerZipCode,
      effectiveLimit,
      customer,
      fetch_all
    );

    this.logger.log(
      `Found ${vendorsToSuggest.length} platform vendor(s) in database`
    );

    // If we don't have enough vendors, supplement with Google Maps
    if (!fetch_all && vendorsToSuggest.length < vendorLimit) {
      const additionalVendorsNeeded = vendorLimit - vendorsToSuggest.length;

      this.logger.log(
        `Need ${additionalVendorsNeeded} more vendor(s). Searching Google Maps for ZIP ${customerZipCode}...`
      );

      try {
        const googleVendors = await this.findVendorsFromGoogleMaps(
          serviceCategory,
          customerZipCode,
          additionalVendorsNeeded
        );

        if (googleVendors.length > 0) {
          // Add Google vendors after platform vendors (platform vendors come first)
          vendorsToSuggest = [...vendorsToSuggest, ...googleVendors];
          this.logger.log(
            `Added ${googleVendors.length} Google Maps vendor(s). Total: ${vendorsToSuggest.length}`
          );
        } else {
          this.logger.warn(
            `No additional vendors found via Google Maps for ZIP ${customerZipCode}.`
          );
        }
      } catch (error) {
        this.logger.warn(
          `Could not fetch vendors from Google Maps: ${error.message}.`
        );
        // Continue with whatever platform vendors we have
      }
    } else {
      this.logger.log(
        `Found sufficient platform vendor(s). Total: ${vendorsToSuggest.length}`
      );
    }

    // Check if we have any vendors to suggest
    if (vendorsToSuggest.length === 0) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: `No vendors found for ${serviceCategory} service near ZIP code ${customerZipCode}.`,
          data: {
            service_category: serviceCategory,
            customer_zip_code: customerZipCode,
            vendors_found: 0,
            google_maps_available: !!this.googleMapsService,
          },
        },
        HttpStatus.NOT_FOUND
      );
    }

    // Get quote upload ID from processed quote
    const quoteUploadId = processedQuote.quote_upload_id;

    if (fetch_all) {
      const suggestions = vendorsToSuggest.map((vendor) =>
        this.buildSuggestionResponse(
          quoteUploadId.toString(),
          processedQuoteId,
          customerId,
          vendor,
          serviceCategory,
          customerZipCode,
          fairnessScore,
          subscriptionType
        )
      );

      return {
        suggestions,
        source_type: "database_all",
        message: `Found ${suggestions.length} platform vendor(s) for ${serviceCategory} near ${customerZipCode}`,
        customer_plan: {
          subscription_type: subscriptionType,
          plan_type: isTrialSubscription ? "free" : "paid",
          vendor_limit: vendorLimit,
          max_vendors_allowed: isTrialSubscription
            ? 1
            : this.paidPlanVendorLimit,
        },
      };
    }

    // Store vendor suggestions in database
    const storedSuggestions = await this.storeVendorSuggestions(
      quoteUploadId.toString(),
      processedQuoteId,
      customerId,
      vendorsToSuggest,
      serviceCategory,
      customerZipCode,
      fairnessScore,
      subscriptionType
    );

    return {
      suggestions: storedSuggestions,
      source_type: "new",
      message: `Found ${storedSuggestions.length} vendor(s) for ${serviceCategory} near ${customerZipCode}`,
      customer_plan: {
        subscription_type: subscriptionType,
        plan_type: isTrialSubscription ? "free" : "paid",
        vendor_limit: vendorLimit,
        max_vendors_allowed: isTrialSubscription ? 1 : this.paidPlanVendorLimit,
      },
    };
  }

  /**
   * Find vendors in our database
   */
  private async findVendorsInDatabase(
    serviceCategory: string,
    processedQuote: any,
    quoteUpload: any,
    customerZipCode: string,
    limit: number,
    customer: any,
    fetch_all = false
  ) {
    try {
      const resolvedCategory = resolveJobCategoryForMatching(serviceCategory);
      if (!resolvedCategory) {
        return [];
      }

      const normalizedCategory = resolvedCategory.category;
      const categoryFilter = buildServiceCategoryMongoFilter(normalizedCategory);
      const jobKeywords =
        normalizedCategory === ServiceCategoryEnum.OTHER
          ? buildOtherJobKeywords(
              processedQuote,
              quoteUpload,
              resolvedCategory.freeTextDescription,
            )
          : [];

      if (!categoryFilter) {
        return [];
      }

      this.logger.log(
        `Searching database for vendors with category: ${normalizedCategory} serving ZIP: ${customerZipCode}`,
      );

      const vendors = await this.vendorModel
        .find({
          status: VendorStatusEnum.VERIFIED,
          ...categoryFilter,
        })
        .populate("user_id")
        .exec();

      if (!vendors || vendors.length === 0) {
        this.logger.log(
          `No vendors found in database for category ${normalizedCategory}`
        );
        return [];
      }

      this.logger.log(
        `Found ${vendors.length} vendor(s) with category ${normalizedCategory}. Filtering by ZIP code...`
      );

      // Calculate distance and filter by proximity
      const vendorsWithDistance = [];
      const customerLat = customer.latitude;
      const customerLng = customer.longitude;

      for (const vendor of vendors) {
        const matchesCategory = vendorMatchesJobCategory({
          vendorCategories: vendor.service_categories || [],
          vendorOtherDescription: vendor.other_service_description,
          jobCategory: normalizedCategory,
          jobKeywords,
          jobOtherDescription: resolvedCategory.freeTextDescription,
        });

        if (!matchesCategory) {
          continue;
        }

        // Check if vendor serves the customer's zip code
        // Check both service_zip_codes array and service_area array
        const servesZipCode =
          vendor.service_zip_codes?.includes(customerZipCode) ||
          vendor.service_area?.some(
            (area: any) => area.zip_code === customerZipCode
          );

        if (servesZipCode) {
          const vendorUser = vendor.user_id as any;

          // Calculate distance if coordinates are available
          let distance = null;
          if (
            customerLat &&
            customerLng &&
            vendorUser?.latitude &&
            vendorUser?.longitude
          ) {
            distance = this.calculateDistance(
              customerLat,
              customerLng,
              vendorUser.latitude,
              vendorUser.longitude
            );
          }

          vendorsWithDistance.push({
            vendor_id: vendor._id,
            source: VendorSourceEnum.DATABASE,
            business_name: vendor.business_name,
            address: vendorUser?.address || vendor.address || "N/A",
            city: vendorUser?.city || "",
            state: vendorUser?.state || "",
            zip_code:
              vendor.base_zip_code ||
              vendor.service_zip_codes?.[0] ||
              customerZipCode,
            latitude: vendorUser?.latitude,
            longitude: vendorUser?.longitude,
            distance: distance,
            rating: vendor.rating || 0,
            total_reviews: 0,
            phone: vendorUser?.phone_number || "",
            email: vendorUser?.email || "",
            website: null,
            service_categories: vendor.service_categories,
            business_license_number: vendor.business_license_number,
          });
        }
      }

      this.logger.log(
        `Found ${vendorsWithDistance.length} platform vendor(s) serving ZIP ${customerZipCode}`
      );

      // Sort by distance (if available) or rating
      vendorsWithDistance.sort((a, b) => {
        if (a.distance !== null && b.distance !== null) {
          return a.distance - b.distance;
        }
        return (b.rating || 0) - (a.rating || 0);
      });

      if (fetch_all) {
        return vendorsWithDistance;
      }

      return vendorsWithDistance.slice(0, limit);
    } catch (error) {
      this.logger.error(
        `Error finding vendors in database: ${error.message}`,
        error.stack
      );
      return [];
    }
  }

  /**
   * Find vendors from Google Maps - filtered by exact zip code match
   */
  private async findVendorsFromGoogleMaps(
    serviceCategory: string,
    zipCode: string,
    limit: number
  ) {
    try {
      const normalizedCategory = normalizeServiceCategory(serviceCategory);

      this.logger.log(
        `Searching Google Maps for category: ${normalizedCategory} at ZIP: ${zipCode}`
      );

      const googleVendors = await this.googleMapsService.findNearbyVendors(
        zipCode,
        normalizedCategory,
        limit
      );

      // Filter vendors to only include those with matching zip code
      const filteredVendors = googleVendors.filter((vendor) => {
        // Extract zip code from vendor's zip_code field or address
        const vendorZip = vendor.zip_code;
        return vendorZip === zipCode;
      });

      this.logger.log(
        `Found ${googleVendors.length} Google vendors, ${filteredVendors.length} match ZIP ${zipCode}`
      );

      return filteredVendors.map((vendor) => ({
        vendor_id: null,
        source: VendorSourceEnum.GOOGLE_MAPS,
        business_name: vendor.business_name,
        address: vendor.address,
        city: "",
        state: "",
        zip_code: vendor.zip_code,
        latitude: vendor.latitude,
        longitude: vendor.longitude,
        distance: vendor.distance,
        rating: vendor.rating || 0,
        total_reviews: vendor.total_reviews || 0,
        phone: vendor.phone || "",
        email: "",
        website: vendor.website || "",
        service_categories: [normalizedCategory],
        google_place_id: vendor.place_id,
      }));
    } catch (error) {
      this.logger.error(
        `Error finding vendors from Google Maps: ${error.message}`,
        error.stack
      );
      return [];
    }
  }

  /**
   * Store vendor suggestions in database
   */
  private async storeVendorSuggestions(
    quoteUploadId: string,
    processedQuoteId: string,
    customerId: string,
    vendors: any[],
    serviceCategory: string,
    customerZipCode: string,
    fairnessScore: number,
    subscriptionType: string
  ) {
    const suggestions = [];

    for (const vendor of vendors) {
      const suggestion = new this.vendorSuggestionModel({
        quote_id: new Types.ObjectId(quoteUploadId),
        processed_quote_id: new Types.ObjectId(processedQuoteId),
        customer_id: new Types.ObjectId(customerId),
        vendor_id: vendor.vendor_id
          ? new Types.ObjectId(vendor.vendor_id)
          : undefined,
        source: vendor.source,
        service_category: serviceCategory,
        customer_zip_code: customerZipCode,
        vendor_details: {
          business_name: vendor.business_name,
          location: {
            address: vendor.address,
            city: vendor.city,
            state: vendor.state,
            zip_code: vendor.zip_code,
            latitude: vendor.latitude,
            longitude: vendor.longitude,
            distance: vendor.distance,
          },
          contact_info: {
            phone: vendor.phone,
            email: vendor.email,
            website: vendor.website,
          },
          service_categories: vendor.service_categories,
          rating: vendor.rating,
          total_reviews: vendor.total_reviews,
          google_place_id: vendor.google_place_id,
          business_license_number: vendor.business_license_number,
        },
        is_contacted: false,
        quote_fairness_score: fairnessScore,
        customer_subscription_type: subscriptionType,
      });

      const saved = await suggestion.save();
      suggestions.push(saved);
    }

    return suggestions;
  }

  private buildSuggestionResponse(
    quoteUploadId: string,
    processedQuoteId: string,
    customerId: string,
    vendor: any,
    serviceCategory: string,
    customerZipCode: string,
    fairnessScore: number,
    subscriptionType: string
  ) {
    return {
      _id: null,
      quote_id: quoteUploadId,
      processed_quote_id: processedQuoteId,
      customer_id: customerId,
      vendor_id: vendor.vendor_id ? vendor.vendor_id.toString() : null,
      source: vendor.source,
      service_category: serviceCategory,
      customer_zip_code: customerZipCode,
      vendor_details: {
        business_name: vendor.business_name,
        location: {
          address: vendor.address,
          city: vendor.city,
          state: vendor.state,
          zip_code: vendor.zip_code,
          latitude: vendor.latitude,
          longitude: vendor.longitude,
          distance: vendor.distance,
        },
        contact_info: {
          phone: vendor.phone,
          email: vendor.email,
          website: vendor.website,
        },
        service_categories: vendor.service_categories,
        rating: vendor.rating,
        total_reviews: vendor.total_reviews,
        google_place_id: vendor.google_place_id,
        business_license_number: vendor.business_license_number,
      },
      is_contacted: false,
      quote_fairness_score: fairnessScore,
      customer_subscription_type: subscriptionType,
      created_at: new Date(),
      updated_at: new Date(),
    };
  }

  /**
   * Calculate distance between two coordinates (in miles) using Haversine formula
   */
  private calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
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
}
