import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  SubscriptionHistory,
  SubscriptionHistoryDocument,
  SubscriptionEventType,
} from "../../../database/schemas/subscription-history.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../../../database/schemas/subscription.schema";
import { User, UserDocument } from "../../../database/schemas/user.schema";
import {
  SubscriptionHistoryListDto,
  SubscriptionHistoryListResponseDto,
  SubscriptionHistoryResponseDto,
  CustomerSubscriptionHistoryDto,
  AdminSubscriptionManagementDto,
  AdminSubscriptionManagementResponseDto,
  SubscriptionStatsDto,
} from "../dto/subscription-history.dto";

@Injectable()
export class SubscriptionHistoryService {
  constructor(
    @InjectModel(SubscriptionHistory.name)
    private subscriptionHistoryModel: Model<SubscriptionHistoryDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>
  ) {}

  /**
   * Log a subscription history event
   */
  async logSubscriptionEvent(data: {
    user_id: string;
    subscription_id: string;
    event_type: SubscriptionEventType;
    description: string;
    previous_data?: Record<string, any>;
    new_data?: Record<string, any>;
    reason?: string;
    admin_notes?: string;
    performed_by?: string;
    ip_address?: string;
    user_agent?: string;
    metadata?: Record<string, any>;
  }): Promise<SubscriptionHistoryDocument> {
    try {
      const historyRecord = new this.subscriptionHistoryModel({
        user_id: new Types.ObjectId(data.user_id),
        subscription_id: data.subscription_id,
        event_type: data.event_type,
        description: data.description,
        previous_data: data.previous_data,
        new_data: data.new_data,
        reason: data.reason,
        admin_notes: data.admin_notes,
        performed_by: data.performed_by
          ? new Types.ObjectId(data.performed_by)
          : undefined,
        ip_address: data.ip_address,
        user_agent: data.user_agent,
        metadata: data.metadata,
        event_timestamp: new Date(),
      });

      return await historyRecord.save();
    } catch (error) {
      console.error("Failed to log subscription history event:", error);
      throw new BadRequestException("Failed to log subscription history event");
    }
  }

  /**
   * Get subscription history with pagination and filtering
   */
  async getSubscriptionHistory(
    filters: SubscriptionHistoryListDto
  ): Promise<SubscriptionHistoryListResponseDto> {
    const {
      page = 1,
      limit = 10,
      search,
      event_type,
      user_id,
      subscription_id,
      performed_by,
      start_date,
      end_date,
      sort_by = "event_timestamp",
      sort_order = "desc",
    } = filters;

    // Build query
    const query: any = {};

    if (search) {
      query.$or = [
        { description: { $regex: search, $options: "i" } },
        { reason: { $regex: search, $options: "i" } },
        { admin_notes: { $regex: search, $options: "i" } },
      ];
    }

    if (event_type) {
      query.event_type = event_type;
    }

    if (user_id) {
      query.user_id = new Types.ObjectId(user_id);
    }

    if (subscription_id) {
      query.subscription_id = subscription_id;
    }

    if (performed_by) {
      query.performed_by = new Types.ObjectId(performed_by);
    }

    if (start_date || end_date) {
      query.event_timestamp = {};
      if (start_date) {
        query.event_timestamp.$gte = new Date(start_date);
      }
      if (end_date) {
        query.event_timestamp.$lte = new Date(end_date);
      }
    }

    // Calculate pagination
    const skip = (page - 1) * limit;

    // Build sort object
    const sort: any = {};
    sort[sort_by] = sort_order === "desc" ? -1 : 1;

    try {
      const [data, total] = await Promise.all([
        this.subscriptionHistoryModel
          .find(query)
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .populate("user_id", "first_name last_name email")
          .populate("performed_by", "first_name last_name email")
          .exec(),
        this.subscriptionHistoryModel.countDocuments(query),
      ]);

      const total_pages = Math.ceil(total / limit);

      return {
        data: data.map((record) => this.mapToResponseDto(record)),
        total,
        page,
        limit,
        total_pages,
        has_next: page < total_pages,
        has_previous: page > 1,
      };
    } catch (error) {
      console.error("Failed to get subscription history:", error);
      throw new BadRequestException("Failed to retrieve subscription history");
    }
  }

