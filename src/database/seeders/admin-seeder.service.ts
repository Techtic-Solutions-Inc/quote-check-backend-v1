import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User } from "../schemas/user.schema";
import { AdminNotificationPreferences } from "../schemas/admin-notification-preferences.schema";
import { RoleEnum, ROLE_IDS } from "../../common/constants/roles.constant";
import * as bcrypt from "bcrypt";

@Injectable()
export class AdminSeederService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
    @InjectModel(AdminNotificationPreferences.name)
    private readonly adminNotificationPreferencesModel: Model<AdminNotificationPreferences>
  ) {}

  async seed() {
    console.info("🌱 Seeding admin user...");

    const hashedPassword = await bcrypt.hash("Admin@123", 10);

    const adminUser = {
      email: "quotecheckit@gmail.com",
      password: hashedPassword,
      first_name: "Admin",
      last_name: "User",
      role: RoleEnum.ADMIN,
      role_id: new Types.ObjectId(ROLE_IDS.ADMIN),
      is_active: true,
      is_email_verified: true,
      quote_uploads_count: 0,
    };

    const result = await this.userModel.updateOne(
      { email: adminUser.email },
      {
        $setOnInsert: adminUser,
      },
      { upsert: true }
    );

    console.info(
      `✅ Admin user ${result.upsertedCount ? "created" : "already exists"}.`
    );

    // Create default notification preferences for the admin
    if (result.upsertedCount > 0) {
      console.info("🌱 Creating default notification preferences for admin...");

      const admin = await this.userModel.findOne({ email: adminUser.email });
      if (admin) {
        await this.adminNotificationPreferencesModel.updateOne(
          { admin_id: new Types.ObjectId(admin._id.toString()) },
          {
            admin_id: new Types.ObjectId(admin._id.toString()),
            notification_preferences: {
              send_email_enabled: false,
              customer_registration: false,
              vendor_registration: false,
              successful_payment: false,
              payment_failure: false,
            },
          },
          { upsert: true }
        );

        console.info("✅ Default notification preferences created for admin.");
      }
    }
  }
}
