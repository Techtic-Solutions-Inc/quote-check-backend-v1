import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { User } from "../../database/schemas/user.schema";
import { Vendor } from "../../database/schemas/vendor.schema";
import { QuoteUpload } from "../../database/schemas/quote-upload.schema";
import { ProcessedQuote } from "../../database/schemas/processed-quote.schema";
import { Subscription } from "../../database/schemas/subscription.schema";
import { RoleEnum } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { VendorStatusEnum } from "../../common/constants/vendor-status.constant";
import {
  ServiceCategoryEnum,
  SERVICE_CATEGORY_LABELS,
} from "../../common/constants/service-categories.constant";
import {
  DashboardKpisResponseDto,
  QuoteStatsDto,
  UserStatsDto,
  VendorStatsDto,
  RevenueStatsDto,
} from "./dto/dashboard-kpis.dto";
import { DashboardKpisQueryDto } from "./dto/dashboard-kpis-query.dto";
import { QuoteMetricsResponseDto } from "./dto/quote-metrics.dto";
import { UserSplitResponseDto } from "./dto/user-split.dto";
import {
  ServiceCategoryBreakdownResponseDto,
  ServiceCategoryBreakdownItemDto,
  ServiceCategoryBreakdownQueryDto,
} from "./dto/service-category-breakdown.dto";
import {
  CategoryDrillDownQueryDto,
  CategoryDrillDownResponseDto,
  QuoteDetailDto,
  CategoryDrillDownParams,
} from "./dto/category-drill-down.dto";

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(User.name) private user_model: Model<User>,
    @InjectModel(Vendor.name) private vendor_model: Model<Vendor>,
    @InjectModel(QuoteUpload.name)
    private quote_upload_model: Model<QuoteUpload>,
    @InjectModel(ProcessedQuote.name)
    private processed_quote_model: Model<ProcessedQuote>,
    @InjectModel(Subscription.name)
    private subscription_model: Model<Subscription>
  ) {}

  /**
   * Fetch all dashboard KPIs for Super Admin
   */
  async get_dashboard_kpis(
    query?: DashboardKpisQueryDto
  ): Promise<DashboardKpisResponseDto> {
    const timestamp = new Date().toISOString();

    // Fetch all KPIs in parallel for better performance
    const [quote_stats, user_stats, vendor_stats, revenue_stats] =
      await Promise.all([
        this.get_quote_stats(query),
        this.get_user_stats(query),
        this.get_vendor_stats(query),
        this.get_revenue_stats(query),
      ]);

    // Build date filter string for response
    let date_filter_string: string | undefined;
    if (query?.start_date && query?.end_date) {
      date_filter_string = `${query.start_date.split("T")[0]} to ${query.end_date.split("T")[0]}`;
    } else if (query?.start_date) {
      date_filter_string = `From ${query.start_date.split("T")[0]}`;
    } else if (query?.end_date) {
      date_filter_string = `Until ${query.end_date.split("T")[0]}`;
    }

    return {
      quote_stats,
      user_stats,
      vendor_stats,
      revenue_stats,
      date_filter: date_filter_string,
      timestamp,
      message: "Dashboard KPIs fetched successfully",
    };
  }

  /**
   * Get quote upload statistics
   */
  private async get_quote_stats(
    query?: DashboardKpisQueryDto
  ): Promise<QuoteStatsDto> {
    const now = new Date();
    const start_of_day = new Date(now.setHours(0, 0, 0, 0));
    const start_of_week = new Date(now.setDate(now.getDate() - now.getDay()));
    start_of_week.setHours(0, 0, 0, 0);
    const start_of_month = new Date(now.getFullYear(), now.getMonth(), 1);

    // Build date filter for quotes
    const date_filter: any = {};
    if (query?.start_date) {
      date_filter.created_at = { $gte: new Date(query.start_date) };
    }
    if (query?.end_date) {
      if (date_filter.created_at) {
        date_filter.created_at.$lte = new Date(query.end_date);
      } else {
        date_filter.created_at = { $lte: new Date(query.end_date) };
      }
    }

    // Base filter for all quote queries
    const base_filter = {
      deleted_at: null,
      ...date_filter,
    };

    // Fetch all quotes counts in parallel
    const [
      today,
      weekly,
      monthly,
      lifetime,
      free_users_quotes,
      premium_users_quotes,
    ] = await Promise.all([
      // Today's quotes (only if no date filter applied, otherwise use date filter)
      query?.start_date || query?.end_date
        ? this.quote_upload_model.countDocuments(base_filter)
        : this.quote_upload_model.countDocuments({
            created_at: { $gte: start_of_day },
            deleted_at: null,
          }),

      // Weekly quotes (only if no date filter applied, otherwise use date filter)
      query?.start_date || query?.end_date
        ? this.quote_upload_model.countDocuments(base_filter)
        : this.quote_upload_model.countDocuments({
            created_at: { $gte: start_of_week },
            deleted_at: null,
          }),

      // Monthly quotes (only if no date filter applied, otherwise use date filter)
      query?.start_date || query?.end_date
        ? this.quote_upload_model.countDocuments(base_filter)
        : this.quote_upload_model.countDocuments({
            created_at: { $gte: start_of_month },
            deleted_at: null,
          }),

      // Lifetime quotes (use date filter if provided, otherwise all time)
      this.quote_upload_model.countDocuments(base_filter),

      // Quotes by free users (users with free subscription type)
      this.get_quotes_by_subscription_type("free", query),

      // Quotes by premium users (users with paid subscription type)
      this.get_quotes_by_subscription_type("premium", query),
    ]);

    return {
      today,
      weekly,
      monthly,
      lifetime,
      by_free_users: free_users_quotes,
      by_premium_users: premium_users_quotes,
    };
  }

  /**
   * Get quotes count by subscription type
   */
  private async get_quotes_by_subscription_type(
    type: string,
    query?: DashboardKpisQueryDto
  ): Promise<number> {
    // First, get all active users (not deleted, status=ACTIVE, both USER and VENDOR roles)
    const active_users = await this.user_model
      .find({
        role: RoleEnum.USER,
        status: UserStatusEnum.ACTIVE,
        deleted_at: null,
      })
      .select("_id")
      .lean();

    const active_user_ids = active_users.map((user) => user._id);

    if (active_user_ids.length === 0) {
      return 0;
    }

    // Get subscriptions for these active users with the specified subscription type
    const subscription_filter: any = {
      status: "active",
      user_id: { $in: active_user_ids },
    };

    if (type === "free") {
      subscription_filter.type = { $in: ["customer_trial", "vendor_trial"] };
    } else if (type === "premium") {
      subscription_filter.type = {
        $nin: ["customer_trial", "vendor_trial"],
        $exists: true,
      };
    }

    const subscriptions = await this.subscription_model
      .find(subscription_filter)
      .select("user_id")
      .lean();

    const user_ids = subscriptions.map((sub) => sub.user_id);

    if (user_ids.length === 0) {
      return 0;
    }

    // Build date filter for quotes
    const date_filter: any = {};
    if (query?.start_date) {
      date_filter.created_at = { $gte: new Date(query.start_date) };
    }
    if (query?.end_date) {
      if (date_filter.created_at) {
        date_filter.created_at.$lte = new Date(query.end_date);
      } else {
        date_filter.created_at = { $lte: new Date(query.end_date) };
      }
    }

    // Count quotes uploaded by these users
    return this.quote_upload_model.countDocuments({
      uploader_id: { $in: user_ids },
      deleted_at: null,
      ...date_filter,
    });
  }

  /**
   * Get user statistics (free vs premium split)
   */
  private async get_user_stats(
    query?: DashboardKpisQueryDto
  ): Promise<UserStatsDto> {
    // Build date filter for user creation
    const date_filter: any = {};
    if (query?.start_date) {
      date_filter.created_at = { $gte: new Date(query.start_date) };
    }
    if (query?.end_date) {
      if (date_filter.created_at) {
        date_filter.created_at.$lte = new Date(query.end_date);
      } else {
        date_filter.created_at = { $lte: new Date(query.end_date) };
      }
    }

    // Get active user IDs (apply date filter if provided)
    const user_filter = {
      role: RoleEnum.USER,
      status: UserStatusEnum.ACTIVE,
      deleted_at: null,
      ...date_filter,
    };

    const active_users = await this.user_model
      .find(user_filter)
      .select("_id")
      .lean();

    const active_user_ids = active_users.map((user) => user._id);

    if (active_user_ids.length === 0) {
      return {
        free_users_count: 0,
        premium_users_count: 0,
        total_active_users: 0,
      };
    }

    // Get subscription types for active users
    const [free_subscriptions, premium_subscriptions] = await Promise.all([
      // Free users (trial subscriptions)
      this.subscription_model.countDocuments({
        user_id: { $in: active_user_ids },
        status: "active",
        type: { $in: ["customer_trial", "vendor_trial"] },
      }),

      // Premium users (non-trial subscriptions)
      this.subscription_model.countDocuments({
        user_id: { $in: active_user_ids },
        status: "active",
        type: { $nin: ["customer_trial", "vendor_trial"], $exists: true },
      }),
    ]);

    return {
      free_users_count: free_subscriptions,
      premium_users_count: premium_subscriptions,
      total_active_users: active_user_ids.length,
    };
  }

  /**
   * Get vendor statistics by status
   */
  private async get_vendor_stats(
    query?: DashboardKpisQueryDto
  ): Promise<VendorStatsDto> {
    // Build date filter for vendor creation
    const date_filter: any = {};
    if (query?.start_date) {
      date_filter.created_at = { $gte: new Date(query.start_date) };
    }
    if (query?.end_date) {
      if (date_filter.created_at) {
        date_filter.created_at.$lte = new Date(query.end_date);
      } else {
        date_filter.created_at = { $lte: new Date(query.end_date) };
      }
    }

    const [total_onboarded, pending_approval, suspended, rejected] =
      await Promise.all([
        // Onboarded (verified) vendors
        this.user_model.countDocuments({
          status: VendorStatusEnum.VERIFIED,
          ...date_filter,
        }),

        // Pending approval
        this.vendor_model.countDocuments({
          status: VendorStatusEnum.PENDING,
          ...date_filter,
        }),

        // Suspended vendors
        this.user_model.countDocuments({
          status: VendorStatusEnum.SUSPENDED,
          role: RoleEnum.VENDOR,
          deleted_at: null,
          ...date_filter,
        }),

        // Rejected vendors
        this.vendor_model.countDocuments({
          status: VendorStatusEnum.REJECTED,
          ...date_filter,
        }),
      ]);

    // Get active vendors (verified vendors with active user status)
    const verified_vendors = await this.vendor_model
      .find({
        status: VendorStatusEnum.VERIFIED,
        ...date_filter,
      })
      .select("user_id")
      .lean();

    const verified_vendor_user_ids = verified_vendors.map(
      (vendor) => vendor.user_id
    );

    const active = await this.user_model.countDocuments({
      role: RoleEnum.VENDOR,
      status: UserStatusEnum.ACTIVE,
      deleted_at: null,
      ...date_filter,
    });

    return {
      total_onboarded,
      pending_approval,
      active,
      suspended,
      rejected,
    };
  }

  /**
   * Get revenue statistics
   * Note: This currently uses subscription data. When Stripe is integrated,
   * this should fetch real-time data from Stripe API
   */
  private async get_revenue_stats(
    query?: DashboardKpisQueryDto
  ): Promise<RevenueStatsDto> {
    const now = new Date();
    const start_of_month = new Date(now.getFullYear(), now.getMonth(), 1);
    const start_of_year = new Date(now.getFullYear(), 0, 1);

    // Build date filter for subscriptions
    const date_filter: any = {};
    if (query?.start_date) {
      date_filter.start_date = { $gte: new Date(query.start_date) };
    }
    if (query?.end_date) {
      if (date_filter.start_date) {
        date_filter.start_date.$lte = new Date(query.end_date);
      } else {
        date_filter.start_date = { $lte: new Date(query.end_date) };
      }
    }

    // Get all active subscriptions for revenue calculation
    const all_subscriptions = await this.subscription_model
      .find({
        status: "active",
        ...date_filter,
      })
      .lean();

    // Calculate MTD revenue (subscriptions created this month)
    const mtd_subscriptions = all_subscriptions.filter(
      (sub) => new Date(sub.start_date) >= start_of_month
    );
    const mtd = mtd_subscriptions.reduce(
      (sum, sub) => sum + (sub.price || 0),
      0
    );

    // Calculate YTD revenue (subscriptions created this year)
    const ytd_subscriptions = all_subscriptions.filter(
      (sub) => new Date(sub.start_date) >= start_of_year
    );
    const ytd = ytd_subscriptions.reduce(
      (sum, sub) => sum + (sub.price || 0),
      0
    );

    // Calculate user subscription revenue (customer_trial and other customer types)
    const user_subscription_revenue = all_subscriptions
      .filter(
        (sub) => sub.type?.includes("customer") || sub.type === "customer_trial"
      )
      .reduce((sum, sub) => sum + (sub.price || 0), 0);

    // Calculate vendor subscription revenue (vendor_trial and other vendor types)
    const vendor_subscription_revenue = all_subscriptions
      .filter(
        (sub) => sub.type?.includes("vendor") || sub.type === "vendor_trial"
      )
      .reduce((sum, sub) => sum + (sub.price || 0), 0);

    // TODO: Implement refunds tracking when Stripe is integrated
    const refunds_issued = 0;

    // Get currency from first subscription or default to USD
    const currency =
      all_subscriptions.length > 0
        ? all_subscriptions[0].currency || "usd"
        : "usd";

    return {
      mtd,
      ytd,
      user_subscription_revenue,
      vendor_subscription_revenue,
      refunds_issued,
      currency,
    };
  }

  /**
   * Get quote metrics for Admin Dashboard
   * Returns total quotes uploaded across different timeframes and user types
   */
  async get_quote_metrics(): Promise<QuoteMetricsResponseDto> {
    const now = new Date();
    const start_of_day = new Date(now.setHours(0, 0, 0, 0));
    const start_of_week = new Date(now.setDate(now.getDate() - now.getDay()));
    start_of_week.setHours(0, 0, 0, 0);
    const start_of_month = new Date(now.getFullYear(), now.getMonth(), 1);

    // Fetch all quote counts in parallel
    const [today, weekly, monthly, lifetime, free_users, premium_users] =
      await Promise.all([
        // Today's quotes
        this.quote_upload_model.countDocuments({
          created_at: { $gte: start_of_day },
          deleted_at: null,
        }),

        // Weekly quotes
        this.quote_upload_model.countDocuments({
          created_at: { $gte: start_of_week },
          deleted_at: null,
        }),

        // Monthly quotes
        this.quote_upload_model.countDocuments({
          created_at: { $gte: start_of_month },
          deleted_at: null,
        }),

        // Lifetime quotes (total)
        this.quote_upload_model.countDocuments({
          deleted_at: null,
        }),

        // Quotes by free users
        this.get_quotes_by_subscription_type("free"),

        // Quotes by premium users
        this.get_quotes_by_subscription_type("premium"),
      ]);

    return {
      total: lifetime,
      today,
      weekly,
      monthly,
      lifetime,
      free_users,
      premium_users,
      message: "Quote metrics fetched successfully",
    };
  }

  /**
   * Get active users split (Free vs Premium)
   * Returns count of active users segmented by subscription type
   */
  async get_active_users_split(): Promise<UserSplitResponseDto> {
    try {
      // Get all active users (exclude suspended and deleted)
      const active_users = await this.user_model
        .find({
          role: { $in: [RoleEnum.USER, RoleEnum.VENDOR] },
          status: UserStatusEnum.ACTIVE,
          deleted_at: null,
        })
        .select("_id")
        .lean();

      const active_user_ids = active_users.map((user) => user._id);

      // If no active users, return zeros
      if (active_user_ids.length === 0) {
        return {
          free_users: 0,
          premium_users: 0,
          total_active_users: 0,
          message: "Active users split fetched successfully",
        };
      }

      // Get subscription types for active users
      const [free_users_count, premium_users_count] = await Promise.all([
        // Free users (trial subscriptions)
        this.subscription_model.countDocuments({
          user_id: { $in: active_user_ids },
          status: "active",
          type: { $in: ["customer_trial", "vendor_trial"] },
        }),

        // Premium users (non-trial subscriptions)
        this.subscription_model.countDocuments({
          user_id: { $in: active_user_ids },
          status: "active",
          type: { $nin: ["customer_trial", "vendor_trial"], $exists: true },
        }),
      ]);

      return {
        free_users: free_users_count,
        premium_users: premium_users_count,
        total_active_users: active_user_ids.length,
        message: "Active users split fetched successfully",
      };
    } catch (error) {
      console.error("Error fetching active users split:", error);
      throw new Error("Failed to fetch active users split");
    }
  }

  /**
   * Get service category breakdown data for Admin Dashboard
   * Returns aggregated data on quote volume and average fairness scores per service category
   */
  async get_service_category_breakdown(
    query: ServiceCategoryBreakdownQueryDto
  ): Promise<ServiceCategoryBreakdownResponseDto> {
    try {
      const timestamp = new Date().toISOString();

      // Build date filter for quotes
      const date_filter: any = {};
      if (query.start_date) {
        date_filter.created_at = { $gte: new Date(query.start_date) };
      }
      if (query.end_date) {
        if (date_filter.created_at) {
          date_filter.created_at.$lte = new Date(query.end_date);
        } else {
          date_filter.created_at = { $lte: new Date(query.end_date) };
        }
      }

      // Build date filter for quotes
      const quotes_match_filter: any = {
        deleted_at: null,
      };

      if (query.start_date || query.end_date) {
        quotes_match_filter.created_at = {};
        if (query.start_date) {
          quotes_match_filter.created_at.$gte = new Date(query.start_date);
        }
        if (query.end_date) {
          quotes_match_filter.created_at.$lte = new Date(query.end_date);
        }
      }

      // Use a single aggregation pipeline to count quotes by service category
      // This prevents double counting by using quote_uploads as the source of truth
      // and joining with processed_quotes to get vendor_info.service_category when available
      const quotes_pipeline = [
        {
          $match: quotes_match_filter,
        },
        {
          $lookup: {
            from: "processed_quotes",
            localField: "_id",
            foreignField: "quote_upload_id",
            as: "processed_quotes",
          },
        },
        {
          $addFields: {
            processed_quote: {
              $arrayElemAt: ["$processed_quotes", 0],
            },
          },
        },
        {
          $addFields: {
            service_category: {
              $cond: {
                if: {
                  $and: [
                    {
                      $ne: [
                        "$processed_quote.vendor_info.service_category",
                        null,
                      ],
                    },
                    {
                      $ne: [
                        "$processed_quote.vendor_info.service_category",
                        "",
                      ],
                    },
                  ],
                },
                then: "$processed_quote.vendor_info.service_category",
                else: {
                  $cond: {
                    if: {
                      $and: [
                        { $ne: ["$service_type", null] },
                        { $ne: ["$service_type", ""] },
                      ],
                    },
                    then: "$service_type",
                    else: null,
                  },
                },
              },
            },
          },
        },
        {
          $match: {
            service_category: { $ne: null },
          },
        },
        {
          $group: {
            _id: "$service_category",
            quote_count: { $sum: 1 },
          },
        },
      ];

      const all_quotes_by_category =
        await this.quote_upload_model.aggregate(quotes_pipeline);

      // Get fairness scores for each service category
      const fairness_pipeline = [
        {
          $match: (() => {
            const fairness_match_filter: any = {
              processing_status: "completed",
              "fairness_analysis.fairness_score": { $exists: true, $ne: null },
            };
            // Apply date filter to processed quote's created_at
            if (query.start_date || query.end_date) {
              fairness_match_filter.created_at = {};
              if (query.start_date) {
                fairness_match_filter.created_at.$gte = new Date(
                  query.start_date
                );
              }
              if (query.end_date) {
                fairness_match_filter.created_at.$lte = new Date(
                  query.end_date
                );
              }
            }
            return fairness_match_filter;
          })(),
        },
        {
          $lookup: {
            from: "quote_uploads",
            localField: "quote_upload_id",
            foreignField: "_id",
            as: "quote_upload",
          },
        },
        {
          $unwind: "$quote_upload",
        },
        {
          $match: {
            $or: [
              {
                "quote_upload.service_type": {
                  $exists: true,
                  $nin: [null, ""],
                },
              },
              {
                "vendor_info.service_category": {
                  $exists: true,
                  $nin: [null, ""],
                },
              },
            ],
          },
        },
        {
          $addFields: {
            service_category: {
              $cond: {
                if: {
                  $and: [
                    { $ne: ["$quote_upload.service_type", null] },
                    { $ne: ["$quote_upload.service_type", ""] },
                  ],
                },
                then: "$quote_upload.service_type",
                else: "$vendor_info.service_category",
              },
            },
          },
        },
        {
          $match: {
            service_category: {
              $exists: true,
              $nin: [null, ""],
            },
          },
        },
        {
          $group: {
            _id: "$service_category",
            average_fairness_score: {
              $avg: "$fairness_analysis.fairness_score",
            },
            fairness_count: { $sum: 1 },
          },
        },
      ];

      const fairness_by_category =
        await this.processed_quote_model.aggregate(fairness_pipeline);

      // Create a map for quick lookup of fairness scores
      const fairness_map = new Map();
      fairness_by_category.forEach((item) => {
        fairness_map.set(item._id, {
          average_fairness_score:
            Math.round(item.average_fairness_score * 100) / 100,
          fairness_count: item.fairness_count,
        });
      });

      // Build response data
      const service_categories: ServiceCategoryBreakdownItemDto[] = [];
      let total_quote_volume = 0;
      let total_fairness_score = 0;
      let categories_with_fairness = 0;

      // Process each service category
      for (const category of all_quotes_by_category) {
        const service_type = category._id;
        const quote_volume = category.quote_count;
        const fairness_data = fairness_map.get(service_type);

        const average_fairness_score = fairness_data
          ? fairness_data.average_fairness_score
          : 0;

        service_categories.push({
          service_type,
          quote_volume,
          average_fairness_score,
        });

        total_quote_volume += quote_volume;

        if (fairness_data) {
          total_fairness_score += average_fairness_score * quote_volume;
          categories_with_fairness += quote_volume;
        }
      }

      // Sort by quote volume (descending)
      service_categories.sort((a, b) => b.quote_volume - a.quote_volume);

      // Calculate overall average fairness score
      const overall_average_fairness_score =
        categories_with_fairness > 0
          ? Math.round(
              (total_fairness_score / categories_with_fairness) * 100
            ) / 100
          : 0;

      // Build date filter string for response
      let date_filter_string: string | undefined;
      if (query.start_date && query.end_date) {
        date_filter_string = `${query.start_date.split("T")[0]} to ${query.end_date.split("T")[0]}`;
      } else if (query.start_date) {
        date_filter_string = `From ${query.start_date.split("T")[0]}`;
      } else if (query.end_date) {
        date_filter_string = `Until ${query.end_date.split("T")[0]}`;
      }

      return {
        service_categories,
        total_categories: service_categories.length,
        total_quote_volume,
        overall_average_fairness_score,
        date_filter: date_filter_string,
        timestamp,
        message: "Service category breakdown data fetched successfully",
      };
    } catch (error) {
      console.error("Error fetching service category breakdown:", error);
      throw new Error("Failed to fetch service category breakdown data");
    }
  }

  /**
   * Get category-specific quotes drill-down data for Super Admin
   * Returns detailed quote information and aggregated metrics for a specific service category
   * Uses categoryMap approach for comprehensive service category filtering
   */
  async get_category_drill_down(
    params: CategoryDrillDownParams
  ): Promise<CategoryDrillDownResponseDto> {
    try {
      const timestamp = new Date().toISOString();

      // Create categoryMap for comprehensive service category filtering
      const categoryMap = new Map();

      // Build date filter for quotes
      const date_filter: any = {};
      if (params.start_date) {
        date_filter.created_at = { $gte: new Date(params.start_date) };
      }
      if (params.end_date) {
        if (date_filter.created_at) {
          date_filter.created_at.$lte = new Date(params.end_date);
        } else {
          date_filter.created_at = { $lte: new Date(params.end_date) };
        }
      }

      // Get quotes from quote_uploads table that match the service category
      const quote_uploads_match_filter: any = {
        deleted_at: null,
        service_type: params.service_category_id,
      };

      if (params.start_date || params.end_date) {
        quote_uploads_match_filter.created_at = {};
        if (params.start_date) {
          quote_uploads_match_filter.created_at.$gte = new Date(
            params.start_date
          );
        }
        if (params.end_date) {
          quote_uploads_match_filter.created_at.$lte = new Date(
            params.end_date
          );
        }
      }

      const quote_uploads = await this.quote_upload_model
        .find(quote_uploads_match_filter)
        .select("_id created_at")
        .lean();

      // Get processed quotes with comprehensive category filtering using categoryMap approach
      const processed_quotes_match_filter: any = {
        processing_status: "completed",
        $or: [
          // Match by service_category from vendor_info
          {
            "vendor_info.service_category": params.service_category_id,
          },
          // Also include quotes that might be categorized differently
          {
            "vendor_info.service_category": { $exists: false },
          },
        ],
      };

      if (params.start_date || params.end_date) {
        processed_quotes_match_filter.created_at = {};
        if (params.start_date) {
          processed_quotes_match_filter.created_at.$gte = new Date(
            params.start_date
          );
        }
        if (params.end_date) {
          processed_quotes_match_filter.created_at.$lte = new Date(
            params.end_date
          );
        }
      }

      const processed_quotes_pipeline = [
        {
          $match: processed_quotes_match_filter,
        },
        {
          $lookup: {
            from: "quote_uploads",
            localField: "quote_upload_id",
            foreignField: "_id",
            as: "quote_upload",
          },
        },
        {
          $unwind: "$quote_upload",
        },
        {
          $match: {
            "quote_upload.deleted_at": null,
            // Additional filtering to ensure we get the right category using categoryMap approach
            $or: [
              { "quote_upload.service_type": params.service_category_id },
              { "vendor_info.service_category": params.service_category_id },
            ],
          },
        },
        {
          $project: {
            _id: 1,
            quote_upload_id: 1,
            created_at: 1,
            "fairness_analysis.fairness_score": 1,
            "transparency_analysis.transparency_score": 1,
            "quote_upload.created_at": 1,
            "vendor_info.service_category": 1,
            "quote_upload.service_type": 1,
          },
        },
      ];

      const processed_quotes = await this.processed_quote_model.aggregate(
        processed_quotes_pipeline
      );

      // Use categoryMap to combine and deduplicate quotes from both sources
      const all_quotes_map = new Map();

      // Add quote uploads to categoryMap
      quote_uploads.forEach((quote) => {
        all_quotes_map.set(quote._id.toString(), {
          quote_id: quote._id.toString(),
          date_uploaded: quote.created_at,
          fairness_score: undefined,
          transparency_score: undefined,
        });
      });

      // Add processed quotes to categoryMap (they will have fairness and transparency scores)
      processed_quotes.forEach((processed_quote) => {
        const quote_id = processed_quote.quote_upload_id.toString();
        const existing_quote = all_quotes_map.get(quote_id);

        if (existing_quote) {
          // Update existing quote with scores
          existing_quote.fairness_score =
            processed_quote.fairness_analysis?.fairness_score;
          existing_quote.transparency_score =
            processed_quote.transparency_analysis?.transparency_score;
        } else {
          // Add new quote to categoryMap
          all_quotes_map.set(quote_id, {
            quote_id,
            date_uploaded: processed_quote.created_at,
            fairness_score: processed_quote.fairness_analysis?.fairness_score,
            transparency_score:
              processed_quote.transparency_analysis?.transparency_score,
          });
        }
      });

      // Convert categoryMap to array and sort by date_uploaded (newest first)
      const quote_list: QuoteDetailDto[] = Array.from(
        all_quotes_map.values()
      ).sort(
        (a, b) =>
          new Date(b.date_uploaded).getTime() -
          new Date(a.date_uploaded).getTime()
      );

      // Calculate aggregated metrics using categoryMap data
      const total_quote_count = quote_list.length;
      const quotes_with_fairness = quote_list.filter(
        (q) => q.fairness_score !== undefined
      );
      const quotes_with_transparency = quote_list.filter(
        (q) => q.transparency_score !== undefined
      );

      const average_fairness_score =
        quotes_with_fairness.length > 0
          ? Math.round(
              (quotes_with_fairness.reduce(
                (sum, q) => sum + (q.fairness_score || 0),
                0
              ) /
                quotes_with_fairness.length) *
                100
            ) / 100
          : undefined;

      const average_transparency_score =
        quotes_with_transparency.length > 0
          ? Math.round(
              (quotes_with_transparency.reduce(
                (sum, q) => sum + (q.transparency_score || 0),
                0
              ) /
                quotes_with_transparency.length) *
                100
            ) / 100
          : undefined;

      // Build date filter string for response
      let date_filter_string: string | undefined;
      if (params.start_date && params.end_date) {
        date_filter_string = `${params.start_date.split("T")[0]} to ${params.end_date.split("T")[0]}`;
      } else if (params.start_date) {
        date_filter_string = `From ${params.start_date.split("T")[0]}`;
      } else if (params.end_date) {
        date_filter_string = `Until ${params.end_date.split("T")[0]}`;
      }

      return {
        service_category: params.service_category_id,
        total_quote_count,
        average_fairness_score,
        average_transparency_score,
        quote_list,
        date_filter: date_filter_string,
        timestamp,
        message: "Category drill-down data fetched successfully",
      };
    } catch (error) {
      console.error("Error fetching category drill-down data:", error);
      throw new Error("Failed to fetch category drill-down data");
    }
  }
}
