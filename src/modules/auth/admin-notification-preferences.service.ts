import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../database/schemas/user.schema";
import {
  AdminNotificationPreferences,
  AdminNotificationPreferencesDocument,
} from "../../database/schemas/admin-notification-preferences.schema";
import {
  UpdateAdminNotificationPreferencesDto,
  AdminNotificationPreferencesResponseDto,
} from "./dto/admin-notification-preferences.dto";

@Injectable()
export class AdminNotificationPreferencesService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(AdminNotificationPreferences.name)
    private readonly adminNotificationPreferencesModel: Model<AdminNotificationPreferencesDocument>
  ) {}

  /**
   * Get admin notification preferences
   * @param adminId Admin user ID
   * @returns Admin notification preferences
   */
  async getAdminNotificationPreferences(adminId: string): Promise<any> {
    // First check if admin exists
    const admin = await this.userModel
      .findById(new Types.ObjectId(adminId))
      .exec();
    if (!admin) {
      throw new NotFoundException("Admin user not found");
    }

    // Get or create notification preferences
    let preferences = await this.adminNotificationPreferencesModel
      .findOne({ admin_id: new Types.ObjectId(adminId) })
      .exec();

    if (!preferences) {
      // Create default preferences
      preferences = new this.adminNotificationPreferencesModel({
        admin_id: new Types.ObjectId(adminId),
        notification_preferences: {
          send_email_enabled: false,
          customer_registration: false,
          vendor_registration: false,
          successful_payment: false,
          payment_failure: false,
          high_volume_quote_upload: false,
          ai_analysis_failure: false,
        },
      });
      await preferences.save();
    }

    return {
      message: "Admin notification preferences retrieved successfully",
      admin_id: adminId,
      notification_preferences: preferences.notification_preferences,
    };
  }

  /**
   * Update admin notification preferences
   * @param updateDto Update notification preferences DTO
   * @returns Updated notification preferences
   */
  async updateAdminNotificationPreferences(
    updateDto: UpdateAdminNotificationPreferencesDto
  ): Promise<AdminNotificationPreferencesResponseDto> {
    const { admin_id, notification_preferences } = updateDto;

    // Check if admin exists
    const admin = await this.userModel
      .findById(new Types.ObjectId(admin_id))
      .exec();
    if (!admin) {
      throw new NotFoundException("Admin user not found");
    }

    // Validate notification preferences structure
    this.validateNotificationPreferences(notification_preferences);

    // Update or create notification preferences
    const updatedPreferences = await this.adminNotificationPreferencesModel
      .findOneAndUpdate(
        { admin_id: new Types.ObjectId(admin_id) },
        {
          notification_preferences: {
            send_email_enabled: notification_preferences.send_email_enabled,
            customer_registration:
              notification_preferences.customer_registration,
            vendor_registration: notification_preferences.vendor_registration,
            successful_payment: notification_preferences.successful_payment,
            payment_failure: notification_preferences.payment_failure,
            high_volume_quote_upload:
              notification_preferences.high_volume_quote_upload,
            ai_analysis_failure: notification_preferences.ai_analysis_failure,
          },
        },
        { upsert: true, new: true }
      )
      .exec();

    return {
      message: "Admin notification preferences updated successfully",
      admin_id: admin_id,
      notification_preferences: updatedPreferences.notification_preferences,
    };
  }

  /**
   * Get admin notification preferences for email sending
   * @param adminId Admin user ID
   * @returns Notification preferences object
   */
  async getAdminNotificationPreferencesForEmail(adminId: string): Promise<{
    send_email_enabled: boolean;
    customer_registration: boolean;
    vendor_registration: boolean;
    successful_payment: boolean;
    payment_failure: boolean;
    high_volume_quote_upload: boolean;
    ai_analysis_failure: boolean;
  }> {
    const preferences = await this.adminNotificationPreferencesModel
      .findOne({ admin_id: new Types.ObjectId(adminId) })
      .exec();

    if (!preferences) {
      // Return default preferences if none exist
      return {
        send_email_enabled: false,
        customer_registration: false,
        vendor_registration: false,
        successful_payment: false,
        payment_failure: false,
        high_volume_quote_upload: false,
        ai_analysis_failure: false,
      };
    }

    return preferences.notification_preferences;
  }

  /**
   * Validate notification preferences structure
   * @param preferences Notification preferences object
   */
  private validateNotificationPreferences(preferences: any): void {
    if (!preferences || typeof preferences !== "object") {
      throw new BadRequestException(
        "Invalid notification preferences structure"
      );
    }

    const requiredFields = [
      "send_email_enabled",
      "customer_registration",
      "vendor_registration",
      "successful_payment",
      "payment_failure",
      "high_volume_quote_upload",
      "ai_analysis_failure",
    ];

    for (const field of requiredFields) {
      if (typeof preferences[field] !== "boolean") {
        throw new BadRequestException(`${field} must be a boolean value`);
      }
    }
  }
}
