import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ConfigModule } from "@nestjs/config";
import { PassportModule } from "@nestjs/passport";

import { StripeService } from "../../common/services/stripe.service";
import { QuoteUploadService } from "../../common/services/quote-upload.service";
import { EmailService } from "../../common/services/email.service";
import { EmailQueueModule } from "../../common/queues/email-queue.module";
import { Plan, PlanSchema } from "../../database/schemas/plan.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { Guest, GuestSchema } from "../../database/schemas/guest.schema";
import {
  PaymentMethod,
  PaymentMethodSchema,
} from "../../database/schemas/payment-method.schema";
import {
  SubscriptionHistory,
  SubscriptionHistorySchema,
} from "../../database/schemas/subscription-history.schema";
import {
  SubscriptionController,
  UserSubscriptionController,
} from "./subscription.controller";
import { WebhookController } from "./webhook.controller";
import { SubscriptionService } from "./subscription.service";
import { AuthModule } from "../auth/auth.module";
import { AdminModule } from "../admin/admin.module";
import { NotificationModule } from "../notification/notification.module";
import { InviteBidModule } from "../invite-bid/invite-bid.module";
import { JwtStrategy } from "../../common/strategies/jwt.strategy";
import { SubscriptionHistoryService } from "../admin/services/subscription-history.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Plan.name, schema: PlanSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: User.name, schema: UserSchema },
      { name: Guest.name, schema: GuestSchema },
      { name: PaymentMethod.name, schema: PaymentMethodSchema },
      { name: SubscriptionHistory.name, schema: SubscriptionHistorySchema },
    ]),
    ConfigModule,
    PassportModule,
    AuthModule,
    AdminModule,
    NotificationModule,
    EmailQueueModule,
    InviteBidModule,
  ],
  controllers: [
    SubscriptionController,
    UserSubscriptionController,
    WebhookController,
  ],
  providers: [
    SubscriptionService,
    StripeService,
    QuoteUploadService,
    EmailService,
    JwtStrategy,
    SubscriptionHistoryService,
  ],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
