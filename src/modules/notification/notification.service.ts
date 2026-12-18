import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  Notification,
  NotificationDocument,
  NotificationType,
  NotificationPriority,
} from "../../database/schemas/notification.schema";
import {
  FcmDeviceToken,
  FcmDeviceTokenDocument,
} from "../../database/schemas/fcm-device-token.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import {
  Vendor,
  VendorDocumentType,
} from "../../database/schemas/vendor.schema";
import {
  CreateNotificationDto,
  NotificationQueryDto,
  NotificationResponseDto,
} from "./dto/notification.dto";
import { FcmService } from "../../common/services/fcm.service";
import { RoleEnum } from "../../common/constants/roles.constant";

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectModel(Notification.name)
    private notificationModel: Model<NotificationDocument>,
    @InjectModel(FcmDeviceToken.name)
    private fcmDeviceTokenModel: Model<FcmDeviceTokenDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(Vendor.name)
    private vendorModel: Model<VendorDocumentType>,
    private fcmService: FcmService
  ) {}

  async createNotification(
    dto: CreateNotificationDto
  ): Promise<NotificationDocument> {
    try {
      const notification = new this.notificationModel({
        notification_type: dto.notification_type,
        event_timestamp: new Date(),
        related_entity_id: dto.related_entity_id
          ? new Types.ObjectId(dto.related_entity_id)
          : undefined,
        related_entity_type: dto.related_entity_type,
        message: dto.message,
        priority_level: dto.priority_level,
        link_to_action: dto.link_to_action,
        metadata: dto.metadata,
        recipient_id: dto.recipient_id
          ? new Types.ObjectId(dto.recipient_id)
          : undefined,
        is_read: false,
        is_deleted: false,
      });

      const savedNotification = await notification.save();

      this.logger.log(
        `Notification created: ${dto.notification_type} - ${dto.message}`
      );

      // Send FCM push notification
      if (dto.recipient_id) {
        // Send to specific recipient
        this.sendFcmNotificationToUser(
          savedNotification,
          dto.recipient_id
        ).catch((error) => {
          this.logger.error(
            `Failed to send FCM notification to user: ${error.message}`
          );
        });
      } else {
        // Send to all admin devices (default behavior)
        this.sendFcmNotificationToAdmins(savedNotification).catch((error) => {
          this.logger.error(
            `Failed to send FCM notification: ${error.message}`
          );
        });
      }

      return savedNotification;
    } catch (error) {
      this.logger.error(
        `Failed to create notification: ${dto.notification_type}`,
        error.stack
      );
      throw error;
    }
  }

  async getNotifications(
    query: NotificationQueryDto,
    userId?: string,
    userRole?: RoleEnum
  ): Promise<{
    notifications: NotificationResponseDto[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
  }> {
    const {
      page = 1,
      limit = 20,
      notification_type,
      priority_level,
      is_read,
      start_date,
      end_date,
      search,
      sort_by = "created_at",
      sort_order = "desc",
      recipient_id,
    } = query;

    const filter: any = { is_deleted: false };

    // Auto-filter by user role: vendors and users only see their own notifications
    // Admins see admin notifications (no recipient_id)
    if (userRole === RoleEnum.VENDOR || userRole === RoleEnum.USER) {
      // For vendors and users, filter by their own user ID
      filter.recipient_id = new Types.ObjectId(userId);
    } else if (userRole === RoleEnum.ADMIN || userRole === RoleEnum.SUB_ADMIN) {
      // For admins, if recipient_id is explicitly provided in query, use it
      // Otherwise, show admin notifications (no recipient_id)
      if (recipient_id) {
        filter.recipient_id = new Types.ObjectId(recipient_id);
      } else {
        filter.recipient_id = { $exists: false };
      }
    } else {
      // Fallback: if recipient_id is provided, use it; otherwise show admin notifications
      if (recipient_id) {
        filter.recipient_id = new Types.ObjectId(recipient_id);
      } else {
        filter.recipient_id = { $exists: false };
      }
    }

    if (notification_type) {
      filter.notification_type = notification_type;
    }

    if (priority_level) {
      filter.priority_level = priority_level;
    }

    if (is_read !== undefined) {
      filter.is_read = is_read;
    }

    if (start_date || end_date) {
      filter.event_timestamp = {};
      if (start_date) {
        filter.event_timestamp.$gte = new Date(start_date);
      }
      if (end_date) {
        filter.event_timestamp.$lte = new Date(end_date);
      }
    }

    if (search) {
      filter.message = { $regex: search, $options: "i" };
    }

    const skip = (page - 1) * limit;
    const sortOrder = sort_order === "asc" ? 1 : -1;
    const sortField = sort_by || "created_at";

    try {
      const [notifications, total] = await Promise.all([
        this.notificationModel
          .find(filter)
          .sort({ [sortField]: sortOrder })
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        this.notificationModel.countDocuments(filter).exec(),
      ]);

      const total_pages = Math.ceil(total / limit);

      // Populate user type, user ID, and business ID for each notification using helper method
      const notificationsResponse: NotificationResponseDto[] =
        await Promise.all(
          notifications.map(async (notification) =>
            this.populateNotificationUserInfo(notification)
          )
        );

      return {
        notifications: notificationsResponse,
        total,
        page,
        limit,
        total_pages,
      };
    } catch (error) {
      this.logger.error("Failed to fetch notifications", error.stack);
      throw error;
    }
  }

  async getNotificationById(
    notificationId: string
  ): Promise<NotificationDocument | null> {
    try {
      const notification = await this.notificationModel
        .findById(notificationId)
        .exec();

      return notification;
    } catch (error) {
      this.logger.error(
        `Failed to get notification by ID: ${notificationId}`,
        error.stack
      );
      throw error;
    }
  }

  async getUnreadCount(userId?: string, userRole?: RoleEnum): Promise<number> {
    try {
      const filter: any = { is_read: false, is_deleted: false };

      // Auto-filter by user role: vendors and users only see their own notifications
      // Admins see admin notifications (no recipient_id)
      if (userRole === RoleEnum.VENDOR || userRole === RoleEnum.USER) {
        // For vendors and users, filter by their own user ID
        filter.recipient_id = new Types.ObjectId(userId);
      } else if (
        userRole === RoleEnum.ADMIN ||
        userRole === RoleEnum.SUB_ADMIN
      ) {
        // For admins, show admin notifications (no recipient_id)
        filter.recipient_id = { $exists: false };
      } else {
        // Fallback: show admin notifications
        filter.recipient_id = { $exists: false };
      }

      const count = await this.notificationModel.countDocuments(filter).exec();

      return count;
    } catch (error) {
      this.logger.error("Failed to get unread count", error.stack);
      throw error;
    }
  }

  /**
   * Helper method to populate notification with user type, user ID, and business ID
   */
  private async populateNotificationUserInfo(
    notification: any
  ): Promise<NotificationResponseDto> {
    let user_type: "vendor" | "customer" | "user" | undefined;
    let user_id: string | undefined;
    let business_id: string | undefined;

    if (notification.related_entity_id) {
      try {
        // If related entity is a Vendor
        if (notification.related_entity_type === "Vendor") {
          const vendor = await this.vendorModel
            .findById(notification.related_entity_id)
            .select("user_id")
            .lean()
            .exec();

          if (vendor) {
            user_type = "vendor";
            user_id = vendor.user_id.toString();
            business_id = notification.related_entity_id.toString();
          }
        }
        // If related entity is a User, Subscription, or Quote - check the user's role
        else if (
          notification.related_entity_type === "User" ||
          notification.related_entity_type === "Subscription" ||
          notification.related_entity_type === "Quote"
        ) {
          // For Quote notifications, related_entity_id is the quoteId, not userId
          // So we need to get user_id from metadata
          // For User and Subscription notifications, related_entity_id is the userId
          let user: any = null;
          let userIdToCheck: string | null = null;

          if (notification.related_entity_type === "Quote") {
            // For Quote, get user_id from metadata
            userIdToCheck = notification.metadata?.user_id;
          } else {
            // For User and Subscription, related_entity_id is the userId
            userIdToCheck = notification.related_entity_id.toString();
          }

          // Find user if we have a userId to check
          if (userIdToCheck) {
            user = await this.userModel
              .findById(userIdToCheck)
              .select("role role_id")
              .lean()
              .exec();
          }

          if (user) {
            // Determine user_id - use the found user's _id
            user_id = user._id.toString();

            // Map user role to user_type
            if (user.role === RoleEnum.VENDOR) {
              user_type = "vendor";
              // Get vendor by user_id to get business_id
              // Note: user.role_id is the role constant, not the vendor document ID
              // We need to find vendor by user_id field
              const vendor = await this.vendorModel
                .findOne({ user_id: user._id })
                .select("_id")
                .lean()
                .exec();
              if (vendor) {
                business_id = vendor._id.toString();
              }
            } else if (user.role === RoleEnum.USER) {
              user_type = "customer";
            } else {
              user_type = "user";
            }
          }
        }
      } catch (error) {
        this.logger.warn(
          `Failed to populate user info for notification ${notification._id}: ${error.message}`
        );
      }
    }

    return {
      id: notification._id.toString(),
      notification_type: notification.notification_type,
      event_timestamp: notification.event_timestamp,
      related_entity_id: notification.related_entity_id?.toString(),
      related_entity_type: notification.related_entity_type,
      message: notification.message,
      priority_level: notification.priority_level,
      link_to_action: notification.link_to_action,
      is_read: notification.is_read,
      read_at: notification.read_at,
      metadata: notification.metadata,
      created_at: notification.created_at,
      user_type,
      user_id,
      business_id,
      recipient_id: notification.recipient_id?.toString(),
    };
  }

  async markAsRead(
    notificationId: string,
    adminId?: string
  ): Promise<NotificationResponseDto> {
    try {
      const notification = await this.notificationModel
        .findOne({
          _id: new Types.ObjectId(notificationId),
          is_deleted: false,
        })
        .lean()
        .exec();

      if (!notification) {
        throw new NotFoundException("Notification not found");
      }

      // Update notification
      await this.notificationModel
        .updateOne(
          { _id: new Types.ObjectId(notificationId) },
          {
            is_read: true,
            read_at: new Date(),
            ...(adminId && { read_by: new Types.ObjectId(adminId) }),
          }
        )
        .exec();

      this.logger.log(`Notification marked as read: ${notificationId}`);

      // Return populated notification with user info
      const updatedNotification = {
        ...notification,
        is_read: true,
        read_at: new Date(),
        ...(adminId && { read_by: new Types.ObjectId(adminId) }),
      };

      return await this.populateNotificationUserInfo(updatedNotification);
    } catch (error) {
      this.logger.error(
        `Failed to mark notification as read: ${notificationId}`,
        error.stack
      );
      throw error;
    }
  }

  async markAsUnread(notificationId: string): Promise<NotificationResponseDto> {
    try {
      const notification = await this.notificationModel
        .findOne({
          _id: new Types.ObjectId(notificationId),
          is_deleted: false,
        })
        .lean()
        .exec();

      if (!notification) {
        throw new NotFoundException("Notification not found");
      }

      // Update notification
      await this.notificationModel
        .updateOne(
          { _id: new Types.ObjectId(notificationId) },
          {
            $set: { is_read: false },
            $unset: { read_at: 1, read_by: 1 },
          }
        )
        .exec();

      this.logger.log(`Notification marked as unread: ${notificationId}`);

      // Return populated notification with user info
      const updatedNotification = {
        ...notification,
        is_read: false,
        read_at: undefined,
        read_by: undefined,
      };

      return await this.populateNotificationUserInfo(updatedNotification);
    } catch (error) {
      this.logger.error(
        `Failed to mark notification as unread: ${notificationId}`,
        error.stack
      );
      throw error;
    }
  }

  async markAllAsRead(userId?: string, userRole?: RoleEnum): Promise<number> {
    try {
      const updateData: any = {
        is_read: true,
        read_at: new Date(),
      };

      if (userId) {
        updateData.read_by = new Types.ObjectId(userId);
      }

      const filter: any = { is_read: false, is_deleted: false };

      // Auto-filter by user role: vendors and users only mark their own notifications
      // Admins mark admin notifications (no recipient_id)
      if (userRole === RoleEnum.VENDOR || userRole === RoleEnum.USER) {
        // For vendors and users, filter by their own user ID
        filter.recipient_id = new Types.ObjectId(userId);
      } else if (
        userRole === RoleEnum.ADMIN ||
        userRole === RoleEnum.SUB_ADMIN
      ) {
        // For admins, mark admin notifications (no recipient_id)
        filter.recipient_id = { $exists: false };
      } else {
        // Fallback: mark admin notifications
        filter.recipient_id = { $exists: false };
      }

      const result = await this.notificationModel
        .updateMany(filter, updateData)
        .exec();

      this.logger.log(`Marked ${result.modifiedCount} notifications as read`);

      return result.modifiedCount;
    } catch (error) {
      this.logger.error(
        "Failed to mark all notifications as read",
        error.stack
      );
      throw error;
    }
  }

  async deleteNotification(notificationId: string): Promise<void> {
    try {
      const notification = await this.notificationModel
        .findOne({
          _id: new Types.ObjectId(notificationId),
          is_deleted: false,
        })
        .exec();

      if (!notification) {
        throw new NotFoundException("Notification not found");
      }

      notification.is_deleted = true;
      notification.deleted_at = new Date();
      await notification.save();

      this.logger.log(`Notification deleted: ${notificationId}`);
    } catch (error) {
      this.logger.error(
        `Failed to delete notification: ${notificationId}`,
        error.stack
      );
      throw error;
    }
  }

  // ============ HELPER METHODS FOR AUTOMATIC NOTIFICATION CREATION ============

  /**
   * Helper method to get the appropriate URL based on user role
   */
  private async getUserActionUrl(userId: string): Promise<string> {
    try {
      const user = await this.userModel.findById(userId).select("role").lean();
      if (user && user.role === RoleEnum.VENDOR) {
        return `/vendors/view?id=${userId}`;
      }
      return `/customers/view?id=${userId}`;
    } catch (error) {
      this.logger.error(
        `Failed to get user role for ${userId}: ${error.message}`
      );
      // Default to customer URL if we can't determine
      return `/customers/view?id=${userId}`;
    }
  }

  async notifyNewVendorRegistration(
    vendorId: string,
    vendorName: string,
    vendorEmail: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.NEW_VENDOR_REGISTRATION,
      related_entity_id: vendorId,
      related_entity_type: "Vendor",
      message: `New vendor '${vendorName}' is awaiting approval.`,
      priority_level: NotificationPriority.HIGH,
      link_to_action: `/vendors/view?id=${vendorId}`,
      metadata: {
        vendor_name: vendorName,
        user_email: vendorEmail,
      },
    });
  }

  async notifyFailedPayment(
    userId: string,
    userName: string,
    userEmail: string,
    amount: number,
    currency: string,
    paymentIntentId?: string,
    errorMessage?: string
  ): Promise<void> {
    const linkToAction = await this.getUserActionUrl(userId);
    await this.createNotification({
      notification_type: NotificationType.FAILED_PAYMENT,
      related_entity_id: userId,
      related_entity_type: "User",
      message: `Payment of ${amount / 100} ${currency.toUpperCase()} failed for user '${userName}'.`,
      priority_level: NotificationPriority.CRITICAL,
      link_to_action: linkToAction,
      metadata: {
        user_name: userName,
        user_email: userEmail,
        amount: amount,
        currency: currency,
        payment_intent_id: paymentIntentId,
        error_message: errorMessage,
      },
    });
  }

  async notifySubscriptionUpgrade(
    userId: string,
    userName: string,
    userEmail: string,
    oldPlan: string,
    newPlan: string,
    subscriptionId: string
  ): Promise<void> {
    const linkToAction = await this.getUserActionUrl(userId);
    await this.createNotification({
      notification_type: NotificationType.SUBSCRIPTION_UPGRADE,
      related_entity_id: userId,
      related_entity_type: "Subscription",
      message: `User '${userName}' upgraded from ${oldPlan} to ${newPlan}.`,
      priority_level: NotificationPriority.LOW,
      link_to_action: linkToAction,
      metadata: {
        user_name: userName,
        user_email: userEmail,
        old_plan: oldPlan,
        new_plan: newPlan,
        subscription_id: subscriptionId,
      },
    });
  }

  async notifySubscriptionDowngrade(
    userId: string,
    userName: string,
    userEmail: string,
    oldPlan: string,
    newPlan: string,
    subscriptionId: string
  ): Promise<void> {
    const linkToAction = await this.getUserActionUrl(userId);
    await this.createNotification({
      notification_type: NotificationType.SUBSCRIPTION_DOWNGRADE,
      related_entity_id: userId,
      related_entity_type: "Subscription",
      message: `User '${userName}' downgraded from ${oldPlan} to ${newPlan}.`,
      priority_level: NotificationPriority.MEDIUM,
      link_to_action: linkToAction,
      metadata: {
        user_name: userName,
        user_email: userEmail,
        old_plan: oldPlan,
        new_plan: newPlan,
        subscription_id: subscriptionId,
      },
    });
  }

  async notifySubscriptionCancellation(
    userId: string,
    userName: string,
    userEmail: string,
    planName: string,
    subscriptionId: string,
    reason?: string
  ): Promise<void> {
    const linkToAction = await this.getUserActionUrl(userId);
    await this.createNotification({
      notification_type: NotificationType.SUBSCRIPTION_CANCELLED,
      related_entity_id: userId,
      related_entity_type: "Subscription",
      message: `User '${userName}' cancelled their ${planName} subscription.${reason ? ` Reason: ${reason}` : ""}`,
      priority_level: NotificationPriority.MEDIUM,
      link_to_action: linkToAction,
      metadata: {
        user_name: userName,
        user_email: userEmail,
        plan_name: planName,
        subscription_id: subscriptionId,
        reason: reason,
      },
    });
  }

  async notifyHighVolumeQuoteUpload(
    userId: string,
    userName: string,
    userEmail: string,
    uploadCount: number,
    timePeriod: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.HIGH_VOLUME_QUOTE_UPLOAD,
      related_entity_id: userId,
      related_entity_type: "User",
      message: `User '${userName}' uploaded ${uploadCount} quotes in ${timePeriod}. Possible misuse detected.`,
      priority_level: NotificationPriority.HIGH,
      link_to_action: `/admin/users/${userId}/quotes`,
      metadata: {
        user_name: userName,
        user_email: userEmail,
        upload_count: uploadCount,
        time_period: timePeriod,
      },
    });
  }

  async notifyAIAnalysisFailure(
    quoteId: string,
    userId: string,
    userName: string,
    errorMessage: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.AI_ANALYSIS_FAILURE,
      related_entity_id: quoteId,
      related_entity_type: "Quote",
      message: `AI analysis failed for quote uploaded by '${userName}'. Manual review required.`,
      priority_level: NotificationPriority.CRITICAL,
      link_to_action: `/admin/quotes/${quoteId}`,
      metadata: {
        quote_id: quoteId,
        user_id: userId,
        user_name: userName,
        error_message: errorMessage,
      },
    });
  }

  async notifyNewCustomerRegistration(
    customerId: string,
    customerName: string,
    customerEmail: string,
    ipAddress?: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.NEW_CUSTOMER_REGISTRATION,
      related_entity_id: customerId,
      related_entity_type: "User",
      message: `New customer '${customerName}' has registered.`,
      priority_level: NotificationPriority.MEDIUM,
      link_to_action: `/customers/view?id=${customerId}`,
      metadata: {
        user_name: customerName,
        user_email: customerEmail,
        ip_address: ipAddress,
      },
    });
  }

  // ============ VENDOR USER NOTIFICATION METHODS ============

  async notifyVendorApproval(
    vendorId: string,
    userId: string,
    vendorName: string,
    userName: string,
    userEmail: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.VENDOR_APPROVED,
      related_entity_id: vendorId,
      related_entity_type: "Vendor",
      recipient_id: userId,
      message: `Congratulations! Your vendor application for '${vendorName}' has been approved. You can now start bidding on leads and uploading quotes.`,
      priority_level: NotificationPriority.HIGH,
      link_to_action: `/vendor/dashboard`,
      metadata: {
        vendor_name: vendorName,
        user_name: userName,
        user_email: userEmail,
        action_timestamp: new Date().toISOString(),
        status: "VERIFIED",
      },
    });
  }

  async notifyVendorRejection(
    vendorId: string,
    userId: string,
    vendorName: string,
    userName: string,
    userEmail: string,
    rejectionReason: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.VENDOR_REJECTED,
      related_entity_id: vendorId,
      related_entity_type: "Vendor",
      recipient_id: userId,
      message: `Your vendor application for '${vendorName}' has been rejected. Reason: ${rejectionReason}. Please review the requirements and resubmit your application.`,
      priority_level: NotificationPriority.HIGH,
      link_to_action: `/vendor/resubmit`,
      metadata: {
        vendor_name: vendorName,
        user_name: userName,
        user_email: userEmail,
        rejection_reason: rejectionReason,
        action_timestamp: new Date().toISOString(),
        status: "REJECTED",
      },
    });
  }

  async notifyVendorInfoRequest(
    vendorId: string,
    userId: string,
    vendorName: string,
    userName: string,
    userEmail: string,
    infoRequestNote: string
  ): Promise<void> {
    await this.createNotification({
      notification_type: NotificationType.VENDOR_INFO_REQUESTED,
      related_entity_id: vendorId,
      related_entity_type: "Vendor",
      recipient_id: userId,
      message: `Additional information is required for your vendor application '${vendorName}'. Please review the following requirements: ${infoRequestNote}`,
      priority_level: NotificationPriority.HIGH,
      link_to_action: `/vendor/update-profile`,
      metadata: {
        vendor_name: vendorName,
        user_name: userName,
        user_email: userEmail,
        info_request_note: infoRequestNote,
        action_timestamp: new Date().toISOString(),
        status: "PENDING",
      },
    });
  }

  // ============ FCM PUSH NOTIFICATION METHODS ============

  private async sendFcmNotificationToAdmins(
    notification: NotificationDocument
  ): Promise<void> {
    try {
      // Step 1: Get all ADMIN user IDs (ADMIN role only, not sub-admins)
      const adminUsers = await this.userModel
        .find({
          role: RoleEnum.ADMIN,
        })
        .select("_id")
        .lean()
        .exec();

      if (adminUsers.length === 0) {
        this.logger.log("No ADMIN users found");
        return;
      }

      const adminUserIds = adminUsers.map((user) => user._id);

      // Step 2: Get all active device tokens for these ADMIN users
      const deviceTokens = await this.fcmDeviceTokenModel
        .find({
          user_id: { $in: adminUserIds },
          is_active: true,
        })
        .select("device_token user_id")
        .lean()
        .exec();

      if (deviceTokens.length === 0) {
        this.logger.log(
          "No active device tokens found for ADMIN users. ADMINs need to register their devices via /api/notifications/fcm/register"
        );
        return;
      }

      const tokens = deviceTokens.map((dt) => dt.device_token);

      this.logger.log(
        `📱 Sending FCM notification to ${tokens.length} ADMIN device(s)`
      );

      // Prepare FCM payload
      const fcmPayload = {
        title: this.getFcmTitle(notification.notification_type),
        body: notification.message,
        data: {
          notification_id: notification._id.toString(),
          notification_type: notification.notification_type,
          priority_level: notification.priority_level,
          ...(notification.link_to_action && {
            click_action: notification.link_to_action,
          }),
        },
        clickAction: notification.link_to_action,
      };

      // Send to all devices
      const result = await this.fcmService.sendToMultipleDevices(
        tokens,
        fcmPayload
      );

      this.logger.log(
        `📱 FCM push sent: ${result.successCount} success, ${result.failureCount} failures`
      );

      // Mark invalid tokens as inactive
      if (result.invalidTokens.length > 0) {
        await this.fcmDeviceTokenModel
          .updateMany(
            { device_token: { $in: result.invalidTokens } },
            { is_active: false }
          )
          .exec();

        this.logger.log(
          `🚫 Marked ${result.invalidTokens.length} invalid tokens as inactive`
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to send FCM notification to admins: ${error.message}`
      );
      // Don't throw - FCM failure shouldn't break notification creation
    }
  }

  private async sendFcmNotificationToUser(
    notification: NotificationDocument,
    userId: string
  ): Promise<void> {
    try {
      // Get all active device tokens for the specific user
      const deviceTokens = await this.fcmDeviceTokenModel
        .find({
          user_id: new Types.ObjectId(userId),
          is_active: true,
        })
        .select("device_token user_id")
        .lean()
        .exec();

      if (deviceTokens.length === 0) {
        this.logger.log(
          `No active device tokens found for user ${userId}. User needs to register their device via /api/notifications/fcm/register`
        );
        return;
      }

      const tokens = deviceTokens.map((dt) => dt.device_token);

      this.logger.log(
        `📱 Sending FCM notification to user ${userId} on ${tokens.length} device(s)`
      );

      // Prepare FCM payload
      const fcmPayload = {
        title: this.getFcmTitle(notification.notification_type),
        body: notification.message,
        data: {
          notification_id: notification._id.toString(),
          notification_type: notification.notification_type,
          priority_level: notification.priority_level,
          ...(notification.link_to_action && {
            click_action: notification.link_to_action,
          }),
        },
        clickAction: notification.link_to_action,
      };

      // Send to all devices
      const result = await this.fcmService.sendToMultipleDevices(
        tokens,
        fcmPayload
      );

      this.logger.log(
        `📱 FCM push sent to user: ${result.successCount} success, ${result.failureCount} failures`
      );

      // Mark invalid tokens as inactive
      if (result.invalidTokens.length > 0) {
        await this.fcmDeviceTokenModel
          .updateMany(
            { device_token: { $in: result.invalidTokens } },
            { is_active: false }
          )
          .exec();

        this.logger.log(
          `🚫 Marked ${result.invalidTokens.length} invalid tokens as inactive`
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to send FCM notification to user ${userId}: ${error.message}`
      );
      // Don't throw - FCM failure shouldn't break notification creation
    }
  }

  private getFcmTitle(notificationType: NotificationType): string {
    const titles: Record<NotificationType, string> = {
      [NotificationType.NEW_VENDOR_REGISTRATION]: "🆕 New Vendor Registration",
      [NotificationType.NEW_CUSTOMER_REGISTRATION]:
        "🆕 New Customer Registration",
      [NotificationType.FAILED_PAYMENT]: "💳 Payment Failed",
      [NotificationType.SUBSCRIPTION_UPGRADE]: "⬆️ Subscription Upgraded",
      [NotificationType.SUBSCRIPTION_DOWNGRADE]: "⬇️ Subscription Downgraded",
      [NotificationType.SUBSCRIPTION_CANCELLED]: "❌ Subscription Cancelled",
      [NotificationType.HIGH_VOLUME_QUOTE_UPLOAD]:
        "📊 High Volume Upload Detected",
      [NotificationType.AI_ANALYSIS_FAILURE]: "🤖 AI Analysis Failed",
      [NotificationType.VENDOR_APPROVED]: "✅ Vendor Application Approved",
      [NotificationType.VENDOR_REJECTED]: "❌ Vendor Application Rejected",
      [NotificationType.VENDOR_INFO_REQUESTED]:
        "📋 Additional Information Requested",
      [NotificationType.NEW_LEAD]: "🎯 New Lead Available",
      [NotificationType.NEW_BID]: "💰 New Bid Received",
      [NotificationType.BID_APPROVED]: "✅ Bid Approved",
    };

    return titles[notificationType] || "📢 New Notification";
  }

  async registerDeviceToken(
    userId: string,
    deviceToken: string,
    deviceType?: string,
    deviceName?: string
  ): Promise<void> {
    try {
      const existingToken = await this.fcmDeviceTokenModel
        .findOne({ device_token: deviceToken })
        .exec();

      if (existingToken) {
        existingToken.user_id = new Types.ObjectId(userId);
        existingToken.is_active = true;
        existingToken.last_used_at = new Date();
        if (deviceType) existingToken.device_type = deviceType;
        if (deviceName) existingToken.device_name = deviceName;
        await existingToken.save();

        this.logger.log(`Updated existing FCM token for user: ${userId}`);
      } else {
        const newToken = new this.fcmDeviceTokenModel({
          user_id: new Types.ObjectId(userId),
          device_token: deviceToken,
          device_type: deviceType,
          device_name: deviceName,
          is_active: true,
          last_used_at: new Date(),
        });

        await newToken.save();
        this.logger.log(`Registered new FCM token for user: ${userId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to register device token: ${error.message}`);
      throw new BadRequestException("Failed to register device token");
    }
  }

  async unregisterDeviceToken(
    userId: string,
    deviceToken: string
  ): Promise<void> {
    try {
      const token = await this.fcmDeviceTokenModel
        .findOne({
          user_id: new Types.ObjectId(userId),
          device_token: deviceToken,
        })
        .exec();

      if (!token) {
        throw new NotFoundException("Device token not found");
      }

      token.is_active = false;
      await token.save();

      this.logger.log(`Unregistered FCM token for user: ${userId}`);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(`Failed to unregister device token: ${error.message}`);
      throw new BadRequestException("Failed to unregister device token");
    }
  }

  async getUserDeviceTokens(userId: string): Promise<any[]> {
    try {
      const tokens = await this.fcmDeviceTokenModel
        .find({
          user_id: new Types.ObjectId(userId),
        })
        .sort({ created_at: -1 })
        .lean()
        .exec();

      return tokens.map((token) => ({
        id: token._id.toString(),
        device_token_preview: `...${token.device_token.slice(-10)}`,
        device_type: token.device_type,
        device_name: token.device_name,
        is_active: token.is_active,
        last_used_at: token.last_used_at,
        created_at: token.created_at,
      }));
    } catch (error) {
      this.logger.error(`Failed to get user device tokens: ${error.message}`);
      throw new BadRequestException("Failed to retrieve device tokens");
    }
  }
}
