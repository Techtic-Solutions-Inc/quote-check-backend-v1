import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ConfigModule } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { BullModule } from "@nestjs/bull";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { VerificationReminderService } from "./verification-reminder.service";
import { VerificationReminderProcessor } from "./verification-reminder.processor";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { Guest, GuestSchema } from "../../database/schemas/guest.schema";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanSchema } from "../../database/schemas/plan.schema";
import {
  SubscriptionHistory,
  SubscriptionHistorySchema,
} from "../../database/schemas/subscription-history.schema";
import {
  AdminNotificationPreferences,
  AdminNotificationPreferencesSchema,
} from "../../database/schemas/admin-notification-preferences.schema";
import { JwtStrategy } from "../../common/strategies/jwt.strategy";
import { GoogleStrategy } from "../../common/strategies/google.strategy";
import { FacebookStrategy } from "../../common/strategies/facebook.strategy";
import { TokenUtil } from "../../common/utils/token.util";
import { VerificationTokenUtil } from "../../common/utils/verification-token.util";
import { SubscriptionService } from "../../common/services/subscription.service";
import { StripeService } from "../../common/services/stripe.service";
import { AdminNotificationPreferencesService } from "./admin-notification-preferences.service";
import { EmailQueueModule } from "../../common/queues/email-queue.module";
import { VendorModule } from "../vendor/vendor.module";
import { NotificationModule } from "../notification/notification.module";
import { SubscriptionHistoryService } from "../admin/services/subscription-history.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Guest.name, schema: GuestSchema },
      { name: Vendor.name, schema: VendorSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: Plan.name, schema: PlanSchema },
      { name: SubscriptionHistory.name, schema: SubscriptionHistorySchema },
      {
        name: AdminNotificationPreferences.name,
        schema: AdminNotificationPreferencesSchema,
      },
    ]),
    ConfigModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || "your-secret-key",
      signOptions: {
        expiresIn: (process.env.JWT_ACCESS_EXPIRY || "15m") as any,
      },
    }),
    EmailQueueModule,
    VendorModule,
    NotificationModule,
    BullModule.registerQueue({
      name: "verification-reminder",
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    VerificationReminderService,
    VerificationReminderProcessor,
    AdminNotificationPreferencesService,
    JwtStrategy,
    GoogleStrategy,
    FacebookStrategy,
    TokenUtil,
    VerificationTokenUtil,
    SubscriptionService,
    StripeService,
    SubscriptionHistoryService,
  ],
  exports: [AuthService, JwtStrategy, AdminNotificationPreferencesService],
})
export class AuthModule {}