  /**
   * Get subscription history for a specific customer
   */
  async getCustomerSubscriptionHistory(
    customerId: string,
    filters: CustomerSubscriptionHistoryDto
  ): Promise<SubscriptionHistoryListResponseDto> {
    // Verify customer exists
    const customer = await this.userModel.findById(customerId);
    if (!customer) {
      throw new NotFoundException("Customer not found");
    }

    const historyFilters: SubscriptionHistoryListDto = {
      ...filters,
      user_id: customerId,
    };

    return this.getSubscriptionHistory(historyFilters);
  }

  /**
   * Get subscription history for a specific subscription
   */
  async getSubscriptionHistoryById(
    subscriptionId: string,
    filters: Omit<SubscriptionHistoryListDto, "subscription_id">
  ): Promise<SubscriptionHistoryListResponseDto> {
    // Verify subscription exists
    const subscription = await this.subscriptionModel.findOne({
      sub_id: subscriptionId,
    });
    if (!subscription) {
      throw new NotFoundException("Subscription not found");
    }

    const historyFilters: SubscriptionHistoryListDto = {
      ...filters,
      subscription_id: subscriptionId,
    };

    return this.getSubscriptionHistory(historyFilters);
  }

  /**
   * Admin subscription management actions
   */
  async manageSubscription(
    subscriptionId: string,
    managementData: AdminSubscriptionManagementDto,
    adminId: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<AdminSubscriptionManagementResponseDto> {
    const subscription = await this.subscriptionModel.findOne({
      sub_id: subscriptionId,
    });
    if (!subscription) {
      throw new NotFoundException("Subscription not found");
    }

    const user = await this.userModel.findById(subscription.user_id);
    if (!user) {
      throw new NotFoundException("User not found");
    }

    const previousData = {
      status: subscription.status,
      type: subscription.type,
      price: subscription.price,
      currency: subscription.currency,
      current_period_start: subscription.current_period_start,
      current_period_end: subscription.current_period_end,
      cancel_at_period_end: subscription.cancel_at_period_end,
    };

    let newData: any = {};
    let eventType: SubscriptionEventType;
    let description: string;

    try {
      switch (managementData.action) {
        case "cancel":
          subscription.cancel_at_period_end = true;
          subscription.status = "cancelled";
          eventType = SubscriptionEventType.CANCELLED;
          description = `Subscription cancelled by admin. Reason: ${managementData.reason || "No reason provided"}`;
          newData = {
            status: "cancelled",
            cancel_at_period_end: true,
          };
          break;

        case "pause":
          subscription.status = "paused";
          eventType = SubscriptionEventType.PAUSED;
          description = `Subscription paused by admin. Reason: ${managementData.reason || "No reason provided"}`;
          newData = { status: "paused" };
          break;

        case "resume":
          subscription.status = "active";
          eventType = SubscriptionEventType.RESUMED;
          description = `Subscription resumed by admin. Reason: ${managementData.reason || "No reason provided"}`;
          newData = { status: "active" };
          break;

        case "upgrade":
        case "downgrade":
          if (!managementData.new_plan_id) {
            throw new BadRequestException(
              "New plan ID is required for upgrade/downgrade"
            );
          }
          // This would require integration with plan management
          eventType =
            managementData.action === "upgrade"
              ? SubscriptionEventType.UPGRADED
              : SubscriptionEventType.DOWNGRADED;
          description = `Subscription ${managementData.action}ed by admin to plan ${managementData.new_plan_id}`;
          newData = { plan_id: managementData.new_plan_id };
          break;

        case "extend":
          if (!managementData.extension_days) {
            throw new BadRequestException("Extension days are required");
          }
          const currentEndDate = new Date(subscription.current_period_end);
          const newEndDate = new Date(
            currentEndDate.getTime() +
              managementData.extension_days * 24 * 60 * 60 * 1000
          );
          subscription.current_period_end = newEndDate.toISOString();
          eventType = SubscriptionEventType.PERIOD_CHANGED;
          description = `Subscription extended by ${managementData.extension_days} days by admin`;
          newData = {
            current_period_end: newEndDate.toISOString(),
          };
          break;

        case "refund":
          eventType = SubscriptionEventType.REFUNDED;
          description = `Refund processed by admin. Amount: ${managementData.refund_amount || "Full refund"}`;
          newData = {
            refund_amount: managementData.refund_amount,
            refund_processed: true,
          };
          break;

        default:
          throw new BadRequestException("Invalid management action");
      }

      // Save subscription changes
      await subscription.save();

      // Log the history event
      const historyRecord = await this.logSubscriptionEvent({
        user_id: subscription.user_id.toString(),
        subscription_id: subscription.sub_id,
        event_type: eventType,
        description,
        previous_data: previousData,
        new_data: newData,
        reason: managementData.reason,
        admin_notes: managementData.admin_notes,
        performed_by: adminId,
        ip_address: ipAddress,
        user_agent: userAgent,
        metadata: {
          action: managementData.action,
          admin_id: adminId,
          timestamp: new Date().toISOString(),
        },
      });

      return {
        success: true,
        message: `Subscription ${managementData.action} completed successfully`,
        subscription: {
          id: subscription._id.toString(),
          sub_id: subscription.sub_id,
          status: subscription.status,
          type: subscription.type,
          price: subscription.price,
          currency: subscription.currency,
          current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end,
          cancel_at_period_end: subscription.cancel_at_period_end,
        },
        history_record: this.mapToResponseDto(historyRecord),
      };
    } catch (error) {
      console.error("Failed to manage subscription:", error);
      throw new BadRequestException(
        `Failed to ${managementData.action} subscription: ${error.message}`
      );
    }
  }

  /**
   * Get subscription statistics for admin dashboard
   */
  async getSubscriptionStats(
    period: string = "30d"
  ): Promise<SubscriptionStatsDto> {
    try {
      const now = new Date();
      let startDate: Date;

      switch (period) {
        case "7d":
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case "30d":
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          break;
        case "90d":
          startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
          break;
        case "1y":
          startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
          break;
        default:
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      }

      const [
        totalActive,
        totalCancelled,
        totalExpired,
        revenueData,
        churnData,
        renewalData,
      ] = await Promise.all([
        this.subscriptionModel.countDocuments({ status: "active" }),
        this.subscriptionModel.countDocuments({ status: "cancelled" }),
        this.subscriptionModel.countDocuments({ status: "expired" }),
        this.subscriptionModel.aggregate([
          { $match: { status: "active" } },
          { $group: { _id: null, total: { $sum: "$price" } } },
        ]),
        this.subscriptionHistoryModel.countDocuments({
          event_type: SubscriptionEventType.CANCELLED,
          event_timestamp: { $gte: startDate },
        }),
        this.subscriptionHistoryModel.countDocuments({
          event_type: SubscriptionEventType.RENEWED,
          event_timestamp: { $gte: startDate },
        }),
      ]);

      const totalRevenue = revenueData.length > 0 ? revenueData[0].total : 0;
      const totalSubscriptions = totalActive + totalCancelled + totalExpired;
      const churnRate =
        totalSubscriptions > 0 ? (churnData / totalSubscriptions) * 100 : 0;
      const renewalRate =
        totalSubscriptions > 0 ? (renewalData / totalSubscriptions) * 100 : 0;

      return {
        total_active: totalActive,
        total_cancelled: totalCancelled,
        total_expired: totalExpired,
        total_revenue: totalRevenue,
        monthly_recurring_revenue: totalRevenue,
        average_subscription_value:
          totalActive > 0 ? totalRevenue / totalActive : 0,
        churn_rate: Math.round(churnRate * 100) / 100,
        renewal_rate: Math.round(renewalRate * 100) / 100,
        period,
        generated_at: new Date(),
      };
    } catch (error) {
      console.error("Failed to get subscription stats:", error);
      throw new BadRequestException(
        "Failed to retrieve subscription statistics"
      );
    }
  }

  /**
   * Export subscription history to CSV format without pagination
   */
  async exportSubscriptionHistoryToCsv(
    filters: Omit<SubscriptionHistoryListDto, "page" | "limit">
  ): Promise<string> {
    const {
      search,
      event_type,
      user_id,
      subscription_id,
      performed_by,
      start_date,
      end_date,
      sort_by = "event_timestamp",
      sort_order = "desc",
    } = filters;

    // Build query (same as getSubscriptionHistory but without pagination)
    const query: any = {};

    if (search) {
      query.$or = [
        { description: { $regex: search, $options: "i" } },
        { reason: { $regex: search, $options: "i" } },
        { admin_notes: { $regex: search, $options: "i" } },
      ];
    }

    if (event_type) {
      query.event_type = event_type;
    }

    if (user_id) {
      query.user_id = new Types.ObjectId(user_id);
    }

    if (subscription_id) {
      query.subscription_id = subscription_id;
    }

    if (performed_by) {
      query.performed_by = new Types.ObjectId(performed_by);
    }

    if (start_date || end_date) {
      query.event_timestamp = {};
      if (start_date) {
        query.event_timestamp.$gte = new Date(start_date);
      }
      if (end_date) {
        query.event_timestamp.$lte = new Date(end_date);
      }
    }

    // Build sort object
    const sort: any = {};
    sort[sort_by] = sort_order === "desc" ? -1 : 1;

    try {
      // Get all records without pagination
      const data = await this.subscriptionHistoryModel
        .find(query)
        .sort(sort)
        .populate("user_id", "first_name last_name email")
        .populate("performed_by", "first_name last_name email")
        .exec();

      // Convert to CSV format
      const csvHeaders = [
        "ID",
        "User ID",
        "User Name",
        "User Email",
        "Subscription ID",
        "Event Type",
        "Description",
        "Reason",
        "Admin Notes",
        "Performed By",
        "IP Address",
        "Event Timestamp",
        "Created At",
      ];

      const csvRows = data.map((record) => {
        const user = record.user_id as any;
        const performer = record.performed_by as any;

        return [
          record._id.toString(),
          record.user_id.toString(),
          user ? `${user.first_name || ""} ${user.last_name || ""}`.trim() : "",
          user ? user.email || "" : "",
          record.subscription_id,
          record.event_type,
          `"${(record.description || "").replace(/"/g, '""')}"`,
          `"${(record.reason || "").replace(/"/g, '""')}"`,
          `"${(record.admin_notes || "").replace(/"/g, '""')}"`,
          performer
            ? `${performer.first_name || ""} ${performer.last_name || ""}`.trim()
            : "",
          record.ip_address || "",
          record.event_timestamp.toISOString(),
          record.created_at.toISOString(),
        ];
      });

      // Combine headers and rows
      const csvContent = [csvHeaders, ...csvRows]
        .map((row) => row.join(","))
        .join("\n");

      return csvContent;
    } catch (error) {
      console.error("Failed to export subscription history:", error);
      throw new BadRequestException("Failed to export subscription history");
    }
  }

  /**
   * Map database record to response DTO
   */
  private mapToResponseDto(
    record: SubscriptionHistoryDocument
  ): SubscriptionHistoryResponseDto {
    return {
      id: record._id.toString(),
      user_id: record.user_id.toString(),
      subscription_id: record.subscription_id,
      event_type: record.event_type,
      description: record.description,
      previous_data: record.previous_data,
      new_data: record.new_data,
      reason: record.reason,
      admin_notes: record.admin_notes,
      performed_by: record.performed_by?.toString(),
      ip_address: record.ip_address,
      user_agent: record.user_agent,
      metadata: record.metadata,
      event_timestamp: record.event_timestamp,
      created_at: record.created_at,
      updated_at: record.updated_at,
    };
  }
}
