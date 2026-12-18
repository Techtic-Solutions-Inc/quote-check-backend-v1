import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  HttpStatus,
  Query,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from "@nestjs/swagger";
import { VendorSuggestionService } from "./vendor-suggestion.service";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { User } from "../../common/decorators/user.decorator";
import { ApiResponseDto } from "../../common/dto/api-response.dto";
import { VendorSuggestionsResponseDto } from "./dto/vendor-suggestion.dto";
import { UserDocument } from "@/database/schemas/user.schema";

@ApiTags("Vendor Suggestions")
@Controller("vendor-suggestions")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class VendorSuggestionController {
  constructor(
    private readonly vendorSuggestionService: VendorSuggestionService
  ) {}

  @Get(":processedQuoteId")
  @Roles(RoleEnum.USER)
  @ApiQuery({
    name: "fetch_all",
    required: false,
    description:
      "When true, returns all platform vendors for the customer's ZIP code",
    schema: { type: "boolean", default: false },
  })
  @ApiOperation({
    summary: "Get vendor suggestions for a processed quote",
    description: `
      Fetches vendor suggestions for a processed quote with low fairness score.
      
      **Business Logic:**
      - Only works if quote's fairness score is below MIN_FAIRNESS_SCORE and not above MAX_FAIRNESS_SCORE_VENDORS_SUGGETION
      - Suggestions offered when: fairness_score < MIN_FAIRNESS_SCORE (default: 50)
      - Suggestions NOT offered when: fairness_score >= MIN or fairness_score > MAX (default: 70)
      - For free plan customers: Returns 1 nearest vendor
      - For paid plan customers: Returns up to PAID_PLAN_VENDOR_LIMIT vendors (default: 3)
      - Prioritizes platform vendors first, supplements with Google Maps if needed
      - Returns existing suggestions if already generated
      
      **Requirements:**
      - Processed quote must be in 'completed' processing status
      - Customer must have a valid zip code in their profile
      - Processed quote must have service category information
    `,
  })
  @ApiParam({
    name: "processedQuoteId",
    description: "MongoDB ObjectId of the processed quote",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Vendor suggestions retrieved successfully",
    schema: {
      example: {
        success: true,
        message: "Vendor suggestions retrieved successfully",
        data: {
          suggestions: [
            {
              id: "507f1f77bcf86cd799439012",
              quote_id: "507f1f77bcf86cd799439009",
              processed_quote_id: "507f1f77bcf86cd799439011",
              customer_id: "507f1f77bcf86cd799439010",
              vendor_id: "507f1f77bcf86cd799439013",
              source: "database",
              service_category: "PLUMBING",
              customer_zip_code: "90001",
              vendor_details: {
                business_name: "ABC Plumbing Services",
                location: {
                  address: "123 Main St, Los Angeles, CA 90001",
                  city: "Los Angeles",
                  state: "CA",
                  zip_code: "90001",
                  latitude: 34.0522,
                  longitude: -118.2437,
                  distance: 2.5,
                },
                contact_info: {
                  phone: "+1 (555) 123-4567",
                  email: "contact@abcplumbing.com",
                  website: "https://www.abcplumbing.com",
                },
                service_categories: ["PLUMBING", "HVAC"],
                rating: 4.5,
                total_reviews: 128,
                business_license_number: "LIC-123456",
              },
              is_contacted: false,
              quote_fairness_score: 45,
              customer_subscription_type: "customer_trial",
              created_at: "2025-01-15T10:30:00.000Z",
              updated_at: "2025-01-15T10:30:00.000Z",
            },
          ],
          total: 1,
          service_category: "PLUMBING",
          customer_zip_code: "90001",
          fairness_score: 45,
          min_fairness_threshold: 50,
          source_type: "existing",
          message: "Returning previously found vendor suggestions",
          customer_plan: {
            subscription_type: "customer_monthly",
            plan_type: "paid",
            vendor_limit: 3,
            max_vendors_allowed: 3,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid quote ID or quote not completed",
    schema: {
      example: {
        success: false,
        message: "Quote processing is not completed yet",
        error: "Bad Request",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote or customer not found",
    schema: {
      example: {
        success: false,
        message: "Processed quote with ID 507f1f77bcf86cd799439011 not found",
        error: "Not Found",
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async getVendorSuggestions(
    @Param("processedQuoteId") processedQuoteId: string,
    @Query("fetch_all") fetchAllParam: string | undefined,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    const customerId = user._id as any;
    const fetchAll =
      typeof fetchAllParam === "string" &&
      ["true", "1"].includes(fetchAllParam.toLowerCase());
    const result = await this.vendorSuggestionService.getVendorSuggestions(
      processedQuoteId,
      customerId,
      fetchAll
    );

    // Calculate response data
    const suggestions = result.suggestions;
    const firstSuggestion = suggestions[0];

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Vendor suggestions retrieved successfully",
      data: {
        suggestions: suggestions.map((s) => this.formatSuggestion(s)),
        total: suggestions.length,
        service_category: firstSuggestion?.service_category || "N/A",
        customer_zip_code: firstSuggestion?.customer_zip_code || "N/A",
        fairness_score: firstSuggestion?.quote_fairness_score || 0,
        min_fairness_threshold: parseInt(process.env.MIN_FAIRNESS_SCORE) || 50,
        source_type: result.source_type,
        message: result.message,
        customer_plan: result.customer_plan, // Add plan info
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post(":processedQuoteId/refetch")
  @Roles(RoleEnum.USER)
  @ApiQuery({
    name: "fetch_all",
    required: false,
    description:
      "When true, returns all platform vendors for the customer's ZIP code",
    schema: { type: "boolean", default: false },
  })
  @ApiOperation({
    summary: "Refetch and regenerate vendor suggestions",
    description: `
      Deletes existing vendor suggestions and generates new ones for the processed quote.
      
      **Use Cases:**
      - Customer wants fresh vendor recommendations
      - Previous suggestions were not satisfactory
      - Customer's location or preferences changed
      
      **Business Logic:**
      - Deletes all existing suggestions for the processed quote
      - Performs a fresh search in database and Google Maps
      - Returns newly generated suggestions
      - Same fairness score rules apply: score < MIN_FAIRNESS_SCORE and score <= MAX_FAIRNESS_SCORE_VENDORS_SUGGETION
      - Same subscription rules apply: free plan (1 vendor) vs paid plan (configurable limit)
    `,
  })
  @ApiParam({
    name: "processedQuoteId",
    description: "MongoDB ObjectId of the processed quote",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Vendor suggestions refetched successfully",
    schema: {
      example: {
        success: true,
        message: "Vendor suggestions refetched successfully",
        data: {
          suggestions: [
            {
              id: "507f1f77bcf86cd799439014",
              quote_id: "507f1f77bcf86cd799439009",
              processed_quote_id: "507f1f77bcf86cd799439011",
              customer_id: "507f1f77bcf86cd799439010",
              source: "google_maps",
              service_category: "PLUMBING",
              customer_zip_code: "90001",
              vendor_details: {
                business_name: "XYZ Plumbing & Repair",
                location: {
                  address: "456 Oak Ave, Los Angeles, CA 90002",
                  zip_code: "90002",
                  latitude: 34.0599,
                  longitude: -118.2511,
                  distance: 3.2,
                },
                contact_info: {
                  phone: "+1 (555) 987-6543",
                  website: "https://www.xyzplumbing.com",
                },
                service_categories: ["PLUMBING"],
                rating: 4.7,
                total_reviews: 215,
                google_place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4",
              },
              is_contacted: false,
              quote_fairness_score: 45,
              customer_subscription_type: "customer_monthly",
              created_at: "2025-01-15T11:00:00.000Z",
              updated_at: "2025-01-15T11:00:00.000Z",
            },
          ],
          total: 3,
          service_category: "PLUMBING",
          customer_zip_code: "90001",
          fairness_score: 45,
          min_fairness_threshold: 50,
          source_type: "new",
          message: "Found 3 vendor(s) for PLUMBING near 90001",
          customer_plan: {
            subscription_type: "customer_monthly",
            plan_type: "paid",
            vendor_limit: 3,
            max_vendors_allowed: 3,
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid quote ID or quote not completed",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Quote or customer not found",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  async refetchVendorSuggestions(
    @Param("processedQuoteId") processedQuoteId: string,
    @Query("fetch_all") fetchAllParam: string | undefined,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    const customerId = user._id as any;
    const fetchAll =
      typeof fetchAllParam === "string" &&
      ["true", "1"].includes(fetchAllParam.toLowerCase());
    const result = await this.vendorSuggestionService.refetchVendorSuggestions(
      processedQuoteId,
      customerId,
      fetchAll
    );

    // Calculate response data
    const suggestions = result.suggestions;
    const firstSuggestion = suggestions[0];

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Vendor suggestions refetched successfully",
      data: {
        suggestions: suggestions.map((s) => this.formatSuggestion(s)),
        total: suggestions.length,
        service_category: firstSuggestion?.service_category || "N/A",
        customer_zip_code: firstSuggestion?.customer_zip_code || "N/A",
        fairness_score: firstSuggestion?.quote_fairness_score || 0,
        min_fairness_threshold: parseInt(process.env.MIN_FAIRNESS_SCORE) || 50,
        source_type: result.source_type,
        message: result.message,
        customer_plan: result.customer_plan, // Add plan info
      },
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Format suggestion document for response
   */
  private formatSuggestion(suggestion: any) {
    return {
      id: suggestion._id?.toString(),
      quote_id: suggestion.quote_id?.toString(),
      processed_quote_id: suggestion.processed_quote_id?.toString(),
      customer_id: suggestion.customer_id?.toString(),
      vendor_id: suggestion.vendor_id?.toString(),
      source: suggestion.source,
      service_category: suggestion.service_category,
      customer_zip_code: suggestion.customer_zip_code,
      vendor_details: suggestion.vendor_details,
      is_contacted: suggestion.is_contacted,
      quote_fairness_score: suggestion.quote_fairness_score,
      customer_subscription_type: suggestion.customer_subscription_type,
      created_at: suggestion.created_at,
      updated_at: suggestion.updated_at,
    };
  }
}
