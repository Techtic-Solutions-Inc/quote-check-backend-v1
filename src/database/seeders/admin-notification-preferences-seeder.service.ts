import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User } from "../schemas/user.schema";
import { AdminNotificationPreferences } from "../schemas/admin-notification-preferences.schema";
import { RoleEnum } from "../../common/constants/roles.constant";

@Injectable()
export class AdminNotificationPreferencesSeederService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
    @InjectModel(AdminNotificationPreferences.name)
    private readonly adminNotificationPreferencesModel: Model<AdminNotificationPreferences>
  ) {}

  async seed() {
    console.info(
      "🌱 Seeding admin notification preferences for existing admins..."
    );

    try {
      // Find all existing admin users
      const adminUsers = await this.userModel
        .find({ role: RoleEnum.ADMIN })
        .exec();

      if (adminUsers.length === 0) {
        console.info(
          "ℹ️ No admin users found. Skipping notification preferences seeding."
        );
        return;
      }

      console.info(
        `📧 Found ${adminUsers.length} admin user(s). Checking notification preferences...`
      );

      let skippedCount = 0;
      let createdCount = 0;

      for (const admin of adminUsers) {
        try {
          // Check if preferences already exist
          const existingPreferences =
            await this.adminNotificationPreferencesModel
              .findOne({ admin_id: new Types.ObjectId(admin._id.toString()) })
              .exec();

          if (existingPreferences) {
            // Skip updating existing preferences - leave them unchanged
            skippedCount++;
            console.info(
              `⏭️ Skipping admin with existing preferences: ${admin.email}`
            );
          } else {
            // Create new preferences with default false values
            await this.adminNotificationPreferencesModel.create({
              admin_id: new Types.ObjectId(admin._id.toString()),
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
            createdCount++;
            console.info(
              `✅ Created notification preferences for admin: ${admin.email}`
            );
          }
        } catch (error) {
          console.error(
            `❌ Failed to update preferences for admin ${admin.email}:`,
            error
          );
        }
      }

      console.info(`🎉 Admin notification preferences seeding complete:`);
      console.info(
        `   - Skipped (existing preferences): ${skippedCount} admin(s)`
      );
      console.info(`   - Created (new preferences): ${createdCount} admin(s)`);
      console.info(`   - Total processed: ${adminUsers.length} admin(s)`);
    } catch (error) {
      console.error("❌ Error seeding admin notification preferences:", error);
      throw error;
    }
  }
}
