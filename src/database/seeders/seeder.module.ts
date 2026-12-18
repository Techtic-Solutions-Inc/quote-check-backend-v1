import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { RoleSeederService } from "./role-seeder.service";
import { AdminSeederService } from "./admin-seeder.service";
import { PlanSeederService } from "./plan-seeder.service";
import { SubscriptionSeederService } from "./subscription-seeder.service";
import { FreePlanStripeSeederService } from "./free-plan-stripe-seeder.service";
import { VendorStripeLiveMigrationService } from "./vendor-stripe-live-migration.service";
import { CustomerStripeLiveMigrationService } from "./customer-stripe-live-migration.service";
import { CmsPagesSeederService } from "./cms-pages-seeder.service";
import { FaqSeederService } from "./faq-seeder.service";
import { DisclaimerSeederService } from "./disclaimer-seeder.service";
import { AdminNotificationPreferencesSeederService } from "./admin-notification-preferences-seeder.service";
import { WebsiteConfigSeeder } from "./website-config.seeder";
import { MultipleSubscriptionCleanupSeederService } from "./multiple-subscription-cleanup-seeder.service";
import { ConfigModule } from "@nestjs/config";
import { StripeService } from "../../common/services/stripe.service";
import { User, UserSchema } from "../schemas/user.schema";
import { Role, RoleSchema } from "../schemas/role.schema";
import { Plan, PlanSchema } from "../schemas/plan.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../schemas/subscription.schema";
import {
  PaymentMethod,
  PaymentMethodSchema,
} from "../schemas/payment-method.schema";
import {
  SubscriptionHistory,
  SubscriptionHistorySchema,
} from "../schemas/subscription-history.schema";
import { CmsPage, CmsPageSchema } from "../schemas/cms-page.schema";
import { Faq, FaqSchema } from "../schemas/faq.schema";
import { Disclaimer, DisclaimerSchema } from "../schemas/disclaimer.schema";
import {
  AdminNotificationPreferences,
  AdminNotificationPreferencesSchema,
} from "../schemas/admin-notification-preferences.schema";
import {
  WebsiteConfig,
  WebsiteConfigSchema,
} from "../schemas/website-config.schema";
import {
  FairnessScale,
  FairnessScaleSchema,
} from "../schemas/fairness-scale.schema";
import { FairnessScaleSeederService } from "./fairness-scale-seeder.service";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    MongooseModule.forRoot(process.env.MONGODB_URI as string),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Role.name, schema: RoleSchema },
      { name: Plan.name, schema: PlanSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: PaymentMethod.name, schema: PaymentMethodSchema },
      { name: SubscriptionHistory.name, schema: SubscriptionHistorySchema },
      { name: CmsPage.name, schema: CmsPageSchema },
      { name: Faq.name, schema: FaqSchema },
      { name: Disclaimer.name, schema: DisclaimerSchema },
      {
        name: AdminNotificationPreferences.name,
        schema: AdminNotificationPreferencesSchema,
      },
      { name: WebsiteConfig.name, schema: WebsiteConfigSchema },
      { name: FairnessScale.name, schema: FairnessScaleSchema },
    ]),
  ],
  providers: [
    RoleSeederService,
    AdminSeederService,
    PlanSeederService,
    SubscriptionSeederService,
    FreePlanStripeSeederService,
    VendorStripeLiveMigrationService,
    CustomerStripeLiveMigrationService,
    CmsPagesSeederService,
    FaqSeederService,
    DisclaimerSeederService,
    AdminNotificationPreferencesSeederService,
    WebsiteConfigSeeder,
    MultipleSubscriptionCleanupSeederService,
    FairnessScaleSeederService,
    StripeService,
  ],
})
export class SeedModule {}
